import { Router } from "express";
import { query } from "../db/pool";
import {
  buildPlayerId,
  listInternationalTeams,
  type InternationalTeam,
  type TeamPlayer,
} from "../services/internationalTeams";

export const playersRouter = Router();

function findPlayerById(playerId: string): { team: InternationalTeam; player: TeamPlayer } | null {
  const target = playerId.trim().toLowerCase();
  for (const team of listInternationalTeams()) {
    for (const player of team.players) {
      const pid = (player.id ?? buildPlayerId(team.code, player.name)).toLowerCase();
      if (pid === target) {
        return { team, player: { ...player, id: pid } };
      }
    }
  }
  return null;
}

function formatOversFromBalls(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const rem = legalBalls % 6;
  return `${overs}.${rem}`;
}

// GET /api/players?team=IND&q=kohli
playersRouter.get("/", (req, res) => {
  const teamFilter =
    typeof req.query.team === "string" ? req.query.team.trim().toUpperCase() : "";
  const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";

  const players = [];
  for (const team of listInternationalTeams()) {
    if (teamFilter && team.code.toUpperCase() !== teamFilter) continue;
    for (const pl of team.players) {
      if (q && !pl.name.toLowerCase().includes(q) && !team.code.toLowerCase().includes(q)) {
        continue;
      }
      players.push({
        id: pl.id ?? buildPlayerId(team.code, pl.name),
        name: pl.name,
        teamCode: team.code,
        teamName: team.name,
        role: pl.role,
        battingOrder: pl.battingOrder,
        isCaptain: Boolean(pl.isCaptain),
        isWicketkeeper: Boolean(pl.isWicketkeeper),
        imageUrl: pl.imageUrl ?? null,
      });
    }
  }
  res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  res.json({ players });
});

