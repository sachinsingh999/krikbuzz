import { Router } from "express";
import { z } from "zod";
import { requireAdmin, requireAuth } from "../middleware/auth";
import {
  getBallsSince,
  getCurrentLoopBalls,
  getUpcomingFixtures,
  incrementMatchViewCount,
  listMatches,
  matchExists,
  MatchNotFoundError,
} from "../services/matchEngine";
import { listInternationalTeams } from "../services/internationalTeams";
import { checkRateLimit } from "../services/rateLimit";
import { executeSingleDeliverySafe } from "../services/simulator";
import { broadcastToMatch } from "../ws/hub";

export const matchesRouter = Router();

const simulateSchema = z
  .object({
    count: z.number().int().min(1).max(24).optional(),
    runsOffBat: z.number().int().min(0).max(6).optional(),
    extraType: z.enum(["none", "wide", "noball", "bye", "legbye"]).optional(),
    extras: z.number().int().min(0).max(5).optional(),
    isWicket: z.boolean().optional(),
    wicketType: z.string().trim().min(1).max(40).optional(),
    batter: z.string().trim().min(1).max(80).optional(),
    bowler: z.string().trim().min(1).max(80).optional(),
  })
  .optional();

// GET /api/matches
matchesRouter.get("/", async (_req, res, next) => {
  try {
    const matches = await listMatches();
    res.json({ matches });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/teams/all (20 international demo teams & squads)
matchesRouter.get("/teams/all", (_req, res) => {
  res.json({ teams: listInternationalTeams() });
});

// GET /api/matches/:id/upcoming (rotation queue of upcoming international fixtures)
matchesRouter.get("/:id/upcoming", async (req, res, next) => {
  const matchId = String(req.params.id);
  try {
    const fixtures = await getUpcomingFixtures(matchId);
    res.json({ fixtures });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/balls?since=<seq> -> { balls: [...] }
matchesRouter.get("/:id/balls", async (req, res, next) => {
  const matchId = req.params.id;
  const rawSince = req.query.since;
  let since = 0;

  if (rawSince !== undefined) {
    const parsed = Number(rawSince);
    if (!Number.isInteger(parsed) || parsed < 0) {
      res.status(400).json({ error: "Query param 'since' must be a non-negative integer" });
      return;
    }
    since = parsed;
  }

  try {
    const exists = await matchExists(matchId);
    if (!exists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    const balls =
      req.query.currentLoop === "true"
        ? await getCurrentLoopBalls(matchId)
        : await getBallsSince(matchId, since);
    res.json({ balls });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/view (public, increments persisted view count for this match)
matchesRouter.post("/:id/view", async (req, res, next) => {
  const matchId = String(req.params.id);
  const clientIp = req.ip || "unknown";
  const rate = checkRateLimit(`view:${clientIp}:${matchId}`, 20, 60_000);
  if (!rate.allowed) {
    res.status(429).json({ error: "Too many view updates" });
    return;
  }
  try {
    const viewCount = await incrementMatchViewCount(matchId);
    if (viewCount === null) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    broadcastToMatch(matchId, {
      type: "match_views",
      matchId,
      viewCount,
    });
    res.json({ matchId, viewCount });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/simulate (admin only)
matchesRouter.post("/:id/simulate", requireAuth, requireAdmin, async (req, res, next) => {
  const parsed = simulateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid simulation payload",
    });
    return;
  }

  const matchId = String(req.params.id);
  const { count = 1, ...override } = parsed.data ?? {};
  const hasOverride = Object.keys(override).length > 0;

  try {
    const simulatedBalls = [];
    for (let i = 0; i < count; i += 1) {
      const result = await executeSingleDeliverySafe(
        matchId,
        hasOverride ? override : undefined,
        { loopOnComplete: matchId === "demo" },
      );
      simulatedBalls.push(result.ball);
    }
    res.status(201).json({
      ball: simulatedBalls[simulatedBalls.length - 1],
      balls: simulatedBalls,
    });
  } catch (err) {
    if (err instanceof MatchNotFoundError) {
      res.status(404).json({ error: err.message });
      return;
    }
    next(err);
  }
});
