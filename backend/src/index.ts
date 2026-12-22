import http from "node:http";
import cors from "cors";
import express from "express";
import { env } from "./config/env";
import { pool } from "./db/pool";
import { askRouter } from "./routes/ask";
import { authRouter } from "./routes/auth";
import { chatRouter } from "./routes/chat";
import { healthRouter } from "./routes/health";
import { matchesRouter } from "./routes/matches";
import { predictionsRouter } from "./routes/predictions";
import { generateAndBroadcastCommentary } from "./services/commentary";
import { generateAndStoreInningsSummary } from "./services/inningsSummary";
import { registerMatchEngineHooks } from "./services/matchEngine";
import { generateAndStorePostMatchReport } from "./services/postMatchService";
import { scoreCompletedOver } from "./services/predictions";
import { startDemoSimulator, stopDemoSimulator } from "./services/simulator";
import { attachWebSocketHub, broadcastToMatch, closeWebSocketHub } from "./ws/hub";

const app = express();

app.use(cors({ origin: env.corsOrigin, credentials: true }));
app.use(express.json());

// Required contract routes
app.use("/api/health", healthRouter);
app.use("/api/auth", authRouter);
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
  onBallRecorded: (ball) => {
    broadcastToMatch(ball.matchId, ball);
    // Async non-blocking commentary (never slows down live ball fan-out).
    void generateAndBroadcastCommentary(ball).catch((err) => {
      console.error("[commentary] error:", err instanceof Error ? err.message : err);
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
    await generateAndStorePostMatchReport({
      matchId: payload.matchId,
      loopCount: payload.loopCount,
      archiveMatchId: payload.archiveMatchId,
      broadcast: true,
    });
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
