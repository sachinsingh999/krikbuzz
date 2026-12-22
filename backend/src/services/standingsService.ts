import { query, withTransaction } from "../db/pool";
import type { AuthUser, TeamStandingRow } from "../types";
import { writeAuditLog } from "./adminControls";
import { formatOvers } from "./cricket";
import { getTeamByCode, listInternationalTeams } from "./internationalTeams";
import {
  applyFormResult,
  computeCumulativeNrr,
  computePointsAndTokens,
  computeWinPct,
  formatStreakLabel,
  sortAndRankStandings,
  type FormToken,
  type MatchStandingInput,
} from "./standingsEngine";

export interface SeasonSummary {
  id: string;
  name: string;
  slug: string;
  status: "active" | "archived";
  startedAt: string;
  endedAt: string | null;
}

interface StandingDbRow {
  team_code: string;
  played: number;
  won: number;
  lost: number;
  tied: number;
  no_result: number;
  points: number;
  runs_for: number;
  legal_balls_for: number;
  runs_against: number;
  legal_balls_against: number;
  nrr: string | number;
  win_pct: string | number;
  last_five: FormToken[] | null;
  streak_type: string | null;
  streak_count: number;
}

function mapSeason(row: {
  id: string;
  name: string;
  slug: string;
  status: "active" | "archived";
  started_at: Date;
  ended_at: Date | null;
}): SeasonSummary {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    status: row.status,
    startedAt: new Date(row.started_at).toISOString(),
    endedAt: row.ended_at ? new Date(row.ended_at).toISOString() : null,
  };
}

export async function getOrCreateActiveSeason(
  client?: Parameters<Parameters<typeof withTransaction>[0]>[0],
): Promise<SeasonSummary> {
  const exec = client ? client.query.bind(client) : query;
  const existing = await exec<{
    id: string;
    name: string;
    slug: string;
    status: "active" | "archived";
    started_at: Date;
    ended_at: Date | null;
  }>(
    `SELECT id, name, slug, status, started_at, ended_at
     FROM seasons
     WHERE status = 'active'
     ORDER BY started_at DESC
     LIMIT 1`,
  );
  if (existing.rows[0]) return mapSeason(existing.rows[0]);

  const created = await exec<{
    id: string;
    name: string;
    slug: string;
    status: "active" | "archived";
    started_at: Date;
    ended_at: Date | null;
  }>(
    `INSERT INTO seasons (name, slug, status)
     VALUES ('Season 1', 'season-1', 'active')
     ON CONFLICT (slug) DO UPDATE SET status = 'active'
     RETURNING id, name, slug, status, started_at, ended_at`,
  );
  return mapSeason(created.rows[0]);
}

export async function listSeasons(): Promise<SeasonSummary[]> {
  await getOrCreateActiveSeason();
  const res = await query<{
    id: string;
    name: string;
    slug: string;
    status: "active" | "archived";
    started_at: Date;
    ended_at: Date | null;
  }>(
    `SELECT id, name, slug, status, started_at, ended_at
     FROM seasons
     ORDER BY started_at DESC`,
  );
  return res.rows.map(mapSeason);
}

/**
 * Returns ranked standings for EVERY registered international team (including 0-match teams).
 */
