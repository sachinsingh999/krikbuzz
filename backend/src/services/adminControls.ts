import { query, withTransaction } from "../db/pool";
import type {
  AuthUser,
  MatchStatus,
  MatchStatusWsEvent,
  SimulationMode,
  UpcomingFixture,
} from "../types";
import {
  generateFixtureQueue,
  getTeamByCode,
  hasTeamCode,
  pickNextFixture,
  removeTeamOverride,
  setTeamEnabledState,
  simulateToss,
  upsertTeamOverride,
  type InternationalTeam,
} from "./internationalTeams";
import {
  emitMatchReset,
  emitMatchStarted,
  emitMatchStatusChanged,
  getMatchState,
  getUpcomingFixtures,
  UPCOMING_QUEUE_SIZE,
} from "./matchEngine";

export class AdminActionError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "AdminActionError";
  }
}

const VALID_STATUS_TRANSITIONS: Record<MatchStatus, MatchStatus[]> = {
  upcoming: ["scheduled", "live", "cancelled"],
  scheduled: ["live", "paused", "cancelled", "abandoned"],
  live: ["paused", "innings_break", "completed", "abandoned"],
  paused: ["live", "innings_break", "abandoned", "completed"],
  innings_break: ["live", "paused", "abandoned"],
  completed: ["live", "scheduled"],
  abandoned: ["live", "scheduled"],
  cancelled: ["scheduled", "live"],
};

export function isSimulationRunnable(status: MatchStatus, mode: SimulationMode): boolean {
  return mode === "auto" && (status === "live" || status === "completed");
}

export function canTransitionMatchStatus(from: MatchStatus, to: MatchStatus): boolean {
  if (from === to) return true; // idempotent
  return VALID_STATUS_TRANSITIONS[from]?.includes(to) ?? false;
}

export function clampSimulationIntervalMs(value: number): number {
  if (!Number.isFinite(value)) return 2500;
  return Math.max(500, Math.min(Math.round(value), 10_000));
}

export async function writeAuditLog(params: {
  admin: Pick<AuthUser, "id" | "email">;
  action: string;
  targetType: string;
  targetId?: string | null;
  details?: Record<string, unknown>;
}): Promise<void> {
  await query(
    `INSERT INTO admin_audit_logs (admin_id, admin_email, action, target_type, target_id, details)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
    [
      params.admin.id,
      params.admin.email,
      params.action,
      params.targetType,
      params.targetId ?? null,
      JSON.stringify(params.details ?? {}),
    ],
  );
}

export async function listAuditLogs(limit = 50) {
  const safeLimit = Math.max(1, Math.min(Math.floor(limit), 200));
  const res = await query<{
    id: string;
    admin_id: string | null;
    admin_email: string;
    action: string;
    target_type: string;
    target_id: string | null;
    details: Record<string, unknown>;
    created_at: Date;
  }>(
    `SELECT id, admin_id, admin_email, action, target_type, target_id, details, created_at
     FROM admin_audit_logs
     ORDER BY created_at DESC
     LIMIT $1`,
    [safeLimit],
  );

  return res.rows.map((r) => ({
    id: r.id,
    adminId: r.admin_id,
    adminEmail: r.admin_email,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    details: r.details ?? {},
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

function buildStatusEvent(row: {
  id: string;
  status: MatchStatus;
  status_reason?: string | null;
  simulation_mode?: string | null;
  simulation_interval_ms?: number | null;
  loop_count: number;
  last_seq: number;
}): MatchStatusWsEvent {
  return {
    type: "match_status",
    matchId: row.id,
    status: row.status,
    reason: row.status_reason ?? null,
    simulationMode: row.simulation_mode === "manual" ? "manual" : "auto",
    simulationIntervalMs: Number(row.simulation_interval_ms ?? 2500),
    loopCount: Number(row.loop_count),
    seq: Number(row.last_seq),
    timestamp: new Date().toISOString(),
  };
}

export async function setMatchStatus(params: {
  matchId: string;
  targetStatus: MatchStatus;
  reason?: string | null;
  admin: Pick<AuthUser, "id" | "email">;
  action: string;
}): Promise<MatchStatusWsEvent> {
  const updated = await withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      status: MatchStatus;
      status_reason: string | null;
      simulation_mode: string;
      simulation_interval_ms: number;
      loop_count: number;
      last_seq: number;
    }>(
      `SELECT id, status, status_reason, simulation_mode, simulation_interval_ms, loop_count, last_seq
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [params.matchId],
    );
    const current = res.rows[0];
    if (!current) throw new AdminActionError(404, `Match not found: ${params.matchId}`);

    if (!canTransitionMatchStatus(current.status, params.targetStatus)) {
      throw new AdminActionError(
        409,
        `Cannot transition match from '${current.status}' to '${params.targetStatus}'`,
      );
    }

    const nextReason =
      params.targetStatus === "live" ? null : params.reason?.trim() || current.status_reason || null;

    const upd = await client.query<typeof current>(
      `UPDATE matches
       SET status = $2,
           status_reason = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, status_reason, simulation_mode, simulation_interval_ms, loop_count, last_seq`,
      [params.matchId, params.targetStatus, nextReason],
    );
    return upd.rows[0];
  });

  const event = buildStatusEvent(updated);
  emitMatchStatusChanged(event);
  await writeAuditLog({
    admin: params.admin,
    action: params.action,
    targetType: "match",
    targetId: params.matchId,
    details: { status: params.targetStatus, reason: event.reason },
  });
  return event;
}

