import { Router } from "express";
import { listInternationalTeams } from "../services/internationalTeams";
import { getStandings, getTeamDetails, listSeasons } from "../services/standingsService";

export const standingsRouter = Router();

// GET /api/standings?seasonId=<uuid>
standingsRouter.get("/", async (req, res, next) => {
  try {
    const seasonId = typeof req.query.seasonId === "string" ? req.query.seasonId : undefined;
    const [{ season, standings }, seasons] = await Promise.all([
      getStandings(seasonId),
      listSeasons(),
    ]);
    res.json({ season, seasons, standings });
  } catch (err) {
    next(err);
  }
});

// GET /api/standings/teams/:code
standingsRouter.get("/teams/:code", async (req, res, next) => {
  try {
    const code = String(req.params.code).toUpperCase();
    const exists = listInternationalTeams().some((t) => t.code.toUpperCase() === code);
    if (!exists) {
      res.status(404).json({ error: "Team not found" });
      return;
    }
    const seasonId = typeof req.query.seasonId === "string" ? req.query.seasonId : undefined;
    const detail = await getTeamDetails(code, seasonId);
    res.json(detail);
  } catch (err) {
    next(err);
  }
});
