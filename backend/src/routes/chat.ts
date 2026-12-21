import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { matchExists } from "../services/matchEngine";
import { moderateChatMessage } from "../services/moderation";
import { checkRateLimit } from "../services/rateLimit";
import { broadcastToMatch } from "../ws/hub";

export const chatRouter = Router();

const CHAT_RATE_LIMIT = 5;
const CHAT_RATE_WINDOW_MS = 10_000;

const chatSchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Message cannot be empty")
    .max(500, "Message must be 500 characters or fewer"),
});

interface ChatRow {
  id: string;
  match_id: string;
  user_id: string;
  user_name: string;
  text: string;
  created_at: Date;
}

function mapChatRow(row: ChatRow) {
  return {
    id: row.id,
    matchId: row.match_id,
    userId: row.user_id,
    userName: row.user_name,
    text: row.text,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

// GET /api/matches/:id/chat (recent fan chat history)
chatRouter.get("/:id/chat", async (req, res, next) => {
  const matchId = String(req.params.id);
  const rawLimit = Number(req.query.limit ?? 50);
  const limit = Number.isInteger(rawLimit) && rawLimit > 0 ? Math.min(rawLimit, 100) : 50;

  try {
    const exists = await matchExists(matchId);
    if (!exists) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const result = await query<ChatRow>(
      `SELECT id, match_id, user_id, user_name, text, created_at
       FROM (
         SELECT id, match_id, user_id, user_name, text, created_at
         FROM chat_messages
         WHERE match_id = $1
         ORDER BY created_at DESC
         LIMIT $2
       ) recent
       ORDER BY created_at ASC`,
      [matchId, limit],
    );

    res.json({ messages: result.rows.map(mapChatRow) });
  } catch (err) {
    next(err);
  }
});

// POST /api/matches/:id/chat -> rate limit (5 / 10s), AI moderation (422), persist & WS broadcast
chatRouter.post(
  "/:id/chat",
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: parsed.error.issues[0]?.message ?? "Invalid chat message",
      });
      return;
    }

    const matchId = String(req.params.id);
    const user = req.user!;

    // 1. Rate limit FIRST so spam doesn't burn DB or LLM quota.
    const rate = checkRateLimit(
      `chat:${user.id}`,
      CHAT_RATE_LIMIT,
      CHAT_RATE_WINDOW_MS,
    );
    if (!rate.allowed) {
      res.setHeader("Retry-After", String(rate.retryAfterSeconds));
      res.status(429).json({
        error: `Rate limit exceeded: max ${CHAT_RATE_LIMIT} messages per 10 seconds`,
        retryAfterSeconds: rate.retryAfterSeconds,
      });
      return;
    }

    try {
      const exists = await matchExists(matchId);
      if (!exists) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      // 2. Moderation check (deterministic rules + optional LLM classifier) -> HTTP 422.
      const moderation = await moderateChatMessage(parsed.data.text);
      if (!moderation.allowed) {
        res.status(422).json({
          error: "Message blocked by moderation",
          reason: moderation.reason ?? "Abusive content is not allowed",
        });
        return;
      }

      // 3. Persist & broadcast live over WebSocket.
      const inserted = await query<ChatRow>(
        `INSERT INTO chat_messages (match_id, user_id, user_name, text)
         VALUES ($1, $2, $3, $4)
         RETURNING id, match_id, user_id, user_name, text, created_at`,
        [matchId, user.id, user.name, parsed.data.text],
      );

      const message = mapChatRow(inserted.rows[0]);

      broadcastToMatch(matchId, {
        type: "chat",
        matchId,
        message: {
          id: message.id,
          userId: message.userId,
          userName: message.userName,
          text: message.text,
          createdAt: message.createdAt,
        },
      });

      res.status(201).json({ message });
    } catch (err) {
      next(err);
    }
  },
);