export async function updateSimulationSettings(params: {
  matchId: string;
  mode?: SimulationMode;
  intervalMs?: number;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<MatchStatusWsEvent> {
  const updated = await withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
      status: MatchStatus;
      status_reason: string | null;
      simulation_mode: string;
      simulation_interval_ms: number;
      loop_count: number;
      last_seq: number;
    }>(
      `SELECT id, status, status_reason, simulation_mode, simulation_interval_ms, loop_count, last_seq
       FROM matches
       WHERE id = $1
       FOR UPDATE`,
      [params.matchId],
    );
    const current = res.rows[0];
    if (!current) throw new AdminActionError(404, `Match not found: ${params.matchId}`);

    const nextMode: SimulationMode = params.mode ?? (current.simulation_mode === "manual" ? "manual" : "auto");
    const nextInterval =
      params.intervalMs !== undefined
        ? clampSimulationIntervalMs(params.intervalMs)
        : Number(current.simulation_interval_ms ?? 2500);

    const upd = await client.query<typeof current>(
      `UPDATE matches
       SET simulation_mode = $2,
           simulation_interval_ms = $3,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, status, status_reason, simulation_mode, simulation_interval_ms, loop_count, last_seq`,
      [params.matchId, nextMode, nextInterval],
    );
    return upd.rows[0];
  });

  const event = buildStatusEvent(updated);
  emitMatchStatusChanged(event);
  await writeAuditLog({
    admin: params.admin,
    action: "match.simulation_settings",
    targetType: "match",
    targetId: params.matchId,
    details: { mode: event.simulationMode, intervalMs: event.simulationIntervalMs },
  });
  return event;
}

