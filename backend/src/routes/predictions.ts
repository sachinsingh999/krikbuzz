import { Router } from "express";
import { z } from "zod";
import { optionalAuth, requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { matchExists } from "../services/matchEngine";
import {
  getDynamicLeaderboards,
  getDynamicPredictionsForUser,
  submitDynamicPrediction,
  type LeaderboardScope,
} from "../services/dynamicPredictions";
import {
  createPrediction,
  getLeaderboard,
  getUserPredictions,
  PredictionError,
} from "../services/predictions";

export const predictionsRouter = Router();

const createPredictionSchema = z.object({
  innings: z.number().int().min(1).max(2),
  over: z.number().int().min(1),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

// POST /api/matches/:id/predictions
predictionsRouter.post(
  "/:id/predictions",
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const parsed = createPredictionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid prediction input",
      });
      return;
    }

    const matchId = String(req.params.id);

    try {
      const prediction = await createPrediction({
        matchId,
        userId: req.user!.id,
        innings: parsed.data.innings,
        over: parsed.data.over,
        bucket: parsed.data.bucket,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      if (err instanceof PredictionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

// GET /api/matches/:id/predictions/me (authenticated fan's own predictions)
predictionsRouter.get(
  "/:id/predictions/me",
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const matchId = String(req.params.id);
    try {
      const exists = await matchExists(matchId);
      if (!exists) {
        res.status(404).json({ error: "Match not found" });
        return;
      }
      const predictions = await getUserPredictions(matchId, req.user!.id);
      res.json({ predictions });
    } catch (err) {
      next(err);
    }
  },
);

// GET /api/matches/:id/leaderboard
predictionsRouter.get("/:id/leaderboard", async (req, res, next) => {
  const matchId = String(req.params.id);
  try {
    const exists = await matchExists(matchId);
    if (!exists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    const leaderboard = await getLeaderboard(matchId);
    res.json({ leaderboard });
  } catch (err) {
    next(err);
  }
});

// ============================================================
// DYNAMIC CRICKET PREDICTION ENGINE ENDPOINTS
// ============================================================

const dynamicSubmitSchema = z.object({
  optionKey: z.string().trim().min(1).max(60),
});

// GET /api/matches/:id/predictions/dynamic
predictionsRouter.get(
  "/:id/predictions/dynamic",
  optionalAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const matchId = String(req.params.id);
    const favTeams = typeof req.query.favTeams === "string"
      ? req.query.favTeams.split(",").map((s) => s.trim()).filter(Boolean)
      : undefined;
    try {
      const payload = await getDynamicPredictionsForUser({
        matchId,
        userId: req.user?.id ?? null,
        favoriteTeams: favTeams,
      });
      res.json(payload);
    } catch (err) {
      if (err instanceof PredictionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

// POST /api/matches/:id/predictions/dynamic/:predictionId/submit
predictionsRouter.post(
  "/:id/predictions/dynamic/:predictionId/submit",
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const parsed = dynamicSubmitSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message ?? "Invalid option" });
      return;
    }
    try {
      const prediction = await submitDynamicPrediction({
        matchId: String(req.params.id),
        userId: req.user!.id,
        predictionId: String(req.params.predictionId),
        optionKey: parsed.data.optionKey,
      });
      res.status(201).json({ prediction });
    } catch (err) {
      if (err instanceof PredictionError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      next(err);
    }
  },
);

// GET /api/matches/:id/predictions/leaderboards?scope=match|daily|weekly|monthly|global
predictionsRouter.get("/:id/predictions/leaderboards", async (req, res, next) => {
  const scopeRaw = String(req.query.scope ?? "match").toLowerCase();
  const validScopes = new Set<LeaderboardScope>(["match", "daily", "weekly", "monthly", "global"]);
  const scope: LeaderboardScope = validScopes.has(scopeRaw as LeaderboardScope)
    ? (scopeRaw as LeaderboardScope)
    : "match";
  try {
    const leaderboard = await getDynamicLeaderboards({
      scope,
      matchId: String(req.params.id),
    });
    res.json({ scope, leaderboard });
  } catch (err) {
    next(err);
  }
});