export async function getStandings(seasonId?: string): Promise<{
  season: SeasonSummary;
  standings: TeamStandingRow[];
}> {
  let season: SeasonSummary;
  if (seasonId) {
    const res = await query<{
      id: string;
      name: string;
      slug: string;
      status: "active" | "archived";
      started_at: Date;
      ended_at: Date | null;
    }>(`SELECT id, name, slug, status, started_at, ended_at FROM seasons WHERE id = $1`, [seasonId]);
    season = res.rows[0] ? mapSeason(res.rows[0]) : await getOrCreateActiveSeason();
  } else {
    season = await getOrCreateActiveSeason();
  }

  const dbRes = await query<StandingDbRow>(
    `SELECT team_code, played, won, lost, tied, no_result, points,
            runs_for, legal_balls_for, runs_against, legal_balls_against,
            nrr, win_pct, last_five, streak_type, streak_count
     FROM team_standings
     WHERE season_id = $1`,
    [season.id],
  );
  const byCode = new Map<string, StandingDbRow>(
    dbRes.rows.map((r) => [r.team_code.toUpperCase(), r]),
  );

  const merged: Omit<TeamStandingRow, "rank">[] = listInternationalTeams().map((team) => {
    const row = byCode.get(team.code.toUpperCase());
    if (!row) {
      return {
        teamCode: team.code,
        teamName: team.name,
        membership: team.membership,
        enabled: team.enabled !== false,
        played: 0,
        won: 0,
        lost: 0,
        tied: 0,
        noResult: 0,
        points: 0,
        runsFor: 0,
        legalBallsFor: 0,
        oversFor: "0.0",
        runsAgainst: 0,
        legalBallsAgainst: 0,
        oversAgainst: "0.0",
        nrr: 0,
        winPct: 0,
        lastFive: [],
        streak: { type: "", count: 0, label: "—" },
      };
    }

    const runsFor = Number(row.runs_for);
    const ballsFor = Number(row.legal_balls_for);
    const runsAgainst = Number(row.runs_against);
    const ballsAgainst = Number(row.legal_balls_against);
    const played = Number(row.played);
    const won = Number(row.won);
    const stType = (row.streak_type ?? "") as FormToken | "";
    const stCount = Number(row.streak_count ?? 0);

    return {
      teamCode: team.code,
      teamName: team.name,
      membership: team.membership,
      enabled: team.enabled !== false,
      played,
      won,
      lost: Number(row.lost),
      tied: Number(row.tied),
      noResult: Number(row.no_result),
      points: Number(row.points),
      runsFor,
      legalBallsFor: ballsFor,
      oversFor: formatOvers(ballsFor),
      runsAgainst,
      legalBallsAgainst: ballsAgainst,
      oversAgainst: formatOvers(ballsAgainst),
      nrr: computeCumulativeNrr({
        runsFor,
        legalBallsFor: ballsFor,
        runsAgainst,
        legalBallsAgainst: ballsAgainst,
      }),
      winPct: computeWinPct(won, played),
      lastFive: Array.isArray(row.last_five) ? row.last_five.slice(-5) : [],
      streak: {
        type: stType,
        count: stCount,
        label: formatStreakLabel(stType, stCount),
      },
    };
  });

  return { season, standings: sortAndRankStandings(merged) };
}

async function applyStandingSideTx(
  client: Parameters<Parameters<typeof withTransaction>[0]>[0],
  params: {
    seasonId: string;
    teamCode: string;
    pointsAdd: number;
    token: FormToken;
    wonAdd: number;
    lostAdd: number;
    tiedAdd: number;
    nrAdd: number;
    runsForAdd: number;
    ballsForAdd: number;
    runsAgainstAdd: number;
    ballsAgainstAdd: number;
  },
) {
  const code = params.teamCode.toUpperCase();
  const existing = await client.query<StandingDbRow>(
    `SELECT * FROM team_standings WHERE season_id = $1 AND team_code = $2 FOR UPDATE`,
    [params.seasonId, code],
  );

  const prev = existing.rows[0];
  const played = Number(prev?.played ?? 0) + 1;
  const won = Number(prev?.won ?? 0) + params.wonAdd;
  const lost = Number(prev?.lost ?? 0) + params.lostAdd;
  const tied = Number(prev?.tied ?? 0) + params.tiedAdd;
  const noResult = Number(prev?.no_result ?? 0) + params.nrAdd;
  const points = Number(prev?.points ?? 0) + params.pointsAdd;
  const runsFor = Number(prev?.runs_for ?? 0) + params.runsForAdd;
  const ballsFor = Number(prev?.legal_balls_for ?? 0) + params.ballsForAdd;
  const runsAgainst = Number(prev?.runs_against ?? 0) + params.runsAgainstAdd;
  const ballsAgainst = Number(prev?.legal_balls_against ?? 0) + params.ballsAgainstAdd;
  const nrr = computeCumulativeNrr({
    runsFor,
    legalBallsFor: ballsFor,
    runsAgainst,
    legalBallsAgainst: ballsAgainst,
  });
  const winPct = computeWinPct(won, played);
  const form = applyFormResult({
    lastFive: Array.isArray(prev?.last_five) ? prev.last_five : [],
    streakType: prev?.streak_type ?? "",
    streakCount: Number(prev?.streak_count ?? 0),
    token: params.token,
  });

  await client.query(
    `INSERT INTO team_standings (
       season_id, team_code, played, won, lost, tied, no_result, points,
       runs_for, legal_balls_for, runs_against, legal_balls_against,
       nrr, win_pct, last_five, streak_type, streak_count, updated_at
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16,$17,NOW())
     ON CONFLICT (season_id, team_code) DO UPDATE SET
       played = EXCLUDED.played,
       won = EXCLUDED.won,
       lost = EXCLUDED.lost,
       tied = EXCLUDED.tied,
       no_result = EXCLUDED.no_result,
       points = EXCLUDED.points,
       runs_for = EXCLUDED.runs_for,
       legal_balls_for = EXCLUDED.legal_balls_for,
       runs_against = EXCLUDED.runs_against,
       legal_balls_against = EXCLUDED.legal_balls_against,
       nrr = EXCLUDED.nrr,
       win_pct = EXCLUDED.win_pct,
       last_five = EXCLUDED.last_five,
       streak_type = EXCLUDED.streak_type,
       streak_count = EXCLUDED.streak_count,
       updated_at = NOW()`,
    [
      params.seasonId,
      code,
      played,
      won,
      lost,
      tied,
      noResult,
      points,
      runsFor,
      ballsFor,
      runsAgainst,
      ballsAgainst,
      nrr,
      winPct,
      JSON.stringify(form.lastFive),
      form.streakType,
      form.streakCount,
    ],
  );
}

