import { useEffect, useRef, useState, type FormEvent } from "react";
import { Mic, MicOff, Send, ShieldCheck, Sparkles } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { AskResponse, User } from "../types";

interface AskTabProps {
  matchId: string;
  user: User | null;
  token: string | null;
  onRequireAuth: () => void;
}

interface QaItem {
  question: string;
  response: AskResponse;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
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
  const [listening, setListening] = useState(false);
  const [voiceSupported] = useState<boolean>(() => getSpeechRecognitionCtor() !== null);
  const [error, setError] = useState<string | null>(null);
  const [history, setHistory] = useState<QaItem[]>([]);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const submitQuestion = async (q: string) => {
    const trimmed = q.trim();
    if (!trimmed) return;
    if (!user || !token) {
      onRequireAuth();
      return;
    }

    setAsking(true);
    setError(null);
    try {
      const response = await api.askMatch(matchId, trimmed, token);
      setHistory((prev) => [{ question: trimmed, response }, ...prev]);
      setQuestion("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not ask the match");
    } finally {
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
      setError("Voice input is not supported in this browser.");
      return;
    }

    try {
      const recognition = new Ctor();
      recognition.lang = "en-IN";
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? "";
        if (transcript) {
          setQuestion(transcript);
          void submitQuestion(transcript);
        }
      };
      recognition.onerror = (event) => {
        if (event.error !== "no-speech" && event.error !== "aborted") {
          setError(`Voice error: ${event.error}`);
        }
        setListening(false);
      };
      recognition.onend = () => {
        setListening(false);
      };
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
    void submitQuestion(question);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-2.5">
      <section className="editorial-card p-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-200">
            <Sparkles className="h-4 w-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
              Ask the match
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Strictly grounded in recorded ball-by-ball stats — refuses guesswork.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {SUGGESTIONS.map((s) => (
            <button
              key={s}
              type="button"
              disabled={asking}
              onClick={() => void submitQuestion(s)}
              className="rounded border border-slate-200 bg-slate-50 px-3 py-1 text-[11px] font-medium text-slate-700 transition hover:border-slate-900 hover:bg-slate-900 hover:text-white dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-200 dark:hover:border-slate-200 dark:hover:bg-slate-100 dark:hover:text-slate-950"
            >
              {s}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-3.5 flex gap-2">
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder={
              listening
                ? "Listening… speak your question"
                : user
                  ? "Ask about runs, wickets, overs, extras…"
                  : "Sign in to ask AI…"
            }
            maxLength={300}
            aria-label="Ask a question about the match"
            className="flex-1 rounded border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 placeholder-slate-400 focus:border-slate-800 focus:outline-none focus:ring-1 focus:ring-slate-800 dark:border-slate-700 dark:bg-[#0f141a] dark:text-slate-100 dark:focus:border-slate-400"
          />
          {voiceSupported && (
            <button
              type="button"
              onClick={handleToggleVoice}
              disabled={asking}
              aria-label={listening ? "Stop voice input" : "Ask by voice"}
              title={listening ? "Stop listening" : "Ask by voice"}
              className={`flex items-center justify-center rounded border px-3 py-2 transition disabled:opacity-50 ${
                listening
                  ? "border-[#DC2626] bg-[#DC2626] text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0f141a] dark:text-slate-200 dark:hover:bg-slate-800"
              }`}
            >
              {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
            </button>
          )}
          <button
            type="submit"
            disabled={asking || !question.trim()}
            aria-label="Ask question"
            className="flex items-center justify-center rounded bg-[#EF4444] px-4 py-2 text-white transition hover:bg-[#DC2626] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="mt-2.5 rounded border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700 dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
          >
            {error}
          </p>
        )}
      </section>

      {history.length === 0 ? (
        <div className="editorial-card p-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Tap a suggestion chip{voiceSupported ? ", use the mic," : ""} or type a question to test
          grounded stats and refusal guardrails.
        </div>
      ) : (
        <div className="space-y-2.5">
          {history.map((item, idx) => (
            <article key={idx} className="editorial-card animate-event-pop p-4">
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">{item.question}</p>
              <p className="mt-1.5 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                {item.response.answer}
              </p>
              <div className="mt-2.5 inline-flex items-center gap-1.5 rounded bg-slate-100 px-2.5 py-0.5 text-[10.5px] font-semibold dark:bg-slate-800">
                <ShieldCheck
                  className={`h-3 w-3 ${
                    item.response.refused
                      ? "text-amber-600 dark:text-amber-400"
                      : "text-emerald-600 dark:text-emerald-400"
                  }`}
                  aria-hidden="true"
                />
                <span
                  className={
                    item.response.refused
                      ? "text-amber-800 dark:text-amber-200"
                      : "text-emerald-800 dark:text-emerald-300"
                  }
                >
                  {item.response.refused
                    ? "Refused — not in match data"
                    : `Grounded · ${item.response.source}`}
                </span>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