export async function abandonCurrentMatch(params: {
  matchId: string;
  reason: string;
  admin: Pick<AuthUser, "id" | "email">;
}) {
  const reason = params.reason.trim() || "Abandoned by admin";
  const result = await withTransaction(async (client) => {
    const res = await client.query<{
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
      match_cycle_id: string | null;
      venue: string | null;
      toss_winner: string | null;
      toss_decision: string | null;
      toss_summary: string | null;
      simulation_mode: string;
      simulation_interval_ms: number;
    }>(
      `SELECT id, title, team_a, team_b, overs_limit, status, innings, runs, wickets, legal_balls,
              last_seq, loop_count, inn1_runs, inn1_wickets, inn1_legal_balls,
              inn2_runs, inn2_wickets, inn2_legal_balls, match_cycle_id, venue,
              toss_winner, toss_decision, toss_summary, simulation_mode, simulation_interval_ms
       FROM matches WHERE id = $1 FOR UPDATE`,
      [params.matchId],
    );
    const m = res.rows[0];
    if (!m) throw new AdminActionError(404, `Match not found: ${params.matchId}`);

    const summary = `Match abandoned — ${reason}`;
    await client.query(
      `UPDATE matches
       SET status = 'abandoned',
           status_reason = $2,
           result = $3,
           completed_at = NOW(),
           updated_at = NOW()
       WHERE id = $1`,
      [params.matchId, reason, summary],
    );

    const archiveId = `${params.matchId}-match-${String(m.loop_count).padStart(3, "0")}`;
    await client.query(
      `INSERT INTO matches (
         id, title, team_a, team_b, overs_limit, status, innings,
         runs, wickets, legal_balls, last_seq, loop_count,
         inn1_runs, inn1_wickets, inn1_legal_balls,
         inn2_runs, inn2_wickets, inn2_legal_balls,
         result, status_reason, completed_at, source_match_id,
         match_cycle_id, venue, toss_winner, toss_decision, toss_summary
       )
       VALUES ($1,$2,$3,$4,$5,'abandoned',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NOW(),$20,$21,$22,$23,$24,$25)
       ON CONFLICT (id) DO NOTHING`,
      [
        archiveId,
        `${getTeamByCode(m.team_a).name} vs ${getTeamByCode(m.team_b).name} — Match #${m.loop_count}`,
        m.team_a,
        m.team_b,
        Number(m.overs_limit),
        Number(m.innings),
        Number(m.runs),
        Number(m.wickets),
        Number(m.legal_balls),
        Number(m.last_seq),
        Number(m.loop_count),
        Number(m.inn1_runs ?? 0),
        Number(m.inn1_wickets ?? 0),
        Number(m.inn1_legal_balls ?? 0),
        Number(m.inn2_runs ?? 0),
        Number(m.inn2_wickets ?? 0),
        Number(m.inn2_legal_balls ?? 0),
        summary,
        reason,
        params.matchId,
        m.match_cycle_id,
        m.venue,
        m.toss_winner,
        m.toss_decision,
        m.toss_summary,
      ],
    );

    return {
      archiveId,
      event: buildStatusEvent({ ...m, status: "abandoned", status_reason: reason }),
    };
  });

  emitMatchStatusChanged(result.event);
  await writeAuditLog({
    admin: params.admin,
    action: "match.abandon",
    targetType: "match",
    targetId: params.matchId,
    details: { reason, archiveId: result.archiveId },
  });
  return result;
}

