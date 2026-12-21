import type { Server } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { getBallsSince } from "../services/matchEngine";
import type { WsBroadcastEvent } from "../types";

interface ClientState {
  socket: WebSocket;
  matchId: string;
  mode: "replaying" | "live";
  lastSentSeq: number;
  buffer: WsBroadcastEvent[];
  isAlive: boolean;
}

const rooms = new Map<string, Set<ClientState>>();
let wssInstance: WebSocketServer | null = null;
let heartbeatInterval: NodeJS.Timeout | null = null;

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

export function broadcastToMatch(matchId: string, event: WsBroadcastEvent): void {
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

async function replayAndPromote(client: ClientState, since: number): Promise<void> {
  try {
    const missedBalls = await getBallsSince(client.matchId, since);

    if (client.socket.readyState !== WebSocket.OPEN) {
      return;
    }

    for (const ball of missedBalls) {
      sendEventToClient(client, ball);
    }

    // Drain any events that arrived during the DB read, keeping balls strictly ordered by seq.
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

export function closeWebSocketHub(): Promise<void> {
  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = null;
  }
  return new Promise((resolve) => {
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