// GET /api/players/:playerId
playersRouter.get("/:playerId", async (req, res, next) => {
  const playerId = String(req.params.playerId).trim().toLowerCase();
  const hit = findPlayerById(playerId);
  if (!hit) {
    res.status(404).json({ error: "Player not found" });
    return;
  }

  const { team, player } = hit;
  const playerName = player.name;

  try {
    const [batRes, bowlRes, potmRes, newsRes] = await Promise.all([
      query<{
        match_id: string;
        loop_count: number;
        innings: number;
        runs: string;
        balls_faced: string;
        fours: string;
        sixes: string;
        dismissed: boolean;
        last_seq: string;
        team_a: string;
        team_b: string;
        status: string;
        result: string | null;
        completed_at: Date | null;
      }>(
        `SELECT b.match_id,
                b.loop_count,
                b.innings,
                COALESCE(SUM(b.runs_off_bat), 0) AS runs,
                COUNT(*) FILTER (WHERE b.extra_type <> 'wide') AS balls_faced,
                COUNT(*) FILTER (WHERE b.runs_off_bat = 4) AS fours,
                COUNT(*) FILTER (WHERE b.runs_off_bat = 6) AS sixes,
                BOOL_OR(b.is_wicket) AS dismissed,
                MAX(b.seq) AS last_seq,
                COALESCE(am.team_a, lm.team_a) AS team_a,
                COALESCE(am.team_b, lm.team_b) AS team_b,
                COALESCE(am.status, lm.status) AS status,
                COALESCE(am.result, lm.result) AS result,
                COALESCE(am.completed_at, lm.completed_at) AS completed_at
         FROM balls b
         LEFT JOIN matches am
           ON am.source_match_id = b.match_id AND am.loop_count = b.loop_count AND am.status = 'completed'
         LEFT JOIN matches lm
           ON lm.id = b.match_id
         WHERE b.batter = $1
         GROUP BY b.match_id, b.loop_count, b.innings, am.team_a, lm.team_a, am.team_b, lm.team_b, am.status, lm.status, am.result, lm.result, am.completed_at, lm.completed_at
         ORDER BY MAX(b.seq) DESC`,
        [playerName],
      ),
      query<{
        match_id: string;
        loop_count: number;
        innings: number;
        legal_balls: string;
        runs_conceded: string;
        wickets: string;
        dots: string;
        last_seq: string;
        team_a: string;
        team_b: string;
        status: string;
        result: string | null;
        completed_at: Date | null;
      }>(
        `SELECT b.match_id,
                b.loop_count,
                b.innings,
                COUNT(*) FILTER (WHERE b.legal) AS legal_balls,
                COALESCE(SUM(CASE WHEN b.extra_type IN ('bye', 'legbye') THEN 0 ELSE b.total_runs END), 0) AS runs_conceded,
                COUNT(*) FILTER (WHERE b.is_wicket AND COALESCE(b.wicket_type, '') <> 'runout') AS wickets,
                COUNT(*) FILTER (WHERE b.legal AND b.total_runs = 0) AS dots,
                MAX(b.seq) AS last_seq,
                COALESCE(am.team_a, lm.team_a) AS team_a,
                COALESCE(am.team_b, lm.team_b) AS team_b,
                COALESCE(am.status, lm.status) AS status,
                COALESCE(am.result, lm.result) AS result,
                COALESCE(am.completed_at, lm.completed_at) AS completed_at
         FROM balls b
         LEFT JOIN matches am
           ON am.source_match_id = b.match_id AND am.loop_count = b.loop_count AND am.status = 'completed'
         LEFT JOIN matches lm
           ON lm.id = b.match_id
         WHERE b.bowler = $1
         GROUP BY b.match_id, b.loop_count, b.innings, am.team_a, lm.team_a, am.team_b, lm.team_b, am.status, lm.status, am.result, lm.result, am.completed_at, lm.completed_at
         ORDER BY MAX(b.seq) DESC`,
        [playerName],
      ),
      query<{ count: string }>(
        `SELECT COUNT(*) AS count
         FROM match_reports
         WHERE report->'playerOfTheMatch'->>'name' = $1`,
        [playerName],
      ),
      query<{
        id: string;
        headline: string;
        summary: string;
        category: string;
        published_at: Date;
      }>(
        `SELECT id, headline, summary, category, published_at
         FROM news_articles
         WHERE player_name = $1
         ORDER BY published_at DESC
         LIMIT 6`,
        [playerName],
      ),
    ]);

    // Aggregate batting career totals
    let batRuns = 0;
    let batBalls = 0;
    let batFours = 0;
    let batSixes = 0;
    let batOuts = 0;
    let batNotOuts = 0;
    let batFifties = 0;
    let batHundreds = 0;
    let highRuns = -1;
    let highNotOut = false;

    for (const r of batRes.rows) {
      const runs = Number(r.runs);
      const balls = Number(r.balls_faced);
      batRuns += runs;
      batBalls += balls;
      batFours += Number(r.fours);
      batSixes += Number(r.sixes);
      if (r.dismissed) batOuts += 1;
      else batNotOuts += 1;
      if (runs >= 100) batHundreds += 1;
      else if (runs >= 50) batFifties += 1;
      if (runs > highRuns || (runs === highRuns && !r.dismissed && !highNotOut)) {
        highRuns = runs;
        highNotOut = !r.dismissed;
      }
    }

    // Aggregate bowling career totals
    let bowlLegalBalls = 0;
    let bowlRuns = 0;
    let bowlWickets = 0;
    let bowlDots = 0;
    let threeW = 0;
    let fiveW = 0;
    let bestW = -1;
    let bestR = 9999;

    for (const r of bowlRes.rows) {
      const lb = Number(r.legal_balls);
      const rc = Number(r.runs_conceded);
      const w = Number(r.wickets);
      bowlLegalBalls += lb;
      bowlRuns += rc;
      bowlWickets += w;
      bowlDots += Number(r.dots);
      if (w >= 5) fiveW += 1;
      else if (w >= 3) threeW += 1;
      if (w > bestW || (w === bestW && rc < bestR)) {
        bestW = w;
        bestR = rc;
      }
    }

    // Merge recent match performances by loop_count
    const matchMap = new Map<
      string,
      {
        matchKey: string;
        archiveMatchId: string | null;
        loopCount: number;
        opponent: string;
        status: string;
        result: string | null;
        lastSeq: number;
        bat: { runs: number; balls: number; out: boolean; fours: number; sixes: number } | null;
        bowl: { wickets: number; runs: number; overs: string } | null;
      }
    >();

    for (const r of batRes.rows) {
      const key = `${r.match_id}:${r.loop_count}`;
      const opp = r.team_a === team.code ? r.team_b : r.team_a;
      const archiveId =
        r.status === "completed" ? `demo-match-${String(r.loop_count).padStart(3, "0")}` : null;
      const existing = matchMap.get(key) ?? {
        matchKey: key,
        archiveMatchId: archiveId,
        loopCount: Number(r.loop_count),
        opponent: opp || "OPP",
        status: r.status,
        result: r.result,
        lastSeq: Number(r.last_seq),
        bat: null,
        bowl: null,
      };
      existing.bat = {
        runs: Number(r.runs),
        balls: Number(r.balls_faced),
        out: Boolean(r.dismissed),
        fours: Number(r.fours),
        sixes: Number(r.sixes),
      };
      existing.lastSeq = Math.max(existing.lastSeq, Number(r.last_seq));
      matchMap.set(key, existing);
    }

    for (const r of bowlRes.rows) {
      const key = `${r.match_id}:${r.loop_count}`;
      const opp = r.team_a === team.code ? r.team_b : r.team_a;
      const archiveId =
        r.status === "completed" ? `demo-match-${String(r.loop_count).padStart(3, "0")}` : null;
      const existing = matchMap.get(key) ?? {
        matchKey: key,
        archiveMatchId: archiveId,
        loopCount: Number(r.loop_count),
        opponent: opp || "OPP",
        status: r.status,
        result: r.result,
        lastSeq: Number(r.last_seq),
        bat: null,
        bowl: null,
      };
      existing.bowl = {
        wickets: Number(r.wickets),
        runs: Number(r.runs_conceded),
        overs: formatOversFromBalls(Number(r.legal_balls)),
      };
      existing.lastSeq = Math.max(existing.lastSeq, Number(r.last_seq));
      matchMap.set(key, existing);
    }

    const recentMatches = Array.from(matchMap.values())
      .sort((a, b) => b.lastSeq - a.lastSeq)
      .slice(0, 12);

    const teammates = team.players
      .filter((pl) => (pl.id ?? buildPlayerId(team.code, pl.name)) !== player.id)
      .sort((a, b) => a.battingOrder - b.battingOrder)
      .map((pl) => ({
        id: pl.id ?? buildPlayerId(team.code, pl.name),
        name: pl.name,
        role: pl.role,
        imageUrl: pl.imageUrl ?? null,
      }));

    res.json({
      player: {
        id: player.id,
        name: player.name,
        role: player.role,
        battingOrder: player.battingOrder,
        batRating: player.batRating,
        bowlRating: player.bowlRating,
        canBowl: player.canBowl,
        isCaptain: Boolean(player.isCaptain),
        isWicketkeeper: Boolean(player.isWicketkeeper),
        imageUrl: player.imageUrl ?? null,
      },
      team: {
        code: team.code,
        name: team.name,
        membership: team.membership,
      },
      matchesPlayed: matchMap.size,
      potmAwards: Number(potmRes.rows[0]?.count ?? 0),
      batting: {
        innings: batRes.rows.length,
        runs: batRuns,
        balls: batBalls,
        notOuts: batNotOuts,
        average: batOuts > 0 ? Math.round((batRuns / batOuts) * 100) / 100 : null,
        strikeRate: batBalls > 0 ? Math.round((batRuns / batBalls) * 1000) / 10 : 0,
        highestScore: highRuns >= 0 ? `${highRuns}${highNotOut ? "*" : ""}` : "—",
        fours: batFours,
        sixes: batSixes,
        fifties: batFifties,
        hundreds: batHundreds,
      },
      bowling: {
        innings: bowlRes.rows.length,
        legalBalls: bowlLegalBalls,
        overs: formatOversFromBalls(bowlLegalBalls),
        runsConceded: bowlRuns,
        wickets: bowlWickets,
        dots: bowlDots,
        economy: bowlLegalBalls > 0 ? Math.round((bowlRuns / (bowlLegalBalls / 6)) * 100) / 100 : 0,
        average: bowlWickets > 0 ? Math.round((bowlRuns / bowlWickets) * 100) / 100 : null,
        bestFigures: bestW >= 0 ? `${bestW}/${bestR}` : "—",
        threeWickets: threeW,
        fiveWickets: fiveW,
      },
      recentMatches,
      teammates,
      news: newsRes.rows.map((n) => ({
        id: n.id,
        headline: n.headline,
        summary: n.summary,
        category: n.category,
        publishedAt: new Date(n.published_at).toISOString(),
      })),
    });
  } catch (err) {
    next(err);
  }
});