/**
 * Idempotently applies a completed/no-result match into the active season standings.
 * Safe to invoke repeatedly — `standings_match_ledger` guarantees zero double counting.
 */
export async function applyMatchResultToStandings(
  matchKey: string,
  input: MatchStandingInput,
): Promise<{ applied: boolean; seasonId: string; standings: TeamStandingRow[] }> {
  const calc = computePointsAndTokens(input);

  const txResult = await withTransaction(async (client) => {
    const season = await getOrCreateActiveSeason(client);
    const ledger = await client.query<{ match_key: string }>(
      `INSERT INTO standings_match_ledger (match_key, season_id, team_a, team_b, outcome, details)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)
       ON CONFLICT (match_key) DO NOTHING
       RETURNING match_key`,
      [
        matchKey,
        season.id,
        input.teamA.toUpperCase(),
        input.teamB.toUpperCase(),
        calc.outcome,
        JSON.stringify(input),
      ],
    );

    if (!ledger.rows[0]) {
      return { applied: false, seasonId: season.id };
    }

    await applyStandingSideTx(client, {
      seasonId: season.id,
      teamCode: input.teamA,
      pointsAdd: calc.teamAPoints,
      token: calc.teamAToken,
      wonAdd: calc.teamAToken === "W" ? 1 : 0,
      lostAdd: calc.teamAToken === "L" ? 1 : 0,
      tiedAdd: calc.teamAToken === "T" ? 1 : 0,
      nrAdd: calc.teamAToken === "NR" ? 1 : 0,
      runsForAdd: calc.includeInNrr ? input.inn1Runs : 0,
      ballsForAdd: calc.includeInNrr ? calc.effBallsA : 0,
      runsAgainstAdd: calc.includeInNrr ? input.inn2Runs : 0,
      ballsAgainstAdd: calc.includeInNrr ? calc.effBallsB : 0,
    });

    await applyStandingSideTx(client, {
      seasonId: season.id,
      teamCode: input.teamB,
      pointsAdd: calc.teamBPoints,
      token: calc.teamBToken,
      wonAdd: calc.teamBToken === "W" ? 1 : 0,
      lostAdd: calc.teamBToken === "L" ? 1 : 0,
      tiedAdd: calc.teamBToken === "T" ? 1 : 0,
      nrAdd: calc.teamBToken === "NR" ? 1 : 0,
      runsForAdd: calc.includeInNrr ? input.inn2Runs : 0,
      ballsForAdd: calc.includeInNrr ? calc.effBallsB : 0,
      runsAgainstAdd: calc.includeInNrr ? input.inn1Runs : 0,
      ballsAgainstAdd: calc.includeInNrr ? calc.effBallsA : 0,
    });

    return { applied: true, seasonId: season.id };
  });

  const { standings } = await getStandings(txResult.seasonId);
  return { applied: txResult.applied, seasonId: txResult.seasonId, standings };
}

/**
 * Idempotently imports all previously completed/abandoned archived matches on startup.
 */
