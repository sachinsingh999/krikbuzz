import { randomUUID } from "node:crypto";
import type { Server } from "node:http";
import Redis from "ioredis";
import { WebSocket, WebSocketServer } from "ws";
import { env } from "../config/env";
import { getBallsSince } from "../services/matchEngine";
import type { BallEvent, WsBroadcastEvent } from "../types";

interface ClientState {
  socket: WebSocket;
  matchId: string;
  mode: "replaying" | "live";
  lastSentSeq: number;
  buffer: WsBroadcastEvent[];
  isAlive: boolean;
}

interface RedisEnvelope {
  originId: string;
  matchId: string;
  event: WsBroadcastEvent;
}

const INSTANCE_ID = randomUUID();
const REDIS_CHANNEL_PREFIX = "krikbuzz:match:";
const REDIS_PATTERN = `${REDIS_CHANNEL_PREFIX}*`;
const HOT_BUFFER_SIZE = 500;

const rooms = new Map<string, Set<ClientState>>();
const hotBallBuffers = new Map<string, BallEvent[]>();

let wssInstance: WebSocketServer | null = null;
let heartbeatInterval: NodeJS.Timeout | null = null;
let redisPub: Redis | null = null;
let redisSub: Redis | null = null;

function pushHotBall(matchId: string, ball: BallEvent): void {
  let buf = hotBallBuffers.get(matchId);
  if (!buf) {
    buf = [];
    hotBallBuffers.set(matchId, buf);
  }
  const last = buf[buf.length - 1];
  if (last && ball.seq <= last.seq) {
    return;
  }
  buf.push(ball);
  if (buf.length > HOT_BUFFER_SIZE) {
    buf.splice(0, buf.length - HOT_BUFFER_SIZE);
  }
}

/**
 * Returns missed balls from the in-memory ring buffer if `since` is fully covered,
 * otherwise `null` so the caller transparently falls back to Postgres.
 */
function getHotBallsSince(matchId: string, since: number): BallEvent[] | null {
  const buf = hotBallBuffers.get(matchId);
  if (!buf || buf.length === 0) return null;
  const oldestSeq = buf[0].seq;
  // Require `since >= oldestSeq - 1` so there is zero gap before the first buffered ball.
  if (since > 0 && since >= oldestSeq - 1) {
    return buf.filter((b) => b.seq > since);
  }
  return null;
}

function getOrCreateRoom(matchId: string): Set<ClientState> {
  let room = rooms.get(matchId);
  if (!room) {
    room = new Set();
    rooms.set(matchId, room);
  }
  return room;
}

function removeClient(client: ClientState): void {
  const room = rooms.get(client.matchId);
  if (!room) return;
  room.delete(client);
  if (room.size === 0) {
    rooms.delete(client.matchId);
  }
}

function sendSafe(socket: WebSocket, payload: string): void {
  if (socket.readyState === WebSocket.OPEN) {
    socket.send(payload, (err) => {
      if (err) {
        socket.terminate();
      }
    });
  }
}

function sendEventToClient(client: ClientState, event: WsBroadcastEvent, raw?: string): void {
  if (event.type === "ball") {
    if (event.seq <= client.lastSentSeq) {
      return; // Deduplicate across replay -> live handoff
    }
    client.lastSentSeq = event.seq;
  }
  sendSafe(client.socket, raw ?? JSON.stringify(event));
}

function broadcastLocal(matchId: string, event: WsBroadcastEvent): void {
  if (event.type === "ball") {
    pushHotBall(matchId, event);
  }

  const room = rooms.get(matchId);
  if (!room || room.size === 0) return;

  // Serialize once per event so fanning out to 50+ (or thousands of) clients stays fast.
  const serialized = JSON.stringify(event);

  for (const client of room) {
    if (client.socket.readyState !== WebSocket.OPEN) {
      continue;
    }
    if (client.mode === "replaying") {
      client.buffer.push(event);
    } else {
      sendEventToClient(client, event, serialized);
    }
  }
}

export function broadcastToMatch(matchId: string, event: WsBroadcastEvent): void {
  broadcastLocal(matchId, event);

  if (redisPub && redisPub.status === "ready") {
    const envelope: RedisEnvelope = { originId: INSTANCE_ID, matchId, event };
    redisPub
      .publish(`${REDIS_CHANNEL_PREFIX}${matchId}`, JSON.stringify(envelope))
      .catch((err) => {
        console.error("[ws/redis] publish error:", err instanceof Error ? err.message : err);
      });
  }
}

