import { query, withTransaction } from "../db/pool";
import type {
  BallEvent,
  ExtraType,
  MatchStatus,
  MatchStatusWsEvent,
  MatchSummary,
  SimulationMode,
  UpcomingFixture,
} from "../types";
import {
  applyDelivery,
  computeMatchResult,
  getSquadForTeam,
  replayInningsState,
} from "./cricketEngine";
import {
  generateFixtureQueue,
  getTeamByCode,
  pickNextFixture,
  simulateToss,
} from "./internationalTeams";
import {
  computeRunRate,
  formatOvers,
} from "./cricket";

export interface RecordBallInput {
  runsOffBat: number;
  extraType?: ExtraType;
  extras?: number;
  completedRuns?: number;
  isWicket?: boolean;
  wicketType?: string;
  batter: string;
  bowler: string;
}

interface MatchRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  overs_limit: number;
  status: MatchStatus;
  innings: number;
  runs: number;
  wickets: number;
  legal_balls: number;
  last_seq: number;
  loop_count: number;
  inn1_runs: number;
  inn1_wickets: number;
  inn1_legal_balls: number;
  inn2_runs: number;
  inn2_wickets: number;
  inn2_legal_balls: number;
  result?: string | null;
  completed_at?: Date | null;
  source_match_id?: string | null;
  match_cycle_id?: string | null;
  venue?: string | null;
  toss_winner?: string | null;
  toss_decision?: string | null;
  toss_summary?: string | null;
  format?: string | null;
  scheduled_at?: Date | null;
  status_reason?: string | null;
  simulation_mode?: SimulationMode | null;
  simulation_interval_ms?: number | null;
  fixture_scheduling_mode?: "auto" | "manual" | null;
  view_count?: number | null;
}

interface BallRow {
  match_id: string;
  seq: number;
  loop_count: number;
  innings: number;
  over_number: number;
  ball_in_over: number;
  legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  total_runs: number;
  is_wicket: boolean;
  wicket_type: string | null;
  batter: string;
  bowler: string;
  score_runs: number;
  score_wickets: number;
  score_overs: string;
  score_run_rate: string | number;
  commentary: string | null;
  created_at: Date;
}

export interface OverCompletedPayload {
  matchId: string;
  loopCount: number;
  innings: number;
  over: number;
}

export interface InningsCompletedPayload {
  matchId: string;
  loopCount: number;
  innings: number;
}

export interface MatchCompletedPayload {
  matchId: string;
  archiveMatchId: string | null;
  loopCount: number;
  result: string;
}

export interface MatchResetPayload {
  matchId: string;
  loopCount: number;
  seq: number;
  timestamp: string;
}

export interface MatchStartedPayload {
  matchId: string;
  matchCycleId: string;
  loopCount: number;
  teamA: string;
  teamB: string;
  title: string;
  venue: string;
  toss: {
    winner: string;
    decision: "bat" | "bowl";
    summary: string;
  };
  seq: number;
  timestamp: string;
}

export interface MatchEngineHooks {
  onMatchReset?: (payload: MatchResetPayload) => void;
  onMatchStarted?: (payload: MatchStartedPayload) => void;
  onMatchStatusChanged?: (payload: MatchStatusWsEvent) => void;
  onBallRecorded?: (ball: BallEvent) => void;
  onOverCompleted?: (payload: OverCompletedPayload) => Promise<void> | void;
  onInningsCompleted?: (payload: InningsCompletedPayload) => Promise<void> | void;
  onMatchCompleted?: (payload: MatchCompletedPayload) => Promise<void> | void;
}

const hooks: MatchEngineHooks = {};

export function registerMatchEngineHooks(nextHooks: Partial<MatchEngineHooks>): void {
  Object.assign(hooks, nextHooks);
}

export function emitMatchStatusChanged(payload: MatchStatusWsEvent): void {
  hooks.onMatchStatusChanged?.(payload);
}

export function emitMatchStarted(payload: MatchStartedPayload): void {
  hooks.onMatchStarted?.(payload);
}

export function emitMatchReset(payload: MatchResetPayload): void {
  hooks.onMatchReset?.(payload);
}

