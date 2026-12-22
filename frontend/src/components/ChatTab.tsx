import { useEffect, useRef, useState, type FormEvent } from "react";
import { Flag, MessageSquare, Send, ShieldAlert } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { ChatMessage, User } from "../types";

interface ChatTabProps {
  matchId: string;
  messages: ChatMessage[];
  user: User | null;
  token: string | null;
  onMessageSent: (message: ChatMessage) => void;
  onRequireAuth: () => void;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

export function ChatTab({
  matchId,
  messages,
  user,
  token,
  onMessageSent,
  onRequireAuth,
}: ChatTabProps) {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{ status?: number; text: string } | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const mountedRef = useRef(false);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (!mountedRef.current) {
      el.scrollTop = el.scrollHeight;
      mountedRef.current = true;
      return;
    }
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 140;
    if (nearBottom) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [messages.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    setSending(true);
    setError(null);
    try {
      const res = await api.sendChat(matchId, trimmed, token);
      onMessageSent(res.message);
      setText("");
    } catch (err) {
      if (err instanceof ApiError) {
        setError({
          status: err.status,
          text: err.detail ? `${err.message}: ${err.detail}` : err.message,
        });
      } else {
        setError({ text: "Could not send message" });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="editorial-card mx-auto flex h-[60vh] min-h-[420px] max-w-3xl flex-col overflow-hidden">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-slate-800 dark:text-slate-200" aria-hidden="true" />
          <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">Live Fan Chat</h2>
        </div>
        <span className="rounded bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
          AI moderated · 5 msgs / 10s
        </span>
      </div>

      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto bg-[#fafbfc] p-4 dark:bg-[#0f141a]"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <p className="text-sm font-semibold text-slate-700">Start the fan conversation</p>
            <p className="mt-1 text-xs text-slate-500">Cheer, react to boundaries, and debate calls.</p>
          </div>
        ) : (
          messages.map((m) => {
            const isMe = m.userId === user?.id;
            return (
              <div
                key={m.id}
                className={`animate-event-pop flex items-end gap-2 ${isMe ? "flex-row-reverse" : ""}`}
              >
                {!isMe && (
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-700">
                    {m.userName.slice(0, 2).toUpperCase()}
                  </div>
                )}
                <div className={`flex max-w-[78%] flex-col ${isMe ? "items-end" : "items-start"}`}>
                  <div className="mb-0.5 flex items-center gap-1.5 px-1 text-[10px] text-slate-500">
                    <span className="font-semibold">{isMe ? "You" : m.userName}</span>
                    <span className="tabular-nums text-slate-400">{formatTime(m.createdAt)}</span>
                    {!isMe && user && token && (
                      <button
                        type="button"
                        title="Report message"
                        aria-label="Report message"
                        onClick={() => {
                          void api
                            .reportChatMessage(matchId, m.id, "Flagged in fan chat", token)
                            .then(() => setError({ text: "Message reported for admin review." }))
                            .catch(() => {});
                        }}
                        className="ml-1 text-slate-400 hover:text-[#DC2626]"
                      >
                        <Flag className="h-2.5 w-2.5" />
                      </button>
                    )}
                  </div>
                  <div
                    className={`rounded-md px-3.5 py-2 text-xs leading-relaxed ${
                      isMe
                        ? "bg-[#2f343a] font-medium text-white dark:bg-slate-100 dark:text-slate-950"
                        : "border border-slate-200 bg-white text-slate-800 dark:border-slate-700 dark:bg-[#1a222c] dark:text-slate-100"
                    }`}
                  >
                    {m.text}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {error && (
        <div
          role="alert"
          className={`mx-4 mb-2 mt-2 flex items-start gap-2 rounded-xl px-3 py-2 text-xs font-medium ${
            error.status === 422
              ? "bg-red-50 text-red-700 ring-1 ring-red-200"
              : "bg-amber-50 text-amber-800 ring-1 ring-amber-200"
          }`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{error.text}</span>
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 border-t border-slate-100 bg-white p-3 dark:border-slate-800 dark:bg-[#151b23]">
        <input
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? "React to the match…" : "Sign in to join fan chat…"}
          maxLength={500}
          aria-label="Chat message"
          className="flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-800 dark:border-slate-700 dark:bg-[#0f141a] dark:text-slate-100 dark:focus:border-slate-400"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          aria-label="Send message"
          className="flex items-center justify-center rounded bg-[#EF4444] px-4 py-2 text-white transition hover:bg-[#DC2626] disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
