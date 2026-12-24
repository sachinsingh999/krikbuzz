import { useEffect, useRef, useState, type FormEvent } from "react";
import { Flag, MessageSquare, Send, ShieldAlert, ShieldCheck, X } from "lucide-react";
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

interface PendingChatMessage extends ChatMessage {
  pending: true;
}

const QUICK_REACTIONS = ["FOUR!", "SIX!", "WICKET!", "Great over!", "What a shot!"];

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
  const [pending, setPending] = useState<PendingChatMessage[]>([]);
  const [error, setError] = useState<{ status?: number; text: string } | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mountedRef = useRef(false);
  const seenIdsRef = useRef<Set<string>>(new Set(messages.map((m) => m.id)));

  // Combine confirmed messages with any optimistic in-flight messages (deduplicated against WS echo).
  const displayMessages: Array<ChatMessage & { pending?: boolean }> = [
    ...messages,
    ...pending.filter(
      (pm) =>
        !messages.some(
          (m) =>
            m.userId === pm.userId &&
            m.text === pm.text &&
            Math.abs(new Date(m.createdAt).getTime() - new Date(pm.createdAt).getTime()) < 15_000,
        ),
    ),
  ];

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    if (!mountedRef.current) {
      el.scrollTop = el.scrollHeight;
      mountedRef.current = true;
      for (const m of messages) seenIdsRef.current.add(m.id);
      return;
    }
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 200;
    if (nearBottom) {
      el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    }
  }, [displayMessages.length, messages]);

  // Ensure the newest message stays visible whenever the notice bar pops in.
  useEffect(() => {
    if (!error || !listRef.current) return;
    listRef.current.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [error]);

  const sendMessageText = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    const tempId = `pending-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const optimistic: PendingChatMessage = {
      id: tempId,
      matchId,
      userId: user.id,
      userName: user.name,
      text: trimmed,
      createdAt: new Date().toISOString(),
      pending: true,
    };

    setText("");
    setError(null);
    setPending((prev) => [...prev, optimistic]);
    requestAnimationFrame(() => {
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
      inputRef.current?.focus();
    });

    try {
      const res = await api.sendChat(matchId, trimmed, token);
      onMessageSent(res.message);
    } catch (err) {
      setText((curr) => (curr ? curr : trimmed));
      if (err instanceof ApiError) {
        setError({
          status: err.status,
          text: err.detail ? `${err.message}: ${err.detail}` : err.message,
        });
      } else {
        setError({ text: "Could not send message" });
      }
    } finally {
      setPending((prev) => prev.filter((p) => p.id !== tempId));
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void sendMessageText(text);
  };

  return (
    <div className="editorial-card flex h-[56vh] min-h-[380px] w-full flex-col overflow-hidden lg:h-[clamp(400px,calc(100vh-340px),560px)]">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#E2E8F0] bg-white px-4 py-2.5 dark:border-[#30363D] dark:bg-[#161B22]">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <h2 className="text-[14px] font-bold tracking-tight text-[#111827] dark:text-[#F8FAFC]">
            Live Fan Chat
          </h2>
          {messages.length > 0 && (
            <span className="rounded-full bg-[#F1F5F9] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-[#475569] dark:bg-[#21262D] dark:text-[#94A3B8]">
              {messages.length}
            </span>
          )}
        </div>
        <span className="inline-flex items-center gap-1 rounded-full bg-[#F1F5F9] px-2.5 py-0.5 text-[10.5px] font-medium text-[#475569] dark:bg-[#21262D] dark:text-[#94A3B8]">
          <ShieldCheck className="h-3 w-3 text-[#15803D] dark:text-[#10B981]" aria-hidden="true" />
          <span>AI moderated · 5/10s</span>
        </span>
      </div>

      {/* Messages Feed */}
      <div
        ref={listRef}
        className="flex-1 overflow-y-auto scroll-smooth bg-[#FAFBFD] px-3.5 py-4 dark:bg-[#0D1117] sm:px-4"
        aria-live="polite"
      >
        {displayMessages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F1F5F9] text-[#64748B] dark:bg-[#21262D] dark:text-[#94A3B8]">
              <MessageSquare className="h-4 w-4" aria-hidden="true" />
            </div>
            <p className="mt-2.5 text-sm font-semibold text-[#1E293B] dark:text-[#F8FAFC]">
              Start the fan conversation
            </p>
            <p className="mt-0.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
              React to boundaries, wickets, and big moments live.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {displayMessages.map((m, i) => {
              const isMe = m.userId === user?.id;
              const prev = i > 0 ? displayMessages[i - 1] : null;
              const next = i < displayMessages.length - 1 ? displayMessages[i + 1] : null;
              const samePrev =
                Boolean(prev) &&
                prev!.userId === m.userId &&
                formatTime(prev!.createdAt) === formatTime(m.createdAt);
              const sameNext =
                Boolean(next) &&
                next!.userId === m.userId &&
                formatTime(next!.createdAt) === formatTime(m.createdAt);
              const isNew = m.pending || !seenIdsRef.current.has(m.id);

              return (
                <div
                  key={m.id}
                  className={`flex items-end gap-2 ${isMe ? "flex-row-reverse" : ""} ${
                    samePrev ? "mt-0.5" : "mt-3 first:mt-0"
                  } ${isNew ? "animate-chat-in" : ""}`}
                >
                  {!isMe && (
                    <div className="w-7 shrink-0">
                      {!sameNext && (
                        <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#E2E8F0] text-[10px] font-bold text-[#334155] dark:bg-[#21262D] dark:text-[#CBD5E1]">
                          {m.userName.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                    </div>
                  )}

                  <div className={`flex max-w-[78%] flex-col ${isMe ? "items-end" : "items-start"}`}>
                    {!samePrev && (
                      <div className="mb-1 flex items-center gap-1.5 px-1 text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                        <span className="font-semibold text-[#334155] dark:text-[#CBD5E1]">
                          {isMe ? "You" : m.userName}
                        </span>
                        <span className="tabular-nums text-[#94A3B8]">
                          {m.pending ? "Sending…" : formatTime(m.createdAt)}
                        </span>
                        {!isMe && user && token && !m.pending && (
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
                            className="ml-0.5 text-[#94A3B8] transition hover:text-[#DC2626]"
                          >
                            <Flag className="h-2.5 w-2.5" />
                          </button>
                        )}
                      </div>
                    )}

                    <div
                      className={`min-w-[36px] break-words px-3.5 py-2 text-[12.5px] leading-snug transition-opacity duration-200 ${
                        m.pending ? "opacity-65" : "opacity-100"
                      } ${
                        m.text.length <= 2 ? "text-center" : ""
                      } ${
                        isMe
                          ? `bg-[#1E293B] font-medium text-white dark:bg-[#F1F5F9] dark:text-[#0D1117] ${
                              samePrev && sameNext
                                ? "rounded-2xl rounded-r-md"
                                : samePrev
                                  ? "rounded-2xl rounded-tr-md"
                                  : sameNext
                                    ? "rounded-2xl rounded-br-md"
                                    : "rounded-2xl rounded-br-sm"
                            }`
                          : `border border-[#E2E8F0] bg-white text-[#1E293B] dark:border-[#30363D] dark:bg-[#161B22] dark:text-[#F8FAFC] ${
                              samePrev && sameNext
                                ? "rounded-2xl rounded-l-md"
                                : samePrev
                                  ? "rounded-2xl rounded-tl-md"
                                  : sameNext
                                    ? "rounded-2xl rounded-bl-md"
                                    : "rounded-2xl rounded-bl-sm"
                            }`
                      }`}
                    >
                      {m.text}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Inline Alert Banner (dismissible, never overlaps messages) */}
      {error && (
        <div
          role="alert"
          className={`flex items-center justify-between gap-2 border-t px-4 py-2 text-[11.5px] font-medium ${
            error.status === 422
              ? "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
              : "border-[#FDE68A] bg-[#FFFBEB] text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#FCD34D]"
          }`}
        >
          <span className="flex items-center gap-2">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{error.text}</span>
          </span>
          <button
            type="button"
            onClick={() => setError(null)}
            aria-label="Dismiss notice"
            className="rounded-full p-0.5 opacity-70 transition hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="border-t border-[#E2E8F0] bg-white px-3 py-2.5 dark:border-[#30363D] dark:bg-[#161B22]">
        {user && (
          <div className="mb-2 flex items-center gap-1.5 overflow-x-auto">
            {QUICK_REACTIONS.map((chip) => (
              <button
                key={chip}
                type="button"
                onClick={() => void sendMessageText(chip)}
                className="shrink-0 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1 text-[11px] font-semibold text-[#334155] transition hover:border-[#DC2626] hover:text-[#DC2626] active:scale-95 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#CBD5E1] dark:hover:border-[#EF4444] dark:hover:text-[#EF4444]"
              >
                {chip}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={user ? "React to the match…" : "Sign in to join fan chat…"}
            maxLength={500}
            aria-label="Chat message"
            className="h-10 flex-1 rounded-full border border-[#E2E8F0] bg-[#F8FAFC] px-4 text-[12.5px] text-[#111827] placeholder-[#94A3B8] transition focus:border-[#94A3B8] focus:bg-white focus:outline-none dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:focus:border-[#64748B]"
          />
          <button
            type="submit"
            disabled={!text.trim()}
            aria-label="Send message"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#DC2626] text-white transition hover:bg-[#B91C1C] active:scale-95 disabled:cursor-not-allowed disabled:bg-[#FCA5A5] dark:bg-[#EF4444] dark:disabled:bg-[#7F1D1D]"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
