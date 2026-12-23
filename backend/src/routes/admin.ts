import { Router } from "express";
import { z } from "zod";
import { checkDbHealth, query } from "../db/pool";
import { requireAdmin, requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import {
  abandonCurrentMatch,
  AdminActionError,
  configureMatchToss,
  createUpcomingFixture,
  deleteTeamOverride,
  getFixtureSchedulingMode,
  listAuditLogs,
  reorderUpcomingFixtures,
  saveTeamOverride,
  setFixtureSchedulingMode,
  setMatchStatus,
  shuffleUpcomingFixtures,
  startFreshMatchCycle,
  toggleTeamEnabled,
  updateSimulationSettings,
  updateUpcomingFixture,
  writeAuditLog,
} from "../services/adminControls";
import { getAiTelemetry } from "../services/ai";
import {
  getTeamByCode,
  isDefaultTeamCode,
  listInternationalTeams,
  type InternationalTeam,
} from "../services/internationalTeams";
import { getMatchState, getUpcomingFixtures, listMatches } from "../services/matchEngine";
import { getHistoricalRecordsOverview, listNewsArticles } from "../services/newsService";
import { getLeaderboard } from "../services/predictions";
import { executeSingleDeliverySafe, getSimulatorHealth } from "../services/simulator";
import {
  applyAuditedPointsCorrection,
  createNewSeasonAndArchiveCurrent,
  getStandings,
  listCorrections,
  listSeasons,
} from "../services/standingsService";
import {
  broadcastToMatch,
  getConnectedClientCount,
  isRedisPubSubActive,
} from "../ws/hub";

export const adminRouter = Router();

// Every administrative endpoint requires an authenticated user with role = 'admin'.
adminRouter.use(requireAuth, requireAdmin);

const DEMO_MATCH_ID = "demo";

const reasonSchema = z.object({
  reason: z.string().trim().max(240).optional(),
});

const speedSchema = z.object({
  mode: z.enum(["auto", "manual"]).optional(),
  intervalMs: z.number().int().min(500).max(10_000).optional(),
});

const tossSchema = z.object({
  winner: z.string().trim().min(2).max(10),
  decision: z.enum(["bat", "bowl"]),
});

const fixtureCreateSchema = z.object({
  teamA: z.string().trim().min(2).max(6),
  teamB: z.string().trim().min(2).max(6),
  venue: z.string().trim().min(2).max(140),
  format: z.enum(["T20", "ODI", "T10"]).optional(),
  oversLimit: z.number().int().min(5).max(50).optional(),
  scheduledAt: z.string().nullable().optional(),
  tossWinner: z.string().trim().max(6).nullable().optional(),
  tossDecision: z.enum(["bat", "bowl"]).nullable().optional(),
  teamACaptain: z.string().trim().max(80).nullable().optional(),
  teamBCaptain: z.string().trim().max(80).nullable().optional(),
  teamAXi: z.array(z.string().trim().min(1)).max(11).nullable().optional(),
  teamBXi: z.array(z.string().trim().min(1)).max(11).nullable().optional(),
  teamABowlers: z.array(z.string().trim().min(1)).max(11).nullable().optional(),
  teamBBowlers: z.array(z.string().trim().min(1)).max(11).nullable().optional(),
});

const fixtureUpdateSchema = fixtureCreateSchema.partial().extend({
  status: z.enum(["scheduled", "cancelled"]).optional(),
});

const playerSchema = z.object({
  id: z.string().trim().min(2).max(120).optional(),
  name: z.string().trim().min(1).max(80),
  role: z.enum(["batter", "bowler", "allrounder", "wicketkeeper"]),
  battingOrder: z.number().int().min(1).max(20),
  batRating: z.number().min(0.5).max(1.4),
  bowlRating: z.number().min(0).max(1.4),
  canBowl: z.boolean(),
  isCaptain: z.boolean().optional(),
  isWicketkeeper: z.boolean().optional(),
  imageUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => val === "" || /^https?:\/\//i.test(val) || val.startsWith("/"),
      "Photo URL must start with https://, http://, or /",
    )
    .nullable()
    .optional(),
});