export async function startFreshMatchCycle(params: {
  matchId: string;
  mode: "restart" | "next";
  reason?: string;
  admin: Pick<AuthUser, "id" | "email">;
}) {
  const outcome = await withTransaction(async (client) => {
    const res = await client.query<{
      id: string;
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
      match_cycle_id: string | null;
      venue: string | null;
      toss_winner: string | null;
      toss_decision: string | null;
      toss_summary: string | null;
      format: string | null;
      simulation_mode: string;
      simulation_interval_ms: number;
    }>(
      `SELECT id, team_a, team_b, overs_limit, status, innings, runs, wickets, legal_balls,
              last_seq, loop_count, inn1_runs, inn1_wickets, inn1_legal_balls,
              inn2_runs, inn2_wickets, inn2_legal_balls, match_cycle_id, venue,
              toss_winner, toss_decision, toss_summary, format, simulation_mode, simulation_interval_ms
       FROM matches WHERE id = $1 FOR UPDATE`,
      [params.matchId],
    );
    const m = res.rows[0];
    if (!m) throw new AdminActionError(404, `Match not found: ${params.matchId}`);

    // Preserve previous cycle in archive if it had deliveries and wasn't already completed/abandoned
    if (Number(m.inn1_legal_balls ?? 0) > 0 || Number(m.inn2_legal_balls ?? 0) > 0 || Number(m.legal_balls ?? 0) > 0) {
      if (m.status !== "completed" && m.status !== "abandoned") {
        const archiveId = `${params.matchId}-match-${String(m.loop_count).padStart(3, "0")}`;
        const archiveReason = params.reason?.trim() || (params.mode === "restart" ? "Restarted by admin" : "Ended to start next fixture");
        await client.query(
          `INSERT INTO matches (
             id, title, team_a, team_b, overs_limit, status, innings,
             runs, wickets, legal_balls, last_seq, loop_count,
             inn1_runs, inn1_wickets, inn1_legal_balls,
             inn2_runs, inn2_wickets, inn2_legal_balls,
             result, status_reason, completed_at, source_match_id,
             match_cycle_id, venue, toss_winner, toss_decision, toss_summary
           )
           VALUES ($1,$2,$3,$4,$5,'abandoned',$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,NOW(),$20,$21,$22,$23,$24,$25)
           ON CONFLICT (id) DO NOTHING`,
          [
            archiveId,
            `${getTeamByCode(m.team_a).name} vs ${getTeamByCode(m.team_b).name} — Match #${m.loop_count}`,
            m.team_a,
            m.team_b,
            Number(m.overs_limit),
            Number(m.innings),
            Number(m.runs),
            Number(m.wickets),
            Number(m.legal_balls),
            Number(m.last_seq),
            Number(m.loop_count),
            Number(m.inn1_runs ?? 0),
            Number(m.inn1_wickets ?? 0),
            Number(m.inn1_legal_balls ?? 0),
            Number(m.inn2_runs ?? 0),
            Number(m.inn2_wickets ?? 0),
            Number(m.inn2_legal_balls ?? 0),
            `Match abandoned — ${archiveReason}`,
            archiveReason,
            params.matchId,
            m.match_cycle_id,
            m.venue,
            m.toss_winner,
            m.toss_decision,
            m.toss_summary,
          ],
        );
      }
    }

    const nextLoop = Number(m.loop_count) + 1;
    let teamA = m.team_a;
    let teamB = m.team_b;
    let venue = m.venue ?? `${getTeamByCode(m.team_a).homeVenues[0] ?? "International Stadium"}`;
    let format = m.format ?? "T20";
    let oversLimit = Number(m.overs_limit ?? 20);
    let fixedTossWinner: string | null = null;
    let fixedTossDecision: "bat" | "bowl" | null = null;

    if (params.mode === "next") {
      const q = await client.query<{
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
        [params.matchId],
      );
      if (q.rows[0]) {
        await client.query(`DELETE FROM upcoming_fixtures WHERE id = $1`, [q.rows[0].id]);
        teamA = q.rows[0].team_a;
        teamB = q.rows[0].team_b;
        venue = q.rows[0].venue;
        format = q.rows[0].format ?? "T20";
        oversLimit = Number(q.rows[0].overs_limit ?? 20);
        fixedTossWinner = q.rows[0].toss_winner;
        fixedTossDecision =
          q.rows[0].toss_decision === "bowl"
            ? "bowl"
            : q.rows[0].toss_decision === "bat"
              ? "bat"
              : null;
      } else {
        const picked = pickNextFixture({ previousMatchup: { teamA: m.team_a, teamB: m.team_b } });
        teamA = picked.teamA;
        teamB = picked.teamB;
        venue = picked.venue;
      }
    }

    const toss =
      fixedTossWinner &&
      fixedTossDecision &&
      (fixedTossWinner === teamA || fixedTossWinner === teamB)
        ? (() => {
            const loser = fixedTossWinner === teamA ? teamB : teamA;
            return {
              winner: fixedTossWinner,
              decision: fixedTossDecision,
              battingFirst: fixedTossDecision === "bat" ? fixedTossWinner : loser,
              bowlingFirst: fixedTossDecision === "bat" ? loser : fixedTossWinner,
              summary: `${getTeamByCode(fixedTossWinner).name} won the toss and opted to ${fixedTossDecision} first`,
            };
          })()
        : simulateToss(teamA, teamB);

    const matchCycleId = `${params.matchId}-cycle-${String(nextLoop).padStart(3, "0")}`;
    const title = `${getTeamByCode(toss.battingFirst).name} vs ${getTeamByCode(toss.bowlingFirst).name} — Live ${format}`;
    const nowIso = new Date().toISOString();

    await client.query(
      `UPDATE matches
       SET title = $2,
           team_a = $3,
           team_b = $4,
           overs_limit = $5,
           format = $6,
           status = 'live',
           status_reason = NULL,
           innings = 1,
           runs = 0,
           wickets = 0,
           legal_balls = 0,
           loop_count = $7,
           inn1_runs = 0,
           inn1_wickets = 0,
           inn1_legal_balls = 0,
           inn2_runs = 0,
           inn2_wickets = 0,
           inn2_legal_balls = 0,
           result = NULL,
           completed_at = NULL,
           match_cycle_id = $8,
           venue = $9,
           toss_winner = $10,
           toss_decision = $11,
           toss_summary = $12,
           updated_at = NOW()
       WHERE id = $1`,
      [
        params.matchId,
        title,
        toss.battingFirst,
        toss.bowlingFirst,
        oversLimit,
        format,
        nextLoop,
        matchCycleId,
        venue,
        toss.winner,
        toss.decision,
        toss.summary,
      ],
    );

    return {
      reset: {
        matchId: params.matchId,
        loopCount: nextLoop,
        seq: Number(m.last_seq),
        timestamp: nowIso,
      },
      started: {
        matchId: params.matchId,
        matchCycleId,
        loopCount: nextLoop,
        teamA: toss.battingFirst,
        teamB: toss.bowlingFirst,
        title,
        venue,
        toss: { winner: toss.winner, decision: toss.decision, summary: toss.summary },
        seq: Number(m.last_seq),
        timestamp: nowIso,
      },
      statusEvent: buildStatusEvent({
        id: params.matchId,
        status: "live",
        status_reason: null,
        simulation_mode: m.simulation_mode,
        simulation_interval_ms: m.simulation_interval_ms,
        loop_count: nextLoop,
        last_seq: Number(m.last_seq),
      }),
    };
  });

  emitMatchReset(outcome.reset);
  emitMatchStarted(outcome.started);
  emitMatchStatusChanged(outcome.statusEvent);

  await writeAuditLog({
    admin: params.admin,
    action: params.mode === "restart" ? "match.restart" : "match.next_fixture",
    targetType: "match",
    targetId: params.matchId,
    details: {
      loopCount: outcome.started.loopCount,
      matchCycleId: outcome.started.matchCycleId,
      teamA: outcome.started.teamA,
      teamB: outcome.started.teamB,
      reason: params.reason ?? null,
    },
  });

  return outcome;
}