export function mapBallRowToEvent(row: BallRow): BallEvent {
  return {
    type: "ball",
    matchId: row.match_id,
    seq: Number(row.seq),
    loopCount: Number(row.loop_count),
    innings: Number(row.innings),
    over: Number(row.over_number),
    ballInOver: Number(row.ball_in_over),
    legal: Boolean(row.legal),
    runsOffBat: Number(row.runs_off_bat),
    extras: Number(row.extras),
    extraType: row.extra_type,
    totalRuns: Number(row.total_runs),
    isWicket: Boolean(row.is_wicket),
    ...(row.wicket_type ? { wicketType: row.wicket_type } : {}),
    batter: row.batter,
    bowler: row.bowler,
    score: {
      runs: Number(row.score_runs),
      wickets: Number(row.score_wickets),
      overs: row.score_overs,
      runRate: Number(row.score_run_rate),
    },
    commentary: row.commentary,
    timestamp: new Date(row.created_at).toISOString(),
  };
}

export async function listMatches(): Promise<MatchSummary[]> {
  const result = await query<MatchRow>(
    `SELECT id, title, team_a, team_b, overs_limit, status, innings, runs, wickets, legal_balls,
            last_seq, loop_count,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls,
            result, completed_at, source_match_id,
            match_cycle_id, venue, toss_winner, toss_decision, toss_summary,
            format, scheduled_at, status_reason, simulation_mode, simulation_interval_ms,
            COALESCE(view_count, 0) AS view_count
     FROM matches
     ORDER BY
       CASE WHEN id = 'demo' THEN 0 ELSE 1 END,
       CASE status WHEN 'live' THEN 0 WHEN 'paused' THEN 0 WHEN 'innings_break' THEN 0 WHEN 'scheduled' THEN 1 WHEN 'upcoming' THEN 1 ELSE 2 END,
       COALESCE(completed_at, updated_at) DESC,
       id ASC`,
  );

  return result.rows.map((row) => {
    const inn1Runs = Number(row.inn1_runs ?? 0);
    const inn1Wkts = Number(row.inn1_wickets ?? 0);
    const inn1Balls = Number(row.inn1_legal_balls ?? 0);
    const inn2Runs = Number(row.inn2_runs ?? 0);
    const inn2Wkts = Number(row.inn2_wickets ?? 0);
    const inn2Balls = Number(row.inn2_legal_balls ?? 0);
    const currentInnings = Number(row.innings);

    return {
      id: row.id,
      title: row.title,
      teamA: row.team_a,
      teamB: row.team_b,
      status: row.status,
      innings: currentInnings,
      runs: Number(row.runs),
      wickets: Number(row.wickets),
      overs: formatOvers(Number(row.legal_balls)),
      runRate: computeRunRate(Number(row.runs), Number(row.legal_balls)),
      lastSeq: Number(row.last_seq),
      oversLimit: Number(row.overs_limit),
      loopCount: Number(row.loop_count),
      matchCycleId: row.match_cycle_id ?? `${row.id}-cycle-${String(row.loop_count).padStart(3, "0")}`,
      format: row.format ?? "T20",
      scheduledAt: row.scheduled_at ? new Date(row.scheduled_at).toISOString() : null,
      statusReason: row.status_reason ?? null,
      simulationMode: (row.simulation_mode === "manual" ? "manual" : "auto") as SimulationMode,
      simulationIntervalMs: Number(row.simulation_interval_ms ?? 2500),
      venue: row.venue ?? null,
      toss:
        row.toss_winner && row.toss_summary
          ? {
              winner: row.toss_winner,
              decision: row.toss_decision ?? "bat",
              summary: row.toss_summary,
            }
          : null,
      result: row.result ?? null,
      completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
      viewCount: Number(row.view_count ?? 0),
      inningsScores: [
        {
          innings: 1,
          team: row.team_a,
          runs: inn1Runs,
          wickets: inn1Wkts,
          legalBalls: inn1Balls,
          overs: formatOvers(inn1Balls),
          runRate: computeRunRate(inn1Runs, inn1Balls),
          hasStarted: inn1Balls > 0 || inn1Runs > 0 || currentInnings >= 2,
        },
        {
          innings: 2,
          team: row.team_b,
          runs: inn2Runs,
          wickets: inn2Wkts,
          legalBalls: inn2Balls,
          overs: formatOvers(inn2Balls),
          runRate: computeRunRate(inn2Runs, inn2Balls),
          hasStarted: inn2Balls > 0 || inn2Runs > 0 || currentInnings === 2,
        },
      ],
    };
  });
}