function initRedisPubSub(): void {
  if (!env.redisUrl) {
    return;
  }

  try {
    redisPub = new Redis(env.redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });
    redisSub = new Redis(env.redisUrl, {
      lazyConnect: false,
      maxRetriesPerRequest: 2,
      retryStrategy: (times) => Math.min(times * 500, 5000),
    });

    redisPub.on("error", (err) => {
      console.error("[ws/redis] pub error:", err.message);
    });
    redisSub.on("error", (err) => {
      console.error("[ws/redis] sub error:", err.message);
    });

    redisSub.psubscribe(REDIS_PATTERN).then(() => {
      console.log(`[ws/redis] pub/sub active (instance ${INSTANCE_ID.slice(0, 8)})`);
    }).catch((err) => {
      console.error("[ws/redis] psubscribe failed:", err instanceof Error ? err.message : err);
    });

    redisSub.on("pmessage", (_pattern, _channel, raw) => {
      try {
        const envelope = JSON.parse(raw) as RedisEnvelope;
        if (envelope.originId === INSTANCE_ID) return; // Already delivered locally
        broadcastLocal(envelope.matchId, envelope.event);
      } catch {
        // Ignore malformed messages
      }
    });
  } catch (err) {
    console.error("[ws/redis] initialization failed:", err instanceof Error ? err.message : err);
    redisPub = null;
    redisSub = null;
  }
}

export function isRedisPubSubActive(): boolean {
  return Boolean(redisPub && redisPub.status === "ready" && redisSub && redisSub.status === "ready");
}

async function replayAndPromote(client: ClientState, since: number): Promise<void> {
  try {
    const hotBalls = getHotBallsSince(client.matchId, since);
    const missedBalls = hotBalls ?? (await getBallsSince(client.matchId, since));

    if (!hotBalls) {
      for (const b of missedBalls) pushHotBall(client.matchId, b);
    }

    if (client.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    for (const ball of missedBalls) {
      sendEventToClient(client, ball);
    }

    // Drain any events that arrived during the replay read, keeping balls strictly ordered by seq.
    while (client.buffer.length > 0 && client.socket.readyState === WebSocket.OPEN) {
      const pending = client.buffer.splice(0, client.buffer.length);
      const ballEvents = pending
        .filter((e): e is Extract<WsBroadcastEvent, { type: "ball" }> => e.type === "ball")
        .sort((a, b) => a.seq - b.seq);
      const otherEvents = pending.filter((e) => e.type !== "ball");

      for (const ball of ballEvents) {
        sendEventToClient(client, ball);
      }
      for (const event of otherEvents) {
        sendEventToClient(client, event);
      }
    }

    client.mode = "live";
  } catch (err) {
    console.error("[ws] replay failed:", err instanceof Error ? err.message : err);
    client.mode = "live";
  }
}

export function attachWebSocketHub(server: Server): WebSocketServer {
  initRedisPubSub();

  const wss = new WebSocketServer({ server, path: "/ws" });
  wssInstance = wss;

  wss.on("connection", (socket, request) => {
    const url = new URL(request.url ?? "/ws", "http://localhost");
    const matchId = (url.searchParams.get("matchId") ?? "demo").trim() || "demo";
    const rawSince = Number(url.searchParams.get("since") ?? 0);
    const since = Number.isFinite(rawSince) && rawSince > 0 ? Math.floor(rawSince) : 0;

    const client: ClientState = {
      socket,
      matchId,
      mode: "replaying",
      lastSentSeq: since,
      buffer: [],
      isAlive: true,
    };

    getOrCreateRoom(matchId).add(client);

    socket.on("pong", () => {
      client.isAlive = true;
    });

    socket.on("close", () => {
      removeClient(client);
    });

    socket.on("error", (err) => {
      console.error("[ws] socket error:", err.message);
      removeClient(client);
    });

    // Replay missed balls (seq > since) in order, then drain buffered live events.
    void replayAndPromote(client, since);
  });

  heartbeatInterval = setInterval(() => {
    for (const room of rooms.values()) {
      for (const client of room) {
        if (!client.isAlive) {
          removeClient(client);
          client.socket.terminate();
          continue;
        }
        client.isAlive = false;
        client.socket.ping();
      }
    }
  }, 30_000);

  return wss;
}

export function getConnectedClientCount(matchId?: string): number {
  if (matchId) {
    return rooms.get(matchId)?.size ?? 0;
  }
  let total = 0;
  for (const room of rooms.values()) {
    total += room.size;
  }
  return total;
}

export async function closeWebSocketHub(): Promise<void> {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  if (redisSub) {
    await redisSub.quit().catch(() => redisSub?.disconnect());
    redisSub = null;
  }
  if (redisPub) {
    await redisPub.quit().catch(() => redisPub?.disconnect());
    redisPub = null;
  }
  await new Promise<void>((resolve) => {
    if (!wssInstance) {
      resolve();
      return;
    }
    wssInstance.close(() => {
      wssInstance = null;
      resolve();
    });
  });
}