export async function backfillStandingsFromCompletedMatches(): Promise<number> {
  const res = await query<{
    id: string;
    team_a: string;
    team_b: string;
    overs_limit: number;
    status: string;
    inn1_runs: number;
    inn1_wickets: number;
    inn1_legal_balls: number;
    inn2_runs: number;
    inn2_wickets: number;
    inn2_legal_balls: number;
  }>(
    `SELECT id, team_a, team_b, overs_limit, status,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls
     FROM matches
     WHERE id <> 'demo' AND status IN ('completed', 'abandoned')
     ORDER BY COALESCE(completed_at, updated_at) ASC, id ASC`,
  );

  let appliedCount = 0;
  for (const row of res.rows) {
    const r = await applyMatchResultToStandings(row.id, {
      teamA: row.team_a,
      teamB: row.team_b,
      inn1Runs: Number(row.inn1_runs ?? 0),
      inn1Wickets: Number(row.inn1_wickets ?? 0),
      inn1LegalBalls: Number(row.inn1_legal_balls ?? 0),
      inn2Runs: Number(row.inn2_runs ?? 0),
      inn2Wickets: Number(row.inn2_wickets ?? 0),
      inn2LegalBalls: Number(row.inn2_legal_balls ?? 0),
      oversLimit: Number(row.overs_limit ?? 20),
      isNoResult: row.status === "abandoned",
    });
    if (r.applied) appliedCount += 1;
  }
  return appliedCount;
}

export async function getTeamDetails(teamCode: string, seasonId?: string) {
  const code = teamCode.toUpperCase();
  const team = getTeamByCode(code);
  const { season, standings } = await getStandings(seasonId);
  const standing = standings.find((s) => s.teamCode.toUpperCase() === code) ?? null;

  const historyRes = await query<{
    id: string;
    title: string;
    team_a: string;
    team_b: string;
    status: string;
    inn1_runs: number;
    inn1_wickets: number;
    inn1_legal_balls: number;
    inn2_runs: number;
    inn2_wickets: number;
    inn2_legal_balls: number;
    result: string | null;
    completed_at: Date | null;
  }>(
    `SELECT id, title, team_a, team_b, status,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls,
            result, completed_at
     FROM matches
     WHERE id <> 'demo'
       AND status IN ('completed', 'abandoned')
       AND (UPPER(team_a) = $1 OR UPPER(team_b) = $1)
     ORDER BY COALESCE(completed_at, updated_at) DESC
     LIMIT 30`,
    [code],
  );

  let highestTotal: { runs: number; wickets: number; overs: string; vs: string; matchId: string } | null = null;
  const matchHistory = historyRes.rows.map((m) => {
    const isTeamA = m.team_a.toUpperCase() === code;
    const teamRuns = isTeamA ? Number(m.inn1_runs) : Number(m.inn2_runs);
    const teamWkts = isTeamA ? Number(m.inn1_wickets) : Number(m.inn2_wickets);
    const teamBalls = isTeamA ? Number(m.inn1_legal_balls) : Number(m.inn2_legal_balls);
    const opp = isTeamA ? m.team_b : m.team_a;
    if (!highestTotal || teamRuns > highestTotal.runs) {
      highestTotal = {
        runs: teamRuns,
        wickets: teamWkts,
        overs: formatOvers(teamBalls),
        vs: opp,
        matchId: m.id,
      };
    }
    return {
      id: m.id,
      title: m.title,
      teamA: m.team_a,
      teamB: m.team_b,
      status: m.status,
      inn1: `${m.inn1_runs}/${m.inn1_wickets} (${formatOvers(Number(m.inn1_legal_balls))})`,
      inn2: `${m.inn2_runs}/${m.inn2_wickets} (${formatOvers(Number(m.inn2_legal_balls))})`,
      result: m.result,
      completedAt: m.completed_at ? new Date(m.completed_at).toISOString() : null,
    };
  });

  // Aggregate leading run scorer and wicket taker from actual persisted balls for this team's players
  const playerNames = team.players.map((p) => p.name);
  let leadingRunScorer: { name: string; runs: number; balls: number } | null = null;
  let leadingWicketTaker: { name: string; wickets: number; runs: number } | null = null;

  if (playerNames.length > 0) {
    const batRes = await query<{ batter: string; runs: string; balls: string }>(
      `SELECT batter,
              SUM(runs_off_bat)::text AS runs,
              SUM(CASE WHEN extra_type IN ('wide') THEN 0 ELSE 1 END)::text AS balls
       FROM balls
       WHERE batter = ANY($1::text[])
       GROUP BY batter
       ORDER BY SUM(runs_off_bat) DESC
       LIMIT 1`,
      [playerNames],
    );
    if (batRes.rows[0]) {
      leadingRunScorer = {
        name: batRes.rows[0].batter,
        runs: Number(batRes.rows[0].runs),
        balls: Number(batRes.rows[0].balls),
      };
    }

    const bowlRes = await query<{ bowler: string; wickets: string; runs: string }>(
      `SELECT bowler,
              SUM(CASE WHEN is_wicket = TRUE AND COALESCE(wicket_type, '') NOT IN ('run out', 'obstructing the field', 'hit the ball twice', 'timed out', 'retired out') THEN 1 ELSE 0 END)::text AS wickets,
              SUM(CASE WHEN extra_type IN ('bye', 'legbye') THEN 0 ELSE total_runs END)::text AS runs
       FROM balls
       WHERE bowler = ANY($1::text[])
       GROUP BY bowler
       ORDER BY SUM(CASE WHEN is_wicket = TRUE AND COALESCE(wicket_type, '') NOT IN ('run out', 'obstructing the field', 'hit the ball twice', 'timed out', 'retired out') THEN 1 ELSE 0 END) DESC,
                SUM(CASE WHEN extra_type IN ('bye', 'legbye') THEN 0 ELSE total_runs END) ASC
       LIMIT 1`,
      [playerNames],
    );
    if (bowlRes.rows[0] && Number(bowlRes.rows[0].wickets) > 0) {
      leadingWicketTaker = {
        name: bowlRes.rows[0].bowler,
        wickets: Number(bowlRes.rows[0].wickets),
        runs: Number(bowlRes.rows[0].runs),
      };
    }
  }

  return {
    season,
    team,
    standing,
    highestTotal,
    leadingRunScorer,
    leadingWicketTaker,
    matchHistory,
  };
}