export async function incrementMatchViewCount(matchId: string): Promise<number | null> {
  const result = await query<{ view_count: number }>(
    `UPDATE matches
     SET view_count = COALESCE(view_count, 0) + 1
     WHERE id = $1
     RETURNING view_count`,
    [matchId],
  );
  if (!result.rows[0]) return null;
  return Number(result.rows[0].view_count);
}

export async function matchExists(matchId: string): Promise<boolean> {
  const result = await query<{ exists: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM matches WHERE id = $1) AS exists`,
    [matchId],
  );
  return Boolean(result.rows[0]?.exists);
}

export async function getMatchState(matchId: string): Promise<MatchRow | null> {
  const result = await query<MatchRow>(
    `SELECT id, title, team_a, team_b, overs_limit, status, innings, runs, wickets, legal_balls,
            last_seq, loop_count,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls,
            match_cycle_id, venue, toss_winner, toss_decision, toss_summary,
            format, scheduled_at, status_reason, simulation_mode, simulation_interval_ms,
            fixture_scheduling_mode, result, completed_at
     FROM matches
     WHERE id = $1`,
    [matchId],
  );
  return result.rows[0] ?? null;
}

export const UPCOMING_QUEUE_SIZE = 5;

async function replenishUpcomingQueueTx(
  client: Parameters<Parameters<typeof withTransaction>[0]>[0],
  matchId: string,
  previousMatchup: { teamA: string; teamB: string },
  options: { forceAuto?: boolean } = {},
): Promise<Array<{ position: number; team_a: string; team_b: string; venue: string }>> {
  const modeRes = await client.query<{ fixture_scheduling_mode: string | null }>(
    `SELECT fixture_scheduling_mode FROM matches WHERE id = $1`,
    [matchId],
  );
  const schedulingMode = modeRes.rows[0]?.fixture_scheduling_mode === "manual" ? "manual" : "auto";

  const existing = await client.query<{
    id: string;
    position: number;
    team_a: string;
    team_b: string;
    venue: string;
  }>(
    `SELECT id, position, team_a, team_b, venue
     FROM upcoming_fixtures
     WHERE match_id = $1 AND COALESCE(status, 'scheduled') = 'scheduled'
     ORDER BY position ASC`,
    [matchId],
  );

  // In manual scheduling mode, do not auto-insert fixtures beyond what the admin explicitly created.
  if (schedulingMode === "manual" && !options.forceAuto) {
    return existing.rows;
  }

  const recentRes = await client.query<{ team_a: string; team_b: string }>(
    `SELECT team_a, team_b
     FROM matches
     WHERE status = 'completed'
     ORDER BY completed_at DESC NULLS LAST
     LIMIT 12`,
  );

  const rows = [...existing.rows];
  const rollingRecent = [
    ...recentRes.rows.map((r) => ({ teamA: r.team_a, teamB: r.team_b })),
    ...rows.map((r) => ({ teamA: r.team_a, teamB: r.team_b })),
  ];
  const lastPrev =
    rows.length > 0
      ? { teamA: rows[rows.length - 1].team_a, teamB: rows[rows.length - 1].team_b }
      : previousMatchup;

  const missing = Math.max(0, UPCOMING_QUEUE_SIZE - rows.length);
  if (missing > 0) {
    const generated = generateFixtureQueue({
      count: missing,
      initialPrevious: lastPrev,
      recentPairs: rollingRecent,
    });
    const maxPosRes = await client.query<{ max_pos: number | null }>(
      `SELECT MAX(position) AS max_pos FROM upcoming_fixtures WHERE match_id = $1`,
      [matchId],
    );
    const nextPosBase = Number(maxPosRes.rows[0]?.max_pos ?? 0) + 1;
    for (let i = 0; i < generated.length; i++) {
      const f = generated[i];
      const pos = nextPosBase + i;
      const ins = await client.query<{
        id: string;
        position: number;
        team_a: string;
        team_b: string;
        venue: string;
      }>(
        `INSERT INTO upcoming_fixtures (match_id, position, team_a, team_b, venue)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, position, team_a, team_b, venue`,
        [matchId, pos, f.teamA, f.teamB, f.venue],
      );
      rows.push(ins.rows[0]);
    }
  }

  return rows;
}

export async function getUpcomingFixtures(
  matchId = "demo",
  options: { includeCancelled?: boolean } = {},
): Promise<UpcomingFixture[]> {
  const rows = await withTransaction(async (client) => {
    const mRes = await client.query<{ team_a: string; team_b: string }>(
      `SELECT team_a, team_b FROM matches WHERE id = $1`,
      [matchId],
    );
    const prev = mRes.rows[0]
      ? { teamA: mRes.rows[0].team_a, teamB: mRes.rows[0].team_b }
      : { teamA: "IND", teamB: "AUS" };
    await replenishUpcomingQueueTx(client, matchId, prev);
    const full = await client.query<{
      id: string;
      position: number;
      team_a: string;
      team_b: string;
      venue: string;
      format: string | null;
      overs_limit: number | null;
      scheduled_at: Date | null;
      status: string | null;
      toss_winner: string | null;
      toss_decision: string | null;
      team_a_captain: string | null;
      team_b_captain: string | null;
      team_a_xi: string[] | null;
      team_b_xi: string[] | null;
      team_a_bowlers: string[] | null;
      team_b_bowlers: string[] | null;
    }>(
      `SELECT id, position, team_a, team_b, venue, format, overs_limit, scheduled_at, status,
              toss_winner, toss_decision, team_a_captain, team_b_captain,
              team_a_xi, team_b_xi, team_a_bowlers, team_b_bowlers
       FROM upcoming_fixtures
       WHERE match_id = $1
         ${options.includeCancelled ? "" : "AND COALESCE(status, 'scheduled') = 'scheduled'"}
       ORDER BY position ASC`,
      [matchId],
    );
    return full.rows;
  });

  return rows.map((r, idx) => ({
    id: r.id,
    position: idx + 1,
    teamA: r.team_a,
    teamB: r.team_b,
    teamAName: getTeamByCode(r.team_a).name,
    teamBName: getTeamByCode(r.team_b).name,
    venue: r.venue,
    format: r.format ?? "T20",
    oversLimit: Number(r.overs_limit ?? 20),
    scheduledAt: r.scheduled_at ? new Date(r.scheduled_at).toISOString() : null,
    status: r.status === "cancelled" ? "cancelled" : "scheduled",
    tossWinner: r.toss_winner ?? null,
    tossDecision: r.toss_decision === "bowl" ? "bowl" : r.toss_decision === "bat" ? "bat" : null,
    teamACaptain: r.team_a_captain ?? null,
    teamBCaptain: r.team_b_captain ?? null,
    teamAXi: Array.isArray(r.team_a_xi) ? r.team_a_xi : null,
    teamBXi: Array.isArray(r.team_b_xi) ? r.team_b_xi : null,
    teamABowlers: Array.isArray(r.team_a_bowlers) ? r.team_a_bowlers : null,
    teamBBowlers: Array.isArray(r.team_b_bowlers) ? r.team_b_bowlers : null,
  }));
}

export async function getBallsSince(matchId: string, since: number): Promise<BallEvent[]> {
  const safeSince = Number.isFinite(since) && since > 0 ? Math.floor(since) : 0;
  const result = await query<BallRow>(
    `SELECT match_id, seq, loop_count, innings, over_number, ball_in_over, legal,
            runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type,
            batter, bowler, score_runs, score_wickets, score_overs, score_run_rate,
            commentary, created_at
     FROM balls
     WHERE match_id = $1 AND seq > $2
     ORDER BY seq ASC`,
    [matchId, safeSince],
  );
  return result.rows.map(mapBallRowToEvent);
}

/**
 * Returns all balls for the match's active loop (keeps initial UI loads fast and complete).
 * Resolves `source_match_id` so archived matches (e.g. `demo-match-013`) return their full ball history.
 */
export async function getCurrentLoopBalls(matchId: string): Promise<BallEvent[]> {
  const result = await query<BallRow>(
    `SELECT b.match_id, b.seq, b.loop_count, b.innings, b.over_number, b.ball_in_over, b.legal,
            b.runs_off_bat, b.extras, b.extra_type, b.total_runs, b.is_wicket, b.wicket_type,
            b.batter, b.bowler, b.score_runs, b.score_wickets, b.score_overs, b.score_run_rate,
            b.commentary, b.created_at
     FROM matches m
     JOIN balls b
       ON b.match_id = COALESCE(m.source_match_id, m.id)
      AND b.loop_count = m.loop_count
     WHERE m.id = $1
     ORDER BY b.seq ASC`,
    [matchId],
  );
  return result.rows.map(mapBallRowToEvent);
}

export class MatchNotFoundError extends Error {
  constructor(matchId: string) {
    super(`Match not found: ${matchId}`);
    this.name = "MatchNotFoundError";
  }
}

export interface RecordBallResult {
  ball: BallEvent;
  reset?: MatchResetPayload;
  started?: MatchStartedPayload;
  overCompleted?: OverCompletedPayload;
  inningsCompleted?: InningsCompletedPayload;
  matchCompleted?: MatchCompletedPayload;
}

/**
 * Atomically records a single delivery for `matchId` with row-level locking
 * so `seq` is strictly monotonic and concurrent callers never collide.
 */
export async function recordBall(
  matchId: string,
  input: RecordBallInput,
  options: { loopOnComplete?: boolean } = {},
): Promise<RecordBallResult> {
  const result = await withTransaction<RecordBallResult>(async (client) => {
    const matchRes = await client.query<MatchRow>(
      `SELECT id, title, team_a, team_b, overs_limit, status, innings, runs, wickets, legal_balls,
              last_seq, loop_count,
              inn1_runs, inn1_wickets, inn1_legal_balls,
              inn2_runs, inn2_wickets, inn2_legal_balls,
              match_cycle_id, venue, toss_winner, toss_decision, toss_summary,
              COALESCE(view_count, 0) AS view_count
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new MatchNotFoundError(matchId);
    }

    let teamA = match.team_a;
    let teamB = match.team_b;
    let title = match.title;
    let matchCycleId = match.match_cycle_id ?? `${matchId}-cycle-${String(match.loop_count).padStart(3, "0")}`;
    let venue = match.venue ?? null;
    let tossWinner = match.toss_winner ?? null;
    let tossDecision = match.toss_decision ?? null;
    let tossSummary = match.toss_summary ?? null;
    let loopCount = Number(match.loop_count);
    let innings = Number(match.innings);
    let inn1Runs = Number(match.inn1_runs ?? 0);
    let inn1Wickets = Number(match.inn1_wickets ?? 0);
    let inn1LegalBalls = Number(match.inn1_legal_balls ?? 0);
    let inn2Runs = Number(match.inn2_runs ?? 0);
    let inn2Wickets = Number(match.inn2_wickets ?? 0);
    let inn2LegalBalls = Number(match.inn2_legal_balls ?? 0);
    const prevSeq = Number(match.last_seq);
    let reset: MatchResetPayload | undefined;
    let started: MatchStartedPayload | undefined;

    if (match.status === "completed" || match.status === "abandoned") {
      loopCount += 1;
      innings = 1;
      inn1Runs = 0;
      inn1Wickets = 0;
      inn1LegalBalls = 0;
      inn2Runs = 0;
      inn2Wickets = 0;
      inn2LegalBalls = 0;

      // Rotate to next scheduled international fixture for `demo` (keeps public match ID `demo`, monotonic `seq`).
      if (options.loopOnComplete || matchId === "demo") {
        const queued = await client.query<{
          id: string;
          team_a: string;
          team_b: string;
          venue: string;
          format: string | null;
          overs_limit: number | null;
          toss_winner: string | null;
          toss_decision: string | null;
        }>(
          `SELECT id, team_a, team_b, venue, format, overs_limit, toss_winner, toss_decision
           FROM upcoming_fixtures
           WHERE match_id = $1 AND COALESCE(status, 'scheduled') = 'scheduled'
           ORDER BY position ASC
           LIMIT 1`,
          [matchId],
        );

        let nextFixture: {
          teamA: string;
          teamB: string;
          venue: string;
          tossWinner?: string | null;
          tossDecision?: string | null;
        };
        if (queued.rows[0]) {
          await client.query(`DELETE FROM upcoming_fixtures WHERE id = $1`, [queued.rows[0].id]);
          nextFixture = {
            teamA: queued.rows[0].team_a,
            teamB: queued.rows[0].team_b,
            venue: queued.rows[0].venue,
            tossWinner: queued.rows[0].toss_winner,
            tossDecision: queued.rows[0].toss_decision,
          };
        } else {
          nextFixture = pickNextFixture({
            previousMatchup: { teamA: match.team_a, teamB: match.team_b },
          });
        }

        const toss =
          nextFixture.tossWinner &&
          (nextFixture.tossDecision === "bat" || nextFixture.tossDecision === "bowl") &&
          (nextFixture.tossWinner === nextFixture.teamA || nextFixture.tossWinner === nextFixture.teamB)
            ? (() => {
                const winner = nextFixture.tossWinner!;
                const loser = winner === nextFixture.teamA ? nextFixture.teamB : nextFixture.teamA;
                const decision = nextFixture.tossDecision as "bat" | "bowl";
                const battingFirst = decision === "bat" ? winner : loser;
                const bowlingFirst = decision === "bat" ? loser : winner;
                return {
                  winner,
                  decision,
                  battingFirst,
                  bowlingFirst,
                  summary: `${getTeamByCode(winner).name} won the toss and opted to ${decision} first`,
                };
              })()
            : simulateToss(nextFixture.teamA, nextFixture.teamB);
        teamA = toss.battingFirst;
        teamB = toss.bowlingFirst;
        venue = nextFixture.venue;
        tossWinner = toss.winner;
        tossDecision = toss.decision;
        tossSummary = toss.summary;
        matchCycleId = `${matchId}-cycle-${String(loopCount).padStart(3, "0")}`;
        title = `${getTeamByCode(teamA).name} vs ${getTeamByCode(teamB).name} — Live T20`;

        await replenishUpcomingQueueTx(client, matchId, { teamA, teamB });

        const nowIso = new Date().toISOString();
        started = {
          matchId,
          matchCycleId,
          loopCount,
          teamA,
          teamB,
          title,
          venue,
          toss: { winner: toss.winner, decision: toss.decision, summary: toss.summary },
          seq: prevSeq,
          timestamp: nowIso,
        };
      }

      reset = {
        matchId,
        loopCount,
        seq: prevSeq,
        timestamp: new Date().toISOString(),
      };
    }

    // Replay current innings state through pure CricketEngine to enforce
    // free-hit rules, valid dismissals, strike rotation, bowler quotas, and chase target!
    const historyRes = await client.query<{
      runs_off_bat: number;
      extra_type: ExtraType;
      extras: number;
      is_wicket: boolean;
      wicket_type: string | null;
      batter: string;
      bowler: string;
    }>(
      `SELECT runs_off_bat, extra_type, extras, is_wicket, wicket_type, batter, bowler
       FROM balls
       WHERE match_id = $1 AND loop_count = $2 AND innings = $3
       ORDER BY seq ASC`,
      [matchId, loopCount, innings],
    );

    const battingTeam = innings === 1 ? teamA : teamB;
    const bowlingTeam = innings === 1 ? teamB : teamA;
    const target = innings === 2 ? inn1Runs + 1 : null;

    const engineState = replayInningsState({
      innings: innings === 2 ? 2 : 1,
      battingOrder: getSquadForTeam(battingTeam).batters,
      bowlingPool: getSquadForTeam(bowlingTeam).bowlers,
      oversLimit: Number(match.overs_limit),
      target,
      history: historyRes.rows.map((r) => ({
        runsOffBat: Number(r.runs_off_bat),
        extraType: r.extra_type,
        extras: Number(r.extras),
        isWicket: Boolean(r.is_wicket),
        wicketType: r.wicket_type ?? undefined,
        batter: r.batter,
        bowler: r.bowler,
      })),
    });

    // On a match transition ball, ALWAYS use the newly rotated team's opener & opening bowler!
    const validBatter = reset
      ? engineState.striker
      : input.batter;
    const validBowler = reset
      ? engineState.currentBowler
      : input.bowler;

    const applied = applyDelivery(engineState, {
      runsOffBat: input.runsOffBat,
      extraType: input.extraType,
      extras: input.extras,
      completedRuns: input.completedRuns,
      isWicket: input.isWicket,
      wicketType: input.wicketType,
      batter: validBatter,
      bowler: validBowler,
    });

    const d = applied.delivery;
    const extraType = d.extraType;
    const legal = d.legal;
    const extras = d.extras;
    const runsOffBat = d.runsOffBat;
    const totalRuns = d.totalRuns;
    const isWicket = d.isWicket;
    const wicketType = d.wicketType;
    const overNumber = d.over;
    const ballInOver = d.ballInOver;
    const nextRuns = d.score.runs;
    const nextWickets = d.score.wickets;
    const nextLegalBalls = d.score.legalBalls;
    const nextSeq = prevSeq + 1;
    const scoreOvers = d.score.overs;
    const scoreRunRate = d.score.runRate;

    const inserted = await client.query<BallRow>(
      `INSERT INTO balls (
         match_id, seq, loop_count, innings, over_number, ball_in_over, legal,
         runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type,
         batter, bowler, score_runs, score_wickets, score_overs, score_run_rate
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19)
       RETURNING match_id, seq, loop_count, innings, over_number, ball_in_over, legal,
                 runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type,
                 batter, bowler, score_runs, score_wickets, score_overs, score_run_rate,
                 commentary, created_at`,
      [
        matchId,
        nextSeq,
        loopCount,
        innings,
        overNumber,
        ballInOver,
        legal,
        runsOffBat,
        extras,
        extraType,
        totalRuns,
        isWicket,
        wicketType,
        d.batter,
        d.bowler,
        nextRuns,
        nextWickets,
        scoreOvers,
        scoreRunRate,
      ],
    );

    const isOverComplete = d.overCompleted;
    const isInningsComplete = d.inningsCompleted;
    const shouldScoreOver = isOverComplete || isInningsComplete;

    let nextMatchStatus: "live" | "completed" = "live";
    let nextMatchInnings = innings;
    let nextMatchRuns = nextRuns;
    let nextMatchWickets = nextWickets;
    let nextMatchLegalBalls = nextLegalBalls;

    if (isInningsComplete) {
      if (innings === 1) {
        nextMatchInnings = 2;
        nextMatchRuns = 0;
        nextMatchWickets = 0;
        nextMatchLegalBalls = 0;
        nextMatchStatus = "live";
      } else {
        nextMatchStatus = "completed";
      }
    }

    // Persist both innings totals directly on `matches` for fast, reliable display.
    if (innings === 1) {
      inn1Runs = nextRuns;
      inn1Wickets = nextWickets;
      inn1LegalBalls = nextLegalBalls;
    } else {
      inn2Runs = nextRuns;
      inn2Wickets = nextWickets;
      inn2LegalBalls = nextLegalBalls;
    }

    const matchResult =
      isInningsComplete && innings === 2
        ? computeMatchResult({
            teamA,
            inn1Runs,
            teamB,
            inn2Runs: nextRuns,
            inn2Wickets: nextWickets,
          }).summary
        : null;

    await client.query(
      `UPDATE matches
       SET title = $16,
           team_a = $17,
           team_b = $18,
           status = $2,
           innings = $3,
           runs = $4,
           wickets = $5,
           legal_balls = $6,
           last_seq = $7,
           loop_count = $8,
           inn1_runs = $9,
           inn1_wickets = $10,
           inn1_legal_balls = $11,
           inn2_runs = $12,
           inn2_wickets = $13,
           inn2_legal_balls = $14,
           result = $15,
           match_cycle_id = $19,
           venue = $20,
           toss_winner = $21,
           toss_decision = $22,
           toss_summary = $23,
           view_count = CASE WHEN $24::boolean THEN 0 ELSE COALESCE(view_count, 0) END,
           completed_at = CASE WHEN $2 = 'completed' THEN NOW() ELSE NULL END,
           updated_at = NOW()
       WHERE id = $1`,
      [
        matchId,
        nextMatchStatus,
        nextMatchInnings,
        nextMatchRuns,
        nextMatchWickets,
        nextMatchLegalBalls,
        nextSeq,
        loopCount,
        inn1Runs,
        inn1Wickets,
        inn1LegalBalls,
        inn2Runs,
        inn2Wickets,
        inn2LegalBalls,
        matchResult,
        title,
        teamA,
        teamB,
        matchCycleId,
        venue,
        tossWinner,
        tossDecision,
        tossSummary,
        Boolean(reset),
      ],
    );

    // Archive completed demo match as its own permanent row inside `matches`.
    let archiveMatchId: string | null = null;
    if (nextMatchStatus === "completed" && matchId === "demo") {
      archiveMatchId = `${matchId}-match-${String(loopCount).padStart(3, "0")}`;
      const archiveTitle = `${getTeamByCode(teamA).name} vs ${getTeamByCode(teamB).name} — Match #${loopCount}`;
      await client.query(
        `INSERT INTO matches (
           id, title, team_a, team_b, overs_limit, status, innings,
           runs, wickets, legal_balls, last_seq, loop_count,
           inn1_runs, inn1_wickets, inn1_legal_balls,
           inn2_runs, inn2_wickets, inn2_legal_balls,
           result, completed_at, source_match_id,
           match_cycle_id, venue, toss_winner, toss_decision, toss_summary, view_count
         )
         VALUES ($1,$2,$3,$4,$5,'completed',2,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),$18,$19,$20,$21,$22,$23,$24)
         ON CONFLICT (id) DO NOTHING`,
        [
          archiveMatchId,
          archiveTitle,
          teamA,
          teamB,
          Number(match.overs_limit),
          nextRuns,
          nextWickets,
          nextLegalBalls,
          nextSeq,
          loopCount,
          inn1Runs,
          inn1Wickets,
          inn1LegalBalls,
          inn2Runs,
          inn2Wickets,
          inn2LegalBalls,
          matchResult,
          matchId,
          matchCycleId,
          venue,
          tossWinner,
          tossDecision,
          tossSummary,
          Number(match.view_count ?? 0),
        ],
      );
    }

    const ball: BallEvent = {
      ...mapBallRowToEvent(inserted.rows[0]),
      nonStriker: d.nonStriker,
      completedRuns: d.completedRuns,
      isFreeHit: d.nextIsFreeHit,
      phase: d.phase,
      target,
      matchResult,
    };

    return {
      ball,
      reset,
      started,
      overCompleted: shouldScoreOver
        ? { matchId, loopCount, innings, over: overNumber }
        : undefined,
      inningsCompleted: isInningsComplete
        ? { matchId, loopCount, innings }
        : undefined,
      matchCompleted:
        nextMatchStatus === "completed" && matchResult
          ? { matchId, archiveMatchId, loopCount, result: matchResult }
          : undefined,
    };
  });

  // Broadcast transition & ball immediately after commit (zero delay on live WS feed).
  if (result.reset) {
    hooks.onMatchReset?.(result.reset);
  }
  if (result.started) {
    hooks.onMatchStarted?.(result.started);
  }
  hooks.onBallRecorded?.(result.ball);

  // Score completed over before returning so REST callers immediately see updated leaderboard.
  if (result.overCompleted && hooks.onOverCompleted) {
    try {
      await hooks.onOverCompleted(result.overCompleted);
    } catch (err) {
      console.error("[engine] onOverCompleted hook error:", err);
    }
  }
  // Innings summary (AI / G2) stays strictly non-blocking.
  if (result.inningsCompleted && hooks.onInningsCompleted) {
    Promise.resolve(hooks.onInningsCompleted(result.inningsCompleted)).catch((err) => {
      console.error("[engine] onInningsCompleted hook error:", err);
    });
  }
  // Post-match report finalization & `match_completed` broadcast stays strictly non-blocking.
  if (result.matchCompleted && hooks.onMatchCompleted) {
    Promise.resolve(hooks.onMatchCompleted(result.matchCompleted)).catch((err) => {
      console.error("[engine] onMatchCompleted hook error:", err);
    });
  }

  return result;
}