export async function configureMatchToss(params: {
  matchId: string;
  winner: string;
  decision: "bat" | "bowl";
  admin: Pick<AuthUser, "id" | "email">;
}) {
  const m = await getMatchState(params.matchId);
  if (!m) throw new AdminActionError(404, `Match not found: ${params.matchId}`);
  const winner = params.winner.toUpperCase();
  if (winner !== m.team_a.toUpperCase() && winner !== m.team_b.toUpperCase()) {
    throw new AdminActionError(400, "Toss winner must be one of the two playing teams");
  }
  const summary = `${getTeamByCode(winner).name} won the toss and opted to ${params.decision} first`;
  await query(
    `UPDATE matches
     SET toss_winner = $2, toss_decision = $3, toss_summary = $4, updated_at = NOW()
     WHERE id = $1`,
    [params.matchId, winner, params.decision, summary],
  );
  await writeAuditLog({
    admin: params.admin,
    action: "match.configure_toss",
    targetType: "match",
    targetId: params.matchId,
    details: { winner, decision: params.decision },
  });
  return { winner, decision: params.decision, summary };
}

export async function createUpcomingFixture(params: {
  matchId?: string;
  teamA: string;
  teamB: string;
  venue: string;
  format?: string;
  oversLimit?: number;
  scheduledAt?: string | null;
  tossWinner?: string | null;
  tossDecision?: "bat" | "bowl" | null;
  teamACaptain?: string | null;
  teamBCaptain?: string | null;
  teamAXi?: string[] | null;
  teamBXi?: string[] | null;
  teamABowlers?: string[] | null;
  teamBBowlers?: string[] | null;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<UpcomingFixture[]> {
  const matchId = params.matchId ?? "demo";
  const teamA = params.teamA.toUpperCase();
  const teamB = params.teamB.toUpperCase();
  if (teamA === teamB) throw new AdminActionError(400, "Both teams cannot be the same");
  if (!hasTeamCode(teamA) || !hasTeamCode(teamB)) {
    throw new AdminActionError(400, "Invalid team code selected");
  }

  const posRes = await query<{ max_pos: number | null }>(
    `SELECT MAX(position) AS max_pos FROM upcoming_fixtures WHERE match_id = $1`,
    [matchId],
  );
  const nextPos = Number(posRes.rows[0]?.max_pos ?? 0) + 1;

  const ins = await query<{ id: string }>(
    `INSERT INTO upcoming_fixtures (
       match_id, position, team_a, team_b, venue, format, overs_limit, scheduled_at,
       status, toss_winner, toss_decision, team_a_captain, team_b_captain,
       team_a_xi, team_b_xi, team_a_bowlers, team_b_bowlers
     )
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'scheduled',$9,$10,$11,$12,$13::jsonb,$14::jsonb,$15::jsonb,$16::jsonb)
     RETURNING id`,
    [
      matchId,
      nextPos,
      teamA,
      teamB,
      params.venue.trim(),
      params.format ?? "T20",
      params.oversLimit ?? 20,
      params.scheduledAt ? new Date(params.scheduledAt) : null,
      params.tossWinner ? params.tossWinner.toUpperCase() : null,
      params.tossDecision ?? null,
      params.teamACaptain ?? null,
      params.teamBCaptain ?? null,
      params.teamAXi ? JSON.stringify(params.teamAXi) : null,
      params.teamBXi ? JSON.stringify(params.teamBXi) : null,
      params.teamABowlers ? JSON.stringify(params.teamABowlers) : null,
      params.teamBBowlers ? JSON.stringify(params.teamBBowlers) : null,
    ],
  );

  await writeAuditLog({
    admin: params.admin,
    action: "fixture.create",
    targetType: "fixture",
    targetId: ins.rows[0].id,
    details: { teamA, teamB, venue: params.venue, format: params.format ?? "T20" },
  });

  return getUpcomingFixtures(matchId, { includeCancelled: true });
}

export async function updateUpcomingFixture(params: {
  id: string;
  teamA?: string;
  teamB?: string;
  venue?: string;
  format?: string;
  oversLimit?: number;
  scheduledAt?: string | null;
  status?: "scheduled" | "cancelled";
  tossWinner?: string | null;
  tossDecision?: "bat" | "bowl" | null;
  teamACaptain?: string | null;
  teamBCaptain?: string | null;
  teamAXi?: string[] | null;
  teamBXi?: string[] | null;
  teamABowlers?: string[] | null;
  teamBBowlers?: string[] | null;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<UpcomingFixture[]> {
  const existing = await query<{ team_a: string; team_b: string; match_id: string }>(
    `SELECT team_a, team_b, match_id FROM upcoming_fixtures WHERE id = $1`,
    [params.id],
  );
  if (!existing.rows[0]) throw new AdminActionError(404, "Fixture not found");

  const teamA = (params.teamA ?? existing.rows[0].team_a).toUpperCase();
  const teamB = (params.teamB ?? existing.rows[0].team_b).toUpperCase();
  if (teamA === teamB) throw new AdminActionError(400, "Both teams cannot be the same");

  await query(
    `UPDATE upcoming_fixtures
     SET team_a = $2,
         team_b = $3,
         venue = COALESCE($4, venue),
         format = COALESCE($5, format),
         overs_limit = COALESCE($6, overs_limit),
         scheduled_at = CASE WHEN $7::boolean THEN $8 ELSE scheduled_at END,
         status = COALESCE($9, status),
         toss_winner = CASE WHEN $10::boolean THEN $11 ELSE toss_winner END,
         toss_decision = CASE WHEN $12::boolean THEN $13 ELSE toss_decision END,
         team_a_captain = COALESCE($14, team_a_captain),
         team_b_captain = COALESCE($15, team_b_captain),
         team_a_xi = CASE WHEN $16::boolean THEN $17::jsonb ELSE team_a_xi END,
         team_b_xi = CASE WHEN $18::boolean THEN $19::jsonb ELSE team_b_xi END,
         team_a_bowlers = CASE WHEN $20::boolean THEN $21::jsonb ELSE team_a_bowlers END,
         team_b_bowlers = CASE WHEN $22::boolean THEN $23::jsonb ELSE team_b_bowlers END
     WHERE id = $1`,
    [
      params.id,
      teamA,
      teamB,
      params.venue ?? null,
      params.format ?? null,
      params.oversLimit ?? null,
      params.scheduledAt !== undefined,
      params.scheduledAt ? new Date(params.scheduledAt) : null,
      params.status ?? null,
      params.tossWinner !== undefined,
      params.tossWinner ? params.tossWinner.toUpperCase() : null,
      params.tossDecision !== undefined,
      params.tossDecision ?? null,
      params.teamACaptain ?? null,
      params.teamBCaptain ?? null,
      params.teamAXi !== undefined,
      params.teamAXi ? JSON.stringify(params.teamAXi) : null,
      params.teamBXi !== undefined,
      params.teamBXi ? JSON.stringify(params.teamBXi) : null,
      params.teamABowlers !== undefined,
      params.teamABowlers ? JSON.stringify(params.teamABowlers) : null,
      params.teamBBowlers !== undefined,
      params.teamBBowlers ? JSON.stringify(params.teamBBowlers) : null,
    ],
  );

  await writeAuditLog({
    admin: params.admin,
    action: params.status === "cancelled" ? "fixture.cancel" : "fixture.update",
    targetType: "fixture",
    targetId: params.id,
    details: { teamA, teamB, status: params.status ?? "scheduled", venue: params.venue },
  });

  return getUpcomingFixtures(existing.rows[0].match_id, { includeCancelled: true });
}

export async function reorderUpcomingFixtures(params: {
  matchId?: string;
  orderedIds: string[];
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<UpcomingFixture[]> {
  const matchId = params.matchId ?? "demo";
  await withTransaction(async (client) => {
    // Move to temporary negative positions first to avoid UNIQUE (match_id, position) collision
    for (let i = 0; i < params.orderedIds.length; i++) {
      await client.query(
        `UPDATE upcoming_fixtures SET position = $2 WHERE id = $1 AND match_id = $3`,
        [params.orderedIds[i], -(i + 1), matchId],
      );
    }
    for (let i = 0; i < params.orderedIds.length; i++) {
      await client.query(
        `UPDATE upcoming_fixtures SET position = $2 WHERE id = $1 AND match_id = $3`,
        [params.orderedIds[i], i + 1, matchId],
      );
    }
  });

  await writeAuditLog({
    admin: params.admin,
    action: "fixture.reorder",
    targetType: "fixture",
    targetId: matchId,
    details: { orderedIds: params.orderedIds },
  });

  return getUpcomingFixtures(matchId, { includeCancelled: true });
}

export async function getFixtureSchedulingMode(matchId = "demo"): Promise<"auto" | "manual"> {
  const m = await getMatchState(matchId);
  return m?.fixture_scheduling_mode === "manual" ? "manual" : "auto";
}

export async function setFixtureSchedulingMode(params: {
  matchId?: string;
  mode: "auto" | "manual";
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<"auto" | "manual"> {
  const matchId = params.matchId ?? "demo";
  await query(
    `UPDATE matches SET fixture_scheduling_mode = $2, updated_at = NOW() WHERE id = $1`,
    [matchId, params.mode],
  );
  await writeAuditLog({
    admin: params.admin,
    action: "fixture.scheduling_mode",
    targetType: "match",
    targetId: matchId,
    details: { mode: params.mode },
  });
  return params.mode;
}

/**
 * Replaces the upcoming scheduled queue with a freshly shuffled, balanced set
 * of 5 fixtures drawn exclusively from enabled international teams.
 */
export async function shuffleUpcomingFixtures(params: {
  matchId?: string;
  count?: number;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<UpcomingFixture[]> {
  const matchId = params.matchId ?? "demo";
  const count = Math.max(1, Math.min(params.count ?? UPCOMING_QUEUE_SIZE, 10));

  await withTransaction(async (client) => {
    const mRes = await client.query<{ team_a: string; team_b: string }>(
      `SELECT team_a, team_b FROM matches WHERE id = $1`,
      [matchId],
    );
    const prev = mRes.rows[0]
      ? { teamA: mRes.rows[0].team_a, teamB: mRes.rows[0].team_b }
      : { teamA: "IND", teamB: "AUS" };

    const recentRes = await client.query<{ team_a: string; team_b: string }>(
      `SELECT team_a, team_b
       FROM matches
       WHERE status = 'completed'
       ORDER BY completed_at DESC NULLS LAST
       LIMIT 12`,
    );

    const generated = generateFixtureQueue({
      count,
      initialPrevious: prev,
      recentPairs: recentRes.rows.map((r) => ({ teamA: r.team_a, teamB: r.team_b })),
    });

    await client.query(
      `DELETE FROM upcoming_fixtures WHERE match_id = $1 AND COALESCE(status, 'scheduled') = 'scheduled'`,
      [matchId],
    );

    const maxPosRes = await client.query<{ max_pos: number | null }>(
      `SELECT MAX(position) AS max_pos FROM upcoming_fixtures WHERE match_id = $1`,
      [matchId],
    );
    const basePos = Number(maxPosRes.rows[0]?.max_pos ?? 0) + 1;

    for (let i = 0; i < generated.length; i++) {
      const f = generated[i];
      await client.query(
        `INSERT INTO upcoming_fixtures (match_id, position, team_a, team_b, venue, format, overs_limit, status)
         VALUES ($1, $2, $3, $4, $5, 'T20', 20, 'scheduled')`,
        [matchId, basePos + i, f.teamA, f.teamB, f.venue],
      );
    }
  });

  await writeAuditLog({
    admin: params.admin,
    action: "fixture.shuffle",
    targetType: "fixture",
    targetId: matchId,
    details: { count },
  });

  return getUpcomingFixtures(matchId, { includeCancelled: true });
}

export async function toggleTeamEnabled(params: {
  code: string;
  enabled: boolean;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<InternationalTeam> {
  let updated: InternationalTeam | null = null;
  try {
    updated = setTeamEnabledState(params.code, params.enabled);
  } catch (err) {
    throw new AdminActionError(400, err instanceof Error ? err.message : "Cannot update team");
  }
  if (!updated) throw new AdminActionError(404, `Team not found: ${params.code}`);

  return saveTeamOverride({
    team: updated,
    admin: params.admin,
    action: params.enabled ? "team.enable" : "team.disable",
  });
}

export async function loadTeamsOverridesFromDb(): Promise<void> {
  const res = await query<{
    code: string;
    name: string;
    membership: "full" | "associate";
    enabled: boolean | null;
    logo_url: string | null;
    colors: InternationalTeam["colors"];
    captain: string;
    wicketkeeper: string;
    home_venues: string[];
    players: InternationalTeam["players"];
  }>(`SELECT code, name, membership, COALESCE(enabled, TRUE) AS enabled, logo_url, colors, captain, wicketkeeper, home_venues, players FROM teams_config`);

  for (const r of res.rows) {
    upsertTeamOverride({
      id: r.code.toLowerCase(),
      code: r.code,
      name: r.name,
      membership: r.membership,
      enabled: r.enabled !== false,
      logoUrl: r.logo_url,
      colors: r.colors,
      captain: r.captain,
      wicketkeeper: r.wicketkeeper,
      homeVenues: Array.isArray(r.home_venues) ? r.home_venues : [],
      players: Array.isArray(r.players) ? r.players : [],
    });
  }
}

export async function saveTeamOverride(params: {
  team: InternationalTeam;
  admin: Pick<AuthUser, "id" | "email">;
  action: string;
}): Promise<InternationalTeam> {
  const normalized = upsertTeamOverride(params.team);
  await query(
    `INSERT INTO teams_config (code, name, membership, enabled, logo_url, colors, captain, wicketkeeper, home_venues, players, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9::jsonb,$10::jsonb,NOW())
     ON CONFLICT (code) DO UPDATE
       SET name = EXCLUDED.name,
           membership = EXCLUDED.membership,
           enabled = EXCLUDED.enabled,
           logo_url = EXCLUDED.logo_url,
           colors = EXCLUDED.colors,
           captain = EXCLUDED.captain,
           wicketkeeper = EXCLUDED.wicketkeeper,
           home_venues = EXCLUDED.home_venues,
           players = EXCLUDED.players,
           updated_at = NOW()`,
    [
      normalized.code,
      normalized.name,
      normalized.membership,
      normalized.enabled !== false,
      normalized.logoUrl ?? null,
      JSON.stringify(normalized.colors),
      normalized.captain,
      normalized.wicketkeeper,
      JSON.stringify(normalized.homeVenues),
      JSON.stringify(normalized.players),
    ],
  );

  await writeAuditLog({
    admin: params.admin,
    action: params.action,
    targetType: "team",
    targetId: normalized.code,
    details: { name: normalized.name, playerCount: normalized.players.length },
  });

  return normalized;
}

export async function deleteTeamOverride(params: {
  code: string;
  admin: Pick<AuthUser, "id" | "email">;
}): Promise<void> {
  const upper = params.code.toUpperCase();
  await query(`DELETE FROM teams_config WHERE code = $1`, [upper]);
  removeTeamOverride(upper);
  await writeAuditLog({
    admin: params.admin,
    action: "team.delete_or_reset",
    targetType: "team",
    targetId: upper,
  });
}