export async function createNewSeasonAndArchiveCurrent(params: {
  name: string;
  admin: Pick<AuthUser, "id" | "email">;
}) {
  const cleanName = params.name.trim();
  const slug = `${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}-${Date.now().toString(36)}`;

  const season = await withTransaction(async (client) => {
    await client.query(
      `UPDATE seasons SET status = 'archived', ended_at = NOW() WHERE status = 'active'`,
    );
    const ins = await client.query<{
      id: string;
      name: string;
      slug: string;
      status: "active" | "archived";
      started_at: Date;
      ended_at: Date | null;
    }>(
      `INSERT INTO seasons (name, slug, status)
       VALUES ($1, $2, 'active')
       RETURNING id, name, slug, status, started_at, ended_at`,
      [cleanName, slug],
    );
    return mapSeason(ins.rows[0]);
  });

  await writeAuditLog({
    admin: params.admin,
    action: "standings.season_create",
    targetType: "season",
    targetId: season.id,
    details: { name: season.name },
  });

  return season;
}

export async function applyAuditedPointsCorrection(params: {
  teamCode: string;
  pointsDelta: number;
  reason: string;
  admin: Pick<AuthUser, "id" | "email">;
}) {
  const code = params.teamCode.toUpperCase();
  const reason = params.reason.trim();
  if (!reason) throw new Error("An audit reason is required for points corrections");

  const season = await withTransaction(async (client) => {
    const active = await getOrCreateActiveSeason(client);
    await client.query(
      `INSERT INTO team_standings (season_id, team_code, points, updated_at)
       VALUES ($1, $2, GREATEST(0, $3), NOW())
       ON CONFLICT (season_id, team_code) DO UPDATE SET
         points = GREATEST(0, team_standings.points + $3),
         updated_at = NOW()`,
      [active.id, code, params.pointsDelta],
    );
    await client.query(
      `INSERT INTO standings_corrections (season_id, team_code, points_delta, reason, admin_id, admin_email)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [active.id, code, params.pointsDelta, reason, params.admin.id, params.admin.email],
    );
    return active;
  });

  await writeAuditLog({
    admin: params.admin,
    action: "standings.points_correction",
    targetType: "team_standing",
    targetId: code,
    details: { seasonId: season.id, pointsDelta: params.pointsDelta, reason },
  });

  return getStandings(season.id);
}

export async function listCorrections(seasonId?: string) {
  const res = seasonId
    ? await query(
        `SELECT * FROM standings_corrections WHERE season_id = $1 ORDER BY created_at DESC LIMIT 50`,
        [seasonId],
      )
    : await query(`SELECT * FROM standings_corrections ORDER BY created_at DESC LIMIT 50`);
  return res.rows.map((r: any) => ({
    id: r.id,
    seasonId: r.season_id,
    teamCode: r.team_code,
    pointsDelta: Number(r.points_delta),
    reason: r.reason,
    adminEmail: r.admin_email,
    createdAt: new Date(r.created_at).toISOString(),
  }));
}