const teamSchema = z.object({
  code: z.string().trim().min(2).max(6),
  name: z.string().trim().min(2).max(60),
  membership: z.enum(["full", "associate"]),
  logoUrl: z.string().trim().max(300).nullable().optional(),
  colors: z.object({
    primary: z.string().trim().min(3).max(20),
    secondary: z.string().trim().min(3).max(20),
    jersey: z.string().trim().min(3).max(20),
    collar: z.string().trim().min(3).max(20),
  }),
  captain: z.string().trim().min(1).max(80),
  wicketkeeper: z.string().trim().min(1).max(80),
  homeVenues: z.array(z.string().trim().min(1).max(140)).min(1),
  players: z.array(playerSchema).min(11).max(25),
});

const newsCreateSchema = z.object({
  headline: z.string().trim().min(4).max(180),
  summary: z.string().trim().min(4).max(400),
  body: z.string().trim().min(10).max(6000),
  category: z.enum(["batting", "bowling", "team", "record", "report"]),
  priority: z.number().int().min(1).max(4).default(2),
  playerName: z.string().trim().max(80).nullable().optional(),
  teamCode: z.string().trim().max(10).nullable().optional(),
  opponentCode: z.string().trim().max(10).nullable().optional(),
});

function handleAdminErr(err: unknown, res: Parameters<Parameters<typeof adminRouter.get>[1]>[1], next: Parameters<Parameters<typeof adminRouter.get>[1]>[2]) {
  if (err instanceof AdminActionError) {
    res.status(err.statusCode).json({ error: err.message });
    return;
  }
  next(err);
}

