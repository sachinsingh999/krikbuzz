import http from "node:http";
import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { pool } from "./db/pool";
import { adminRouter } from "./routes/admin";
import { askRouter } from "./routes/ask";
import { authRouter } from "./routes/auth";
import { chatRouter } from "./routes/chat";
import { healthRouter } from "./routes/health";
import { matchesRouter } from "./routes/matches";
import { newsRouter } from "./routes/news";
import { playersRouter } from "./routes/players";
import { predictionsRouter } from "./routes/predictions";
import { standingsRouter } from "./routes/standings";
import { loadTeamsOverridesFromDb } from "./services/adminControls";
import { generateAndBroadcastCommentary } from "./services/commentary";
import { generateAndStoreInningsSummary } from "./services/inningsSummary";
import { listInternationalTeams } from "./services/internationalTeams";
import { registerMatchEngineHooks } from "./services/matchEngine";
import {
  backfillMatchReportNews,
  processBallForNews,
  processMatchCompletedNews,
} from "./services/newsService";
import { generateAndStorePostMatchReport } from "./services/postMatchService";
import { runDbRetentionCleanup } from "./services/dbRetention";
import {
  ensurePredictionTemplatesSeeded,
  processBallForDynamicPredictions,
  settleMatchEndDynamicPredictions,
} from "./services/dynamicPredictions";
import { scoreCompletedOver } from "./services/predictions";
import { startDemoSimulator, stopDemoSimulator } from "./services/simulator";
import {
  applyMatchResultToStandings,
  backfillStandingsFromCompletedMatches,
} from "./services/standingsService";
import { attachWebSocketHub, broadcastToMatch, closeWebSocketHub } from "./ws/hub";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1);

app.use((_req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(self), geolocation=()");
  next();
});

const allowedOrigins = env.corsOrigin
  .split(",")
  .map((o) => o.trim().replace(/\/+$/, ""))
  .filter(Boolean);

if (env.nodeEnv === "production" && env.jwtSecret === "dev-only-secret-change-me") {
  console.warn("[security] WARNING: JWT_SECRET is using the default dev value in production!");
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const normalized = origin.replace(/\/+$/, "");
      if (allowedOrigins.includes("*") || allowedOrigins.includes(normalized)) {
        return callback(null, true);
      }
      return callback(new Error(`Origin ${origin} not allowed by CORS`));
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: "64kb" }));

// Required contract routes
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.get("/api/teams", (_req, res) => {
  res.setHeader("Cache-Control", "public, max-age=60, stale-while-revalidate=300");
  res.json({ teams: listInternationalTeams() });
});
app.use("/api/news", newsRouter);
app.use("/api/players", playersRouter);
app.use("/api/standings", standingsRouter);
app.use("/api/matches", matchesRouter);
app.use("/api/matches", predictionsRouter);
app.use("/api/matches", chatRouter);
app.use("/api/matches", askRouter);

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (
      err instanceof SyntaxError &&
      "status" in err &&
      (err as { status?: number }).status === 400
    ) {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }
    console.error("[server] unhandled error:", err);
    res.status(500).json({ error: "Internal server error" });
  },
);

