import { Router } from "express";
import { z } from "zod";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { askTheMatch } from "../services/askMatch";
import { checkRateLimit } from "../services/rateLimit";
import { getInningsSummaries } from "../services/inningsSummary";
import { matchExists } from "../services/matchEngine";
import { buildMatchStats } from "../services/matchStats";
import { getOrBuildPostMatchReport } from "../services/postMatchService";

export const askRouter = Router();

const askSchema = z.object({
  question: z
    .string()
    .trim()
    .min(2, "Question must be at least 2 characters")
    .max(300, "Question must be 300 characters or fewer"),
});

// POST /api/matches/:id/ask -> { answer, grounded, refused, source }
askRouter.post("/:id/ask", requireAuth, async (req: AuthenticatedRequest, res, next) => {
  const userKey = req.user?.id ?? req.ip ?? "unknown";
  const rate = checkRateLimit(`ask:${userKey}`, 15, 60_000);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many questions. Please wait ${rate.retryAfterSeconds}s and try again.`,
    });
    return;
  }

  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid question",
    });
    return;
  }

  const matchId = String(req.params.id);
  try {
    const result = await askTheMatch(matchId, parsed.data.question);
    if (!result) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/stats (deterministic scorecard & aggregates)
askRouter.get("/:id/stats", async (req, res, next) => {
  const matchId = String(req.params.id);
  try {
    const stats = await buildMatchStats(matchId);
    if (!stats) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    res.json(stats);
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/summaries (G2 AI innings summaries with 3 highlights)
askRouter.get("/:id/summaries", async (req, res, next) => {
  const matchId = String(req.params.id);
  try {
    const exists = await matchExists(matchId);
    if (!exists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    const summaries = await getInningsSummaries(matchId);
    res.json({ summaries });
  } catch (err) {
    next(err);
  }
});

// GET /api/matches/:id/report (Post-match summary, awards, records & Player of the Match)
askRouter.get("/:id/report", async (req, res, next) => {
  const matchId = String(req.params.id);
  try {
    const result = await getOrBuildPostMatchReport(matchId);
    if (!result.exists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }
    res.json({ report: result.report, status: result.status });
  } catch (err) {
    next(err);
  }
});