// 1. Overview KPIs
adminRouter.get("/overview", async (_req, res, next) => {
  try {
    const [
      matches,
      fixtures,
      usersCountRes,
      bannedCountRes,
      newsCountRes,
      reportedChatRes,
      predsCountRes,
      auditLogs,
      dbHealth,
      records,
    ] = await Promise.all([
      listMatches(),
      getUpcomingFixtures(DEMO_MATCH_ID, { includeCancelled: true }),
      query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM users`),
      query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM users WHERE COALESCE(is_banned, FALSE) = TRUE`),
      query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM news_articles`),
      query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM chat_messages WHERE COALESCE(is_reported, FALSE) = TRUE AND COALESCE(is_hidden, FALSE) = FALSE`),
      query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM predictions`),
      listAuditLogs(12),
      checkDbHealth(),
      getHistoricalRecordsOverview().catch(() => null),
    ]);

    const demoMatch = matches.find((m) => m.id === DEMO_MATCH_ID) ?? null;
    const completedMatches = matches.filter((m) => m.status === "completed");

    res.json({
      match: demoMatch,
      simulator: getSimulatorHealth(),
      wsClients: {
        total: getConnectedClientCount(),
        demo: getConnectedClientCount(DEMO_MATCH_ID),
      },
      counts: {
        users: Number(usersCountRes.rows[0]?.count ?? 0),
        bannedUsers: Number(bannedCountRes.rows[0]?.count ?? 0),
        completedMatches: completedMatches.length,
        upcomingFixtures: fixtures.filter((f) => f.status !== "cancelled").length,
        cancelledFixtures: fixtures.filter((f) => f.status === "cancelled").length,
        teams: listInternationalTeams().length,
        newsArticles: Number(newsCountRes.rows[0]?.count ?? 0),
        reportedMessages: Number(reportedChatRes.rows[0]?.count ?? 0),
        totalPredictions: Number(predsCountRes.rows[0]?.count ?? 0),
      },
      db: dbHealth,
      redisActive: isRedisPubSubActive(),
      ai: getAiTelemetry(),
      records,
      recentAuditLogs: auditLogs,
    });
  } catch (err) {
    next(err);
  }
});

// 2. Live Match Controls
adminRouter.post("/match/start", async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await setMatchStatus({
      matchId: DEMO_MATCH_ID,
      targetStatus: "live",
      reason: null,
      admin: req.user!,
      action: "match.start",
    });
    res.json({ statusEvent: event });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/pause", async (req: AuthenticatedRequest, res, next) => {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  try {
    const event = await setMatchStatus({
      matchId: DEMO_MATCH_ID,
      targetStatus: "paused",
      reason: parsed.success ? parsed.data.reason ?? "Match temporarily paused" : "Match temporarily paused",
      admin: req.user!,
      action: "match.pause",
    });
    res.json({ statusEvent: event });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/resume", async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await setMatchStatus({
      matchId: DEMO_MATCH_ID,
      targetStatus: "live",
      reason: null,
      admin: req.user!,
      action: "match.resume",
    });
    res.json({ statusEvent: event });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/innings-break", async (req: AuthenticatedRequest, res, next) => {
  try {
    const event = await setMatchStatus({
      matchId: DEMO_MATCH_ID,
      targetStatus: "innings_break",
      reason: "Innings break",
      admin: req.user!,
      action: "match.innings_break",
    });
    res.json({ statusEvent: event });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/next-ball", async (req: AuthenticatedRequest, res, next) => {
  try {
    const result = await executeSingleDeliverySafe(DEMO_MATCH_ID, undefined, {
      loopOnComplete: true,
    });
    await writeAuditLog({
      admin: req.user!,
      action: "match.next_ball",
      targetType: "match",
      targetId: DEMO_MATCH_ID,
      details: { seq: result.ball.seq, over: `${result.ball.over}.${result.ball.ballInOver}`, runs: result.ball.totalRuns },
    });
    res.status(201).json({ ball: result.ball });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Failed to generate delivery";
    if (msg.includes("already in progress")) {
      res.status(409).json({ error: msg });
      return;
    }
    next(err);
  }
});

adminRouter.post("/match/speed", async (req: AuthenticatedRequest, res, next) => {
  const parsed = speedSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid speed settings" });
    return;
  }
  try {
    const event = await updateSimulationSettings({
      matchId: DEMO_MATCH_ID,
      mode: parsed.data.mode,
      intervalMs: parsed.data.intervalMs,
      admin: req.user!,
    });
    res.json({ statusEvent: event });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/end", async (req: AuthenticatedRequest, res, next) => {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  const reason = (parsed.success && parsed.data.reason) || "Abandoned by match officials";
  try {
    const result = await abandonCurrentMatch({
      matchId: DEMO_MATCH_ID,
      reason,
      admin: req.user!,
    });
    res.json(result);
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/restart", async (req: AuthenticatedRequest, res, next) => {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  try {
    const result = await startFreshMatchCycle({
      matchId: DEMO_MATCH_ID,
      mode: "restart",
      reason: parsed.success ? parsed.data.reason : undefined,
      admin: req.user!,
    });
    res.json(result);
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/next-match", async (req: AuthenticatedRequest, res, next) => {
  const parsed = reasonSchema.safeParse(req.body ?? {});
  try {
    const result = await startFreshMatchCycle({
      matchId: DEMO_MATCH_ID,
      mode: "next",
      reason: parsed.success ? parsed.data.reason : undefined,
      admin: req.user!,
    });
    res.json(result);
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/match/toss", async (req: AuthenticatedRequest, res, next) => {
  const parsed = tossSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid toss settings" });
    return;
  }
  try {
    const toss = await configureMatchToss({
      matchId: DEMO_MATCH_ID,
      winner: parsed.data.winner,
      decision: parsed.data.decision,
      admin: req.user!,
    });
    res.json({ toss });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

// 3. Fixtures Management
adminRouter.get("/fixtures", async (_req, res, next) => {
  try {
    const [fixtures, schedulingMode] = await Promise.all([
      getUpcomingFixtures(DEMO_MATCH_ID, { includeCancelled: true }),
      getFixtureSchedulingMode(DEMO_MATCH_ID),
    ]);
    res.json({ fixtures, schedulingMode });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/fixtures/shuffle", async (req: AuthenticatedRequest, res, next) => {
  try {
    const fixtures = await shuffleUpcomingFixtures({
      matchId: DEMO_MATCH_ID,
      admin: req.user!,
    });
    res.json({ fixtures });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/fixtures/scheduling-mode", async (req: AuthenticatedRequest, res, next) => {
  const parsed = z.object({ mode: z.enum(["auto", "manual"]) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "mode must be 'auto' or 'manual'" });
    return;
  }
  try {
    const schedulingMode = await setFixtureSchedulingMode({
      matchId: DEMO_MATCH_ID,
      mode: parsed.data.mode,
      admin: req.user!,
    });
    res.json({ schedulingMode });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/fixtures", async (req: AuthenticatedRequest, res, next) => {
  const parsed = fixtureCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid fixture data" });
    return;
  }
  try {
    const fixtures = await createUpcomingFixture({
      ...parsed.data,
      admin: req.user!,
    });
    res.status(201).json({ fixtures });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.post("/fixtures/reorder", async (req: AuthenticatedRequest, res, next) => {
  const parsed = z.object({ orderedIds: z.array(z.string().uuid()).min(1) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "orderedIds array is required" });
    return;
  }
  try {
    const fixtures = await reorderUpcomingFixtures({
      orderedIds: parsed.data.orderedIds,
      admin: req.user!,
    });
    res.json({ fixtures });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.patch("/fixtures/:id", async (req: AuthenticatedRequest, res, next) => {
  const parsed = fixtureUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid fixture update" });
    return;
  }
  try {
    const fixtures = await updateUpcomingFixture({
      id: String(req.params.id),
      ...parsed.data,
      admin: req.user!,
    });
    res.json({ fixtures });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.delete("/fixtures/:id", async (req: AuthenticatedRequest, res, next) => {
  try {
    const fixtures = await updateUpcomingFixture({
      id: String(req.params.id),
      status: "cancelled",
      admin: req.user!,
    });
    res.json({ fixtures });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

// 4. Teams & Players Management
adminRouter.get("/teams", (_req, res) => {
  res.json({ teams: listInternationalTeams() });
});

adminRouter.post("/teams", async (req: AuthenticatedRequest, res, next) => {
  const parsed = teamSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid team payload" });
    return;
  }
  try {
    const code = parsed.data.code.toUpperCase();
    const team: InternationalTeam = {
      id: code.toLowerCase(),
      ...parsed.data,
      code,
    };
    const saved = await saveTeamOverride({ team, admin: req.user!, action: "team.upsert" });
    res.status(201).json({ team: saved });
  } catch (err) {
    next(err);
  }
});

adminRouter.put("/teams/:code", async (req: AuthenticatedRequest, res, next) => {
  const code = String(req.params.code).toUpperCase();
  const parsed = teamSchema.safeParse({ ...req.body, code });
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid team update" });
    return;
  }
  try {
    const team: InternationalTeam = {
      id: code.toLowerCase(),
      ...parsed.data,
      code,
    };
    const saved = await saveTeamOverride({ team, admin: req.user!, action: "team.update" });
    res.json({ team: saved });
  } catch (err) {
    next(err);
  }
});

adminRouter.put("/teams/:code/players", async (req: AuthenticatedRequest, res, next) => {
  const code = String(req.params.code).toUpperCase();
  const parsed = z
    .object({
      players: z.array(playerSchema).min(11).max(25),
      captain: z.string().trim().min(1).max(80).optional(),
      wicketkeeper: z.string().trim().min(1).max(80).optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid players payload" });
    return;
  }
  try {
    const existing = getTeamByCode(code);
    const updated: InternationalTeam = {
      ...existing,
      captain: parsed.data.captain ?? existing.captain,
      wicketkeeper: parsed.data.wicketkeeper ?? existing.wicketkeeper,
      players: parsed.data.players,
    };
    const saved = await saveTeamOverride({
      team: updated,
      admin: req.user!,
      action: "team.players_update",
    });
    res.json({ team: saved });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/teams/:code/enabled", async (req: AuthenticatedRequest, res, next) => {
  const code = String(req.params.code).toUpperCase();
  const parsed = z.object({ enabled: z.boolean() }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "enabled boolean is required" });
    return;
  }
  try {
    const team = await toggleTeamEnabled({ code, enabled: parsed.data.enabled, admin: req.user! });
    res.json({ team, teams: listInternationalTeams() });
  } catch (err) {
    handleAdminErr(err, res, next);
  }
});

adminRouter.delete("/teams/:code", async (req: AuthenticatedRequest, res, next) => {
  const code = String(req.params.code).toUpperCase();
  try {
    await deleteTeamOverride({ code, admin: req.user! });
    res.json({
      reset: isDefaultTeamCode(code),
      teams: listInternationalTeams(),
    });
  } catch (err) {
    next(err);
  }
});

// 5. Users Management
adminRouter.get("/users", async (_req, res, next) => {
  try {
    const result = await query<{
      id: string;
      email: string;
      name: string;
      role: "fan" | "admin";
      is_banned: boolean;
      created_at: Date;
      predictions_count: string;
      total_points: string;
    }>(
      `SELECT u.id, u.email, u.name, u.role, COALESCE(u.is_banned, FALSE) AS is_banned, u.created_at,
              COUNT(p.id)::text AS predictions_count,
              COALESCE(SUM(p.points_awarded), 0)::text AS total_points
       FROM users u
       LEFT JOIN predictions p ON p.user_id = u.id
       GROUP BY u.id
       ORDER BY u.created_at DESC`,
    );
    res.json({
      users: result.rows.map((r) => ({
        id: r.id,
        email: r.email,
        name: r.name,
        role: r.role,
        isBanned: Boolean(r.is_banned),
        predictionsCount: Number(r.predictions_count),
        totalPoints: Number(r.total_points),
        createdAt: new Date(r.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/users/:id", async (req: AuthenticatedRequest, res, next) => {
  const targetId = String(req.params.id);
  const parsed = z
    .object({
      role: z.enum(["fan", "admin"]).optional(),
      isBanned: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid user update payload" });
    return;
  }
  if (targetId === req.user!.id && (parsed.data.role === "fan" || parsed.data.isBanned === true)) {
    res.status(400).json({ error: "You cannot demote or ban your own admin account" });
    return;
  }
  try {
    const upd = await query<{
      id: string;
      email: string;
      name: string;
      role: "fan" | "admin";
      is_banned: boolean;
    }>(
      `UPDATE users
       SET role = COALESCE($2, role),
           is_banned = COALESCE($3, is_banned)
       WHERE id = $1
       RETURNING id, email, name, role, COALESCE(is_banned, FALSE) AS is_banned`,
      [targetId, parsed.data.role ?? null, parsed.data.isBanned ?? null],
    );
    if (!upd.rows[0]) {
      res.status(404).json({ error: "User not found" });
      return;
    }
    await writeAuditLog({
      admin: req.user!,
      action: "user.update",
      targetType: "user",
      targetId,
      details: parsed.data,
    });
    res.json({
      user: {
        id: upd.rows[0].id,
        email: upd.rows[0].email,
        name: upd.rows[0].name,
        role: upd.rows[0].role,
        isBanned: Boolean(upd.rows[0].is_banned),
      },
    });
  } catch (err) {
    next(err);
  }
});

// 6. Chat Moderation
adminRouter.get("/chat", async (req, res, next) => {
  const filter = typeof req.query.filter === "string" ? req.query.filter : "all";
  const whereClause =
    filter === "reported"
      ? "WHERE COALESCE(is_reported, FALSE) = TRUE"
      : filter === "hidden"
        ? "WHERE COALESCE(is_hidden, FALSE) = TRUE"
        : "";
  try {
    const result = await query<{
      id: string;
      match_id: string;
      loop_count: number;
      user_id: string;
      user_name: string;
      text: string;
      is_hidden: boolean;
      is_reported: boolean;
      report_reason: string | null;
      created_at: Date;
    }>(
      `SELECT id, match_id, loop_count, user_id, user_name, text,
              COALESCE(is_hidden, FALSE) AS is_hidden,
              COALESCE(is_reported, FALSE) AS is_reported,
              report_reason, created_at
       FROM chat_messages
       ${whereClause}
       ORDER BY COALESCE(is_reported, FALSE) DESC, created_at DESC
       LIMIT 100`,
    );
    res.json({
      messages: result.rows.map((r) => ({
        id: r.id,
        matchId: r.match_id,
        loopCount: Number(r.loop_count),
        userId: r.user_id,
        userName: r.user_name,
        text: r.text,
        isHidden: Boolean(r.is_hidden),
        isReported: Boolean(r.is_reported),
        reportReason: r.report_reason,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/chat/:id", async (req: AuthenticatedRequest, res, next) => {
  const messageId = String(req.params.id);
  const parsed = z
    .object({
      isHidden: z.boolean().optional(),
      dismissReport: z.boolean().optional(),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Invalid moderation action" });
    return;
  }
  try {
    const upd = await query<{ id: string; match_id: string; is_hidden: boolean }>(
      `UPDATE chat_messages
       SET is_hidden = COALESCE($2, is_hidden),
           is_reported = CASE WHEN $3::boolean THEN FALSE ELSE is_reported END,
           report_reason = CASE WHEN $3::boolean THEN NULL ELSE report_reason END,
           moderated_by = $4,
           moderated_at = NOW()
       WHERE id = $1
       RETURNING id, match_id, is_hidden`,
      [messageId, parsed.data.isHidden ?? null, parsed.data.dismissReport ?? false, req.user!.id],
    );
    if (!upd.rows[0]) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    broadcastToMatch(upd.rows[0].match_id, {
      type: "chat_moderated",
      matchId: upd.rows[0].match_id,
      messageId,
      hidden: Boolean(upd.rows[0].is_hidden),
    });
    await writeAuditLog({
      admin: req.user!,
      action: parsed.data.isHidden ? "chat.hide" : parsed.data.dismissReport ? "chat.dismiss_report" : "chat.restore",
      targetType: "chat_message",
      targetId: messageId,
      details: parsed.data,
    });
    res.json({ ok: true, id: messageId, isHidden: Boolean(upd.rows[0].is_hidden) });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete("/chat/:id", async (req: AuthenticatedRequest, res, next) => {
  const messageId = String(req.params.id);
  try {
    const del = await query<{ match_id: string }>(
      `DELETE FROM chat_messages WHERE id = $1 RETURNING match_id`,
      [messageId],
    );
    if (!del.rows[0]) {
      res.status(404).json({ error: "Message not found" });
      return;
    }
    broadcastToMatch(del.rows[0].match_id, {
      type: "chat_moderated",
      matchId: del.rows[0].match_id,
      messageId,
      hidden: true,
      deleted: true,
    });
    await writeAuditLog({
      admin: req.user!,
      action: "chat.delete",
      targetType: "chat_message",
      targetId: messageId,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 7. News Article Management
adminRouter.get("/news", async (req, res, next) => {
  try {
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 50);
    const result = await listNewsArticles({
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 50,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/news", async (req: AuthenticatedRequest, res, next) => {
  const parsed = newsCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid news payload" });
    return;
  }
  try {
    const eventKey = `admin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const ins = await query<{
      id: string;
      event_key: string;
      headline: string;
      summary: string;
      body: string;
      category: string;
      milestone_type: string;
      priority: number;
      match_id: string;
      archive_match_id: string | null;
      match_cycle_id: string | null;
      loop_count: number;
      trigger_seq: number | null;
      player_name: string | null;
      team_code: string | null;
      opponent_code: string | null;
      stats: Record<string, string | number | boolean | null>;
      source: "ai" | "template";
      published_at: Date;
    }>(
      `INSERT INTO news_articles (
         event_key, headline, summary, body, category, milestone_type, priority,
         match_id, loop_count, player_name, team_code, opponent_code, source
       )
       VALUES ($1,$2,$3,$4,$5,'editorial',$6,'demo',
               COALESCE((SELECT loop_count FROM matches WHERE id = 'demo'), 1),
               $7,$8,$9,'template')
       RETURNING *`,
      [
        eventKey,
        parsed.data.headline,
        parsed.data.summary,
        parsed.data.body,
        parsed.data.category,
        parsed.data.priority,
        parsed.data.playerName ?? null,
        parsed.data.teamCode?.toUpperCase() ?? null,
        parsed.data.opponentCode?.toUpperCase() ?? null,
      ],
    );
    const r = ins.rows[0];
    const article = {
      id: r.id,
      eventKey: r.event_key,
      headline: r.headline,
      summary: r.summary,
      body: r.body,
      category: r.category as "batting" | "bowling" | "team" | "record" | "report",
      milestoneType: r.milestone_type,
      priority: Number(r.priority),
      matchId: r.match_id,
      archiveMatchId: r.archive_match_id,
      matchCycleId: r.match_cycle_id,
      loopCount: Number(r.loop_count),
      triggerSeq: r.trigger_seq,
      playerName: r.player_name,
      teamCode: r.team_code,
      opponentCode: r.opponent_code,
      stats: r.stats ?? {},
      source: r.source,
      publishedAt: new Date(r.published_at).toISOString(),
    };
    broadcastToMatch(DEMO_MATCH_ID, { type: "news_created", matchId: DEMO_MATCH_ID, article });
    await writeAuditLog({
      admin: req.user!,
      action: "news.create",
      targetType: "news_article",
      targetId: article.id,
      details: { headline: article.headline, category: article.category },
    });
    res.status(201).json({ article });
  } catch (err) {
    next(err);
  }
});

