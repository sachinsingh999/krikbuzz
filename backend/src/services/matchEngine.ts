import { query, withTransaction } from "../db/pool";
import type { BallEvent, ExtraType, MatchSummary } from "../types";
import {
  applyDelivery,
  computeMatchResult,
  getSquadForTeam,
  replayInningsState,
} from "./cricketEngine";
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
  status: "live" | "completed" | "upcoming";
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

export interface MatchEngineHooks {
  onMatchReset?: (payload: MatchResetPayload) => void;
  onBallRecorded?: (ball: BallEvent) => void;
  onOverCompleted?: (payload: OverCompletedPayload) => Promise<void> | void;
  onInningsCompleted?: (payload: InningsCompletedPayload) => Promise<void> | void;
  onMatchCompleted?: (payload: MatchCompletedPayload) => Promise<void> | void;
}

const hooks: MatchEngineHooks = {};

export function registerMatchEngineHooks(nextHooks: Partial<MatchEngineHooks>): void {
  Object.assign(hooks, nextHooks);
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
            result, completed_at, source_match_id
     FROM matches
     ORDER BY
       CASE WHEN id = 'demo' THEN 0 ELSE 1 END,
       CASE status WHEN 'live' THEN 0 WHEN 'upcoming' THEN 1 ELSE 2 END,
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
      result: row.result ?? null,
      completedAt: row.completed_at ? new Date(row.completed_at).toISOString() : null,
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
            inn2_runs, inn2_wickets, inn2_legal_balls
     FROM matches
     WHERE id = $1`,
    [matchId],
  );
  return result.rows[0] ?? null;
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
              inn2_runs, inn2_wickets, inn2_legal_balls
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [matchId],
    );

    const match = matchRes.rows[0];
    if (!match) {
      throw new MatchNotFoundError(matchId);
    }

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

    if (match.status === "completed") {
      if (options.loopOnComplete || matchId === "demo") {
        loopCount += 1;
        innings = 1;
        inn1Runs = 0;
        inn1Wickets = 0;
        inn1LegalBalls = 0;
        inn2Runs = 0;
        inn2Wickets = 0;
        inn2LegalBalls = 0;
        reset = {
          matchId,
          loopCount,
          seq: prevSeq,
          timestamp: new Date().toISOString(),
        };
      } else {
        // Re-open match if admin explicitly simulates past completion
        innings = 1;
        inn1Runs = 0;
        inn1Wickets = 0;
        inn1LegalBalls = 0;
        inn2Runs = 0;
        inn2Wickets = 0;
        inn2LegalBalls = 0;
        loopCount += 1;
        reset = {
          matchId,
          loopCount,
          seq: prevSeq,
          timestamp: new Date().toISOString(),
        };
      }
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

    const battingTeam = innings === 1 ? match.team_a : match.team_b;
    const bowlingTeam = innings === 1 ? match.team_b : match.team_a;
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

    const applied = applyDelivery(engineState, {
      runsOffBat: input.runsOffBat,
      extraType: input.extraType,
      extras: input.extras,
      completedRuns: input.completedRuns,
      isWicket: input.isWicket,
      wicketType: input.wicketType,
      batter: input.batter,
      bowler: input.bowler,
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
            teamA: match.team_a,
            inn1Runs,
            teamB: match.team_b,
            inn2Runs: nextRuns,
            inn2Wickets: nextWickets,
          }).summary
        : null;

    await client.query(
      `UPDATE matches
       SET status = $2,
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
      ],
    );

    // Archive completed demo match as its own permanent row inside `matches`.
    let archiveMatchId: string | null = null;
    if (nextMatchStatus === "completed" && matchId === "demo") {
      archiveMatchId = `${matchId}-match-${String(loopCount).padStart(3, "0")}`;
      const archiveTitle = `${match.team_a} vs ${match.team_b} — Match #${loopCount}`;
      await client.query(
        `INSERT INTO matches (
           id, title, team_a, team_b, overs_limit, status, innings,
           runs, wickets, legal_balls, last_seq, loop_count,
           inn1_runs, inn1_wickets, inn1_legal_balls,
           inn2_runs, inn2_wickets, inn2_legal_balls,
           result, completed_at, source_match_id
         )
         VALUES ($1,$2,$3,$4,$5,'completed',2,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,NOW(),$18)
         ON CONFLICT (id) DO NOTHING`,
        [
          archiveMatchId,
          archiveTitle,
          match.team_a,
          match.team_b,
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

  // Broadcast ball immediately after commit (zero delay on live WS feed).
  if (result.reset) {
    hooks.onMatchReset?.(result.reset);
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
