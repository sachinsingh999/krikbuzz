import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Loader2,
  Mic,
  MicOff,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type { AskResponse, User } from "../types";

interface AskTabProps {
  matchId: string;
  user: User | null;
  token: string | null;
  onRequireAuth: () => void;
}

interface QaItem {
  id: string;
  question: string;
  response: AskResponse;
  createdAt: string;
}

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal?: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<SpeechRecognitionResultLike> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

function canSpeak(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

const SUGGESTIONS = [
  "Who is the top scorer?",
  "Who has the most wickets?",
  "How many extras?",
  "Highest over so far?",
  "Who won the toss?",
];

export function AskTab({ matchId, user, token, onRequireAuth }: AskTabProps) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [pendingQuestion, setPendingQuestion] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [ttsSupported] = useState<boolean>(() => canSpeak());
  const [speakReplies, setSpeakReplies] = useState<boolean>(true);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QaItem[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const stopSpeaking = () => {
    if (canSpeak()) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
  };

  const speakAnswer = (id: string, text: string) => {
    if (!canSpeak()) return;
    if (speakingId === id) {
      stopSpeaking();
      return;
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "en-IN";
    utter.rate = 1.02;
    utter.onend = () => setSpeakingId(null);
    utter.onerror = () => setSpeakingId(null);
    setSpeakingId(id);
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      if (canSpeak()) window.speechSynthesis.cancel();
    };
  }, []);

  useEffect(() => {
    const el = listRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [history.length, pendingQuestion]);

  const submitQuestion = async (q: string, fromVoice = false) => {
    const trimmed = q.trim();
    if (!trimmed || asking) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    setAsking(true);
    setPendingQuestion(trimmed);
    setQuestion("");
    setError(null);
    try {
      const response = await api.askMatch(matchId, trimmed, token);
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setHistory((prev) => [
        ...prev,
        {
          id,
          question: trimmed,
          response,
          createdAt: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
        },
      ]);
      if (fromVoice && speakReplies && ttsSupported) {
        speakAnswer(id, response.answer);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not ask the match");
    } finally {
      setPendingQuestion(null);
      setAsking(false);
    }
  };

  const handleToggleVoice = () => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setError("Voice input is not supported in this browser. Try Chrome or Edge.");
      return;
    }

    stopSpeaking();
    try {
      const recognition = new Ctor();
      recognition.lang = "en-IN";
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        let interim = "";
        let finalText = "";
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? "";
          if (result.isFinal) finalText += text;
          else interim += text;
        }
        const combined = (finalText || interim).trim();
        if (combined) setQuestion(combined);
        if (finalText.trim()) {
          setListening(false);
          void submitQuestion(finalText.trim(), true);
        }
      };
      recognition.onerror = (event) => {
        if (event.error !== "no-speech" && event.error !== "aborted") {
          setError(
            event.error === "not-allowed"
              ? "Microphone permission denied. Allow mic access in browser settings."
              : `Voice error: ${event.error}`,
          );
        }
        setListening(false);
      };
      recognition.onend = () => setListening(false);
      recognitionRef.current = recognition;
      setError(null);
      setListening(true);
      recognition.start();
    } catch {
      setListening(false);
      setError("Could not start microphone recognition.");
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question, false);
  };

  return (
    <section className="editorial-card flex h-[62vh] min-h-[440px] flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <div>
            <h2 className="text-[13.5px] font-bold leading-tight text-[#111827] dark:text-[#F8FAFC]">
              Ask the Match
            </h2>
            <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
              Type or speak · grounded in live ball-by-ball stats
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {ttsSupported && (
            <button
              type="button"
              onClick={() => {
                if (speakReplies) stopSpeaking();
                setSpeakReplies((v) => !v);
              }}
              aria-pressed={speakReplies}
              title={speakReplies ? "Voice replies ON" : "Voice replies muted"}
              className={`inline-flex h-7 w-7 items-center justify-center transition ${
                speakReplies
                  ? "text-[#15803D] dark:text-[#10B981]"
                  : "text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
              }`}
            >
              {speakReplies ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            </button>
          )}
          {history.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setHistory([]);
              }}
              title="Clear conversation"
              className="inline-flex items-center gap-1 px-2 py-1 text-[10.5px] font-semibold text-[#64748B] transition hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
            >
              <Trash2 className="h-3 w-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* Conversation Stream */}
      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto bg-white/60 p-4 dark:bg-[#0D1117]/60"
        aria-live="polite"
      >
        {history.length === 0 && !pendingQuestion ? (
          <div className="flex h-full flex-col items-center justify-center px-2 text-center">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#FEF2F2] text-[#DC2626] dark:bg-[#EF4444]/15 dark:text-[#EF4444]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <p className="mt-3 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
              Ask anything about this match
            </p>
            <p className="mt-1 max-w-xs text-xs text-[#64748B] dark:text-[#94A3B8]">
              {voiceSupported
                ? "Tap the mic to ask by voice, or pick a quick question below."
                : "Answers are verified strictly against recorded deliveries and scorecards."}
            </p>

            <div className="mt-4 flex flex-wrap justify-center gap-1.5">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  disabled={asking}
                  onClick={() => void submitQuestion(s)}
                  className="border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#334155] transition hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#30363D] dark:bg-[#161B22] dark:text-[#CBD5E1] dark:hover:border-[#EF4444] dark:hover:text-[#FCA5A5]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <>
            {history.map((item) => (
              <div key={item.id} className="animate-event-pop space-y-2">
                <div className="flex justify-end">
                  <div className="max-w-[85%] bg-[#111827] px-3.5 py-2 text-xs font-medium text-white dark:bg-[#F8FAFC] dark:text-[#0D1117]">
                    {item.question}
                  </div>
                </div>

                <div className="flex justify-start">
                  <div className="max-w-[92%] border-l-[3px] border-[#E2E8F0] bg-[#F4F5F7] px-3.5 py-2.5 dark:border-[#30363D] dark:bg-[#161B22]">
                    <p className="text-[12.5px] leading-relaxed text-[#111827] dark:text-[#F8FAFC]">
                      {item.response.answer}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-3 text-[10.5px] font-semibold">
                      <div className="flex items-center gap-2">
                        {item.response.refused ? (
                          <span className="inline-flex items-center gap-1 text-[#92400E] dark:text-[#F59E0B]">
                            <ShieldAlert className="h-3 w-3" aria-hidden="true" />
                            Out of scope · refused
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-[#15803D] dark:text-[#10B981]">
                            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                            Grounded · {item.response.source}
                          </span>
                        )}
                        <span className="text-[#94A3B8]">· {item.createdAt}</span>
                      </div>

                      {ttsSupported && (
                        <button
                          type="button"
                          onClick={() => speakAnswer(item.id, item.response.answer)}
                          className="inline-flex items-center gap-1 text-[#64748B] transition hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
                        >
                          {speakingId === item.id ? (
                            <>
                              <VolumeX className="h-3 w-3" /> Stop
                            </>
                          ) : (
                            <>
                              <Volume2 className="h-3 w-3" /> Listen
                            </>
                          )}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ))}

            {pendingQuestion && (
              <div className="space-y-2">
                <div className="flex justify-end">
                  <div className="max-w-[85%] bg-[#111827] px-3.5 py-2 text-xs font-medium text-white dark:bg-[#F8FAFC] dark:text-[#0D1117]">
                    {pendingQuestion}
                  </div>
                </div>
                <div className="flex justify-start">
                  <div className="inline-flex items-center gap-2 border-l-[3px] border-[#DC2626] bg-[#F4F5F7] px-3.5 py-2 text-xs font-medium text-[#475569] dark:border-[#EF4444] dark:bg-[#161B22] dark:text-[#94A3B8]">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-[#DC2626]" />
                    <span>Checking match data…</span>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Compact quick suggestions rail once conversation has started */}
      {history.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto border-t border-[#E2E8F0] px-3 py-1.5 dark:border-[#30363D] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(s)}
              className="shrink-0 whitespace-nowrap border border-[#D5DAE0] bg-white px-2 py-1 text-[10.5px] font-medium text-[#475569] transition hover:border-[#DC2626] hover:text-[#DC2626] disabled:opacity-50 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#94A3B8] dark:hover:border-[#EF4444]"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className="border-t border-[#FECACA] bg-[#FEF2F2] px-3.5 py-1.5 text-[11px] font-medium text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
        >
          {error}
        </p>
      )}

      {/* Docked Input Bar */}
      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-1.5 border-t border-[#E2E8F0] bg-[#F4F5F7] p-2.5 dark:border-[#30363D] dark:bg-[#161B22]"
      >
        <input
          type="text"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder={
            listening
              ? "Listening… speak your question"
              : user
                ? "Ask about score, wickets, extras, toss…"
                : "Sign in to ask AI…"
          }
          maxLength={300}
          aria-label="Ask a question about the match"
          className="h-9 flex-1 border border-[#D5DAE0] bg-white px-3 text-xs text-[#111827] placeholder-[#94A3B8] focus:border-[#DC2626] focus:outline-none dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:focus:border-[#EF4444]"
        />
        {voiceSupported && (
          <button
            type="button"
            onClick={handleToggleVoice}
            disabled={asking}
            aria-label={listening ? "Stop voice input" : "Ask by voice"}
            title={listening ? "Stop listening" : "Ask by voice"}
            className={`flex h-9 w-9 shrink-0 items-center justify-center border transition disabled:opacity-50 ${
              listening
                ? "animate-pulse border-[#DC2626] bg-[#DC2626] text-white"
                : "border-[#D5DAE0] bg-white text-[#475569] hover:border-[#111827] hover:text-[#111827] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#94A3B8] dark:hover:text-white"
            }`}
          >
            {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
          </button>
        )}
        <button
          type="submit"
          disabled={asking || !question.trim()}
          aria-label="Ask question"
          className="flex h-9 w-9 shrink-0 items-center justify-center bg-[#DC2626] text-white transition hover:bg-[#B91C1C] disabled:opacity-45 dark:bg-[#EF4444] dark:hover:bg-[#DC2626]"
        >
          {asking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
        </button>
      </form>
    </section>
  );
}
