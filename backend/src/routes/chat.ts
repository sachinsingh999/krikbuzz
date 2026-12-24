import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { getMatchState, matchExists } from "../services/matchEngine";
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
         SELECT c.id, c.match_id, c.user_id, c.user_name, c.text, c.created_at
         FROM matches m
         JOIN chat_messages c
           ON c.match_id = COALESCE(m.source_match_id, m.id)
          AND c.loop_count = m.loop_count
         WHERE m.id = $1
           AND COALESCE(c.is_hidden, FALSE) = FALSE
         ORDER BY c.created_at DESC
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
      // Run match lookup & moderation in parallel so chat latency stays minimal.
      const [match, moderation] = await Promise.all([
        getMatchState(matchId),
        moderateChatMessage(parsed.data.text),
      ]);
      if (!match) {
        res.status(404).json({ error: "Match not found" });
        return;
      }

      // 2. Moderation check (deterministic rules + optional LLM classifier) -> HTTP 422.
      if (!moderation.allowed) {
        res.status(422).json({
          error: "Message blocked by moderation",
          reason: moderation.reason ?? "Abusive content is not allowed",
        });
        return;
      }

      // 3. Persist (scoped by loop_count so fresh matches have isolated chat while preserving history) & broadcast live.
      const inserted = await query<ChatRow>(
        `INSERT INTO chat_messages (match_id, loop_count, user_id, user_name, text)
         VALUES ($1, $2, $3, $4, $5)
         RETURNING id, match_id, user_id, user_name, text, created_at`,
        [matchId, Number(match.loop_count), user.id, user.name, parsed.data.text],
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

// POST /api/matches/:id/chat/:messageId/report (authenticated fan flags abusive message)
chatRouter.post(
  "/:id/chat/:messageId/report",
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    const messageId = String(req.params.messageId);
    const reason =
      typeof req.body?.reason === "string" && req.body.reason.trim()
        ? req.body.reason.trim().slice(0, 200)
        : "Reported by fan";
    try {
      const upd = await query<{ id: string }>(
        `UPDATE chat_messages
         SET is_reported = TRUE,
             report_reason = $2,
             reported_by = $3,
             reported_at = NOW()
         WHERE id = $1
         RETURNING id`,
        [messageId, reason, req.user!.id],
      );
      if (!upd.rows[0]) {
        res.status(404).json({ error: "Message not found" });
        return;
      }
      res.json({ ok: true, id: messageId });
    } catch (err) {
      next(err);
    }
  },
);