adminRouter.patch("/news/:id", async (req: AuthenticatedRequest, res, next) => {
  const id = String(req.params.id);
  const parsed = newsCreateSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid news update" });
    return;
  }
  try {
    const upd = await query(
      `UPDATE news_articles
       SET headline = COALESCE($2, headline),
           summary = COALESCE($3, summary),
           body = COALESCE($4, body),
           category = COALESCE($5, category),
           priority = COALESCE($6, priority)
       WHERE id = $1
       RETURNING id, headline`,
      [
        id,
        parsed.data.headline ?? null,
        parsed.data.summary ?? null,
        parsed.data.body ?? null,
        parsed.data.category ?? null,
        parsed.data.priority ?? null,
      ],
    );
    if (!upd.rows[0]) {
      res.status(404).json({ error: "News article not found" });
      return;
    }
    await writeAuditLog({
      admin: req.user!,
      action: "news.update",
      targetType: "news_article",
      targetId: id,
      details: { headline: upd.rows[0].headline },
    });
    res.json({ ok: true, id });
  } catch (err) {
    next(err);
  }
});

adminRouter.delete("/news/:id", async (req: AuthenticatedRequest, res, next) => {
  const id = String(req.params.id);
  try {
    const del = await query(`DELETE FROM news_articles WHERE id = $1 RETURNING id`, [id]);
    if (!del.rows[0]) {
      res.status(404).json({ error: "News article not found" });
      return;
    }
    await writeAuditLog({
      admin: req.user!,
      action: "news.delete",
      targetType: "news_article",
      targetId: id,
    });
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// 8. Predictions & Leaderboard Monitoring
adminRouter.get("/predictions", async (_req, res, next) => {
  try {
    const [leaderboard, recentRes] = await Promise.all([
      getLeaderboard(DEMO_MATCH_ID),
      query<{
        id: string;
        user_name: string;
        loop_count: number;
        innings: number;
        over_number: number;
        bucket: string;
        points_awarded: number | null;
        created_at: Date;
      }>(
        `SELECT p.id, u.name AS user_name, p.loop_count, p.innings, p.over_number,
                p.bucket, p.points_awarded, p.created_at
         FROM predictions p
         JOIN users u ON u.id = p.user_id
         WHERE p.match_id = $1
         ORDER BY p.created_at DESC
         LIMIT 50`,
        [DEMO_MATCH_ID],
      ),
    ]);
    res.json({
      leaderboard,
      recent: recentRes.rows.map((r) => ({
        id: r.id,
        userName: r.user_name,
        loopCount: Number(r.loop_count),
        innings: Number(r.innings),
        over: Number(r.over_number),
        bucket: r.bucket,
        pointsAwarded: r.points_awarded !== null ? Number(r.points_awarded) : null,
        createdAt: new Date(r.created_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});

// 9. System Health & Audit Logs
adminRouter.get("/health", async (_req, res, next) => {
  try {
    const [dbHealth, match] = await Promise.all([checkDbHealth(), getMatchState(DEMO_MATCH_ID)]);
    const mem = process.memoryUsage();
    res.json({
      uptimeSeconds: Math.round(process.uptime()),
      memoryMb: {
        rss: Math.round(mem.rss / 1024 / 1024),
        heapUsed: Math.round(mem.heapUsed / 1024 / 1024),
      },
      nodeVersion: process.version,
      db: dbHealth,
      redisActive: isRedisPubSubActive(),
      wsClients: {
        total: getConnectedClientCount(),
        demo: getConnectedClientCount(DEMO_MATCH_ID),
      },
      simulator: getSimulatorHealth(),
      match: match
        ? {
            id: match.id,
            status: match.status,
            simulationMode: match.simulation_mode ?? "auto",
            simulationIntervalMs: Number(match.simulation_interval_ms ?? 2500),
            loopCount: Number(match.loop_count),
            lastSeq: Number(match.last_seq),
          }
        : null,
      ai: getAiTelemetry(),
    });
  } catch (err) {
    next(err);
  }
});

adminRouter.get("/audit-logs", async (req, res, next) => {
  try {
    const limit = Number(req.query.limit ?? 50);
    const logs = await listAuditLogs(Number.isFinite(limit) ? limit : 50);
    res.json({ logs });
  } catch (err) {
    next(err);
  }
});

// 10. Standings, Seasons & Audited Points Corrections
adminRouter.get("/standings", async (req, res, next) => {
  try {
    const seasonId = typeof req.query.seasonId === "string" ? req.query.seasonId : undefined;
    const [{ season, standings }, seasons, corrections] = await Promise.all([
      getStandings(seasonId),
      listSeasons(),
      listCorrections(seasonId),
    ]);
    res.json({ season, seasons, standings, corrections });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/standings/seasons", async (req: AuthenticatedRequest, res, next) => {
  const parsed = z.object({ name: z.string().trim().min(2).max(80) }).safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Season name is required" });
    return;
  }
  try {
    const season = await createNewSeasonAndArchiveCurrent({
      name: parsed.data.name,
      admin: req.user!,
    });
    const { standings } = await getStandings(season.id);
    broadcastToMatch(DEMO_MATCH_ID, {
      type: "standings_updated",
      matchId: DEMO_MATCH_ID,
      seasonId: season.id,
      standings,
      timestamp: new Date().toISOString(),
    });
    res.status(201).json({ season, standings });
  } catch (err) {
    next(err);
  }
});

adminRouter.post("/standings/correction", async (req: AuthenticatedRequest, res, next) => {
  const parsed = z
    .object({
      teamCode: z.string().trim().min(2).max(6),
      pointsDelta: z.number().int().min(-20).max(20),
      reason: z.string().trim().min(4, "Reason (min 4 chars) is required for audit trail").max(240),
    })
    .safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid correction payload" });
    return;
  }
  try {
    const result = await applyAuditedPointsCorrection({
      teamCode: parsed.data.teamCode,
      pointsDelta: parsed.data.pointsDelta,
      reason: parsed.data.reason,
      admin: req.user!,
    });
    broadcastToMatch(DEMO_MATCH_ID, {
      type: "standings_updated",
      matchId: DEMO_MATCH_ID,
      seasonId: result.season.id,
      standings: result.standings,
      timestamp: new Date().toISOString(),
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});
