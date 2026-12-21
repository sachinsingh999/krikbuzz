import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { matchExists } from "../services/matchEngine";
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