// Wire match engine events to WebSocket fan-out (never blocks on AI calls).
registerMatchEngineHooks({
  onMatchReset: (reset) => {
    broadcastToMatch(reset.matchId, {
      type: "match_reset",
      matchId: reset.matchId,
      loopCount: reset.loopCount,
      seq: reset.seq,
      timestamp: reset.timestamp,
    });
  },
  onMatchStarted: (started) => {
    broadcastToMatch(started.matchId, {
      type: "match_started",
      matchId: started.matchId,
      matchCycleId: started.matchCycleId,
      loopCount: started.loopCount,
      teamA: started.teamA,
      teamB: started.teamB,
      title: started.title,
      venue: started.venue,
      toss: started.toss,
      seq: started.seq,
      timestamp: started.timestamp,
    });
  },
  onMatchStatusChanged: (event) => {
    broadcastToMatch(event.matchId, event);
  },
  onBallRecorded: (ball) => {
    broadcastToMatch(ball.matchId, ball);
    // Async non-blocking commentary (never slows down live ball fan-out).
    void generateAndBroadcastCommentary(ball).catch((err) => {
      console.error("[commentary] error:", err instanceof Error ? err.message : err);
    });
    // Async non-blocking milestone detection & news publishing.
    void processBallForNews(ball).catch((err) => {
      console.error("[news] error:", err instanceof Error ? err.message : err);
    });
    // Async non-blocking dynamic prediction lock / settle / generation pipeline.
    void processBallForDynamicPredictions(ball).catch((err) => {
      console.error("[dynamic-predictions] error:", err instanceof Error ? err.message : err);
    });
  },
  onOverCompleted: async (payload) => {
    const scored = await scoreCompletedOver(payload);
    broadcastToMatch(scored.matchId, {
      type: "leaderboard",
      matchId: scored.matchId,
      innings: scored.innings,
      over: scored.over,
      actualRuns: scored.actualRuns,
      actualBucket: scored.actualBucket,
      leaderboard: scored.leaderboard,
    });
  },
  onInningsCompleted: async (payload) => {
    await generateAndStoreInningsSummary(payload);
  },
  onMatchCompleted: async (payload) => {
    const report = await generateAndStorePostMatchReport({
      matchId: payload.matchId,
      loopCount: payload.loopCount,
      archiveMatchId: payload.archiveMatchId,
      broadcast: true,
    });
    if (report) {
      const mText = report.result.margin ?? "";
      const marginMatch = mText.match(/(\d+)\s+(wicket|run)/i);
      const marginType = marginMatch
        ? marginMatch[2].toLowerCase() === "wicket"
          ? "wickets"
          : "runs"
        : report.result.winner
          ? null
          : "tie";
      const marginValue = marginMatch ? Number(marginMatch[1]) : null;
      await settleMatchEndDynamicPredictions({
        matchId: payload.matchId,
        loopCount: payload.loopCount,
        winner: report.result.winner,
        marginType,
        marginValue,
      }).catch((err) => {
        console.error("[dynamic-predictions] match settle error:", err instanceof Error ? err.message : err);
      });
      await processMatchCompletedNews(report);
      // Idempotently update team standings & broadcast live `standings_updated` event.
      const matchKey = report.archiveMatchId ?? `${payload.matchId}-cycle-${payload.loopCount}`;
      const standingsRes = await applyMatchResultToStandings(matchKey, {
        teamA: report.result.teamA.team,
        teamB: report.result.teamB.team,
        inn1Runs: report.result.teamA.runs,
        inn1Wickets: report.result.teamA.wickets,
        inn1LegalBalls: report.result.teamA.legalBalls,
        inn2Runs: report.result.teamB.runs,
        inn2Wickets: report.result.teamB.wickets,
        inn2LegalBalls: report.result.teamB.legalBalls,
        oversLimit: report.oversLimit,
        winner: report.result.winner,
      });
      if (standingsRes.applied) {
        broadcastToMatch(payload.matchId, {
          type: "standings_updated",
          matchId: payload.matchId,
          seasonId: standingsRes.seasonId,
          standings: standingsRes.standings,
          timestamp: new Date().toISOString(),
        });
      }
      // Keep Postgres lean automatically after each completed match (non-blocking).
      void runDbRetentionCleanup();
    }
  },
});

const server = http.createServer(app);
attachWebSocketHub(server);

server.listen(env.port, () => {
  console.log(`Krikbuzz Live backend listening on http://localhost:${env.port}`);
  console.log(`WebSocket endpoint ready at ws://localhost:${env.port}/ws?matchId=demo&since=0`);

  if (env.simulatorEnabled && pool) {
    startDemoSimulator(env.simulatorIntervalMs);
  }
  if (pool) {
    void ensurePredictionTemplatesSeeded().catch((err) => {
      console.warn("[dynamic-predictions] template seed skipped:", err instanceof Error ? err.message : err);
    });
    void loadTeamsOverridesFromDb().catch((err) => {
      console.warn("[teams] override load skipped:", err instanceof Error ? err.message : err);
    });
    void backfillStandingsFromCompletedMatches().catch((err) => {
      console.warn("[standings] backfill skipped:", err instanceof Error ? err.message : err);
    });
    void backfillMatchReportNews().catch(() => {});
    // Run gentle retention sweep shortly after boot so bloated past cycles clean up automatically.
    setTimeout(() => {
      void runDbRetentionCleanup();
    }, 15_000).unref();
  }
});

async function shutdown(signal: string): Promise<void> {
  console.log(`\n[server] received ${signal}, shutting down...`);
  stopDemoSimulator();
  await closeWebSocketHub();
  server.close();
  await pool?.end();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
