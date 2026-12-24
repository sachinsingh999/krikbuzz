import { Router } from "express";
import {
  getHistoricalRecordsOverview,
  getNewsArticleById,
  listNewsArticles,
} from "../services/newsService";

export const newsRouter = Router();

// GET /api/news?category=all|batting|bowling|team|record|report&top=true&page=1&limit=20
newsRouter.get("/", async (req, res, next) => {
  try {
    const category =
      typeof req.query.category === "string" && req.query.category !== "all"
        ? req.query.category
        : undefined;
    const topOnly = req.query.top === "true";
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 20);

    const result = await listNewsArticles({
      category,
      topOnly,
      page: Number.isFinite(page) ? page : 1,
      limit: Number.isFinite(limit) ? limit : 20,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
});

// GET /api/news/records (Krikbuzz Live simulation historical records leaderboard)
newsRouter.get("/records", async (_req, res, next) => {
  try {
    const records = await getHistoricalRecordsOverview();
    res.setHeader("Cache-Control", "public, max-age=30, stale-while-revalidate=60");
    res.json({ records });
  } catch (err) {
    next(err);
  }
});

// GET /api/news/:id (full news article detail)
newsRouter.get("/:id", async (req, res, next) => {
  try {
    const article = await getNewsArticleById(String(req.params.id));
    if (!article) {
      res.status(404).json({ error: "News article not found" });
      return;
    }
    res.json({ article });
  } catch (err) {
    next(err);
  }
});
