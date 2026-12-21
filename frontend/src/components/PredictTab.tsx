import { useState } from "react";
import { CheckCircle2, Lock, Target } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { PredictionBucket, PredictionRecord, User } from "../types";

interface PredictTabProps {
  matchId: string;
  currentInnings: number;
  currentOver: number;
  oversLimit: number;
  user: User | null;
  token: string | null;
  predictions: PredictionRecord[];
  onPredicted: (prediction: PredictionRecord) => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; label: string; hint: string }> = [
  { value: "0-5", label: "0–5 runs", hint: "Tight over / wicket" },
  { value: "6-10", label: "6–10 runs", hint: "Steady scoring" },
  { value: "11+", label: "11+ runs", hint: "Big hitting over" },
];

export function PredictTab({
  matchId,
  currentInnings,
  currentOver,
  oversLimit,
  user,
  token,
  predictions,
  onPredicted,
  onRequireAuth,
}: PredictTabProps) {
  const nextOver = Math.min(oversLimit, currentOver + 1);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const alreadyPredicted = predictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver,
  );
  const noUpcomingOver = currentOver >= oversLimit;

  const submit = async (bucket: PredictionBucket) => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSelectedBucket(bucket);
    setFeedback(null);
    setSubmitting(true);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: nextOver, bucket },
        token,
      );
      onPredicted(res.prediction);
      setFeedback({
        type: "ok",
        text: `Locked in ${bucket} runs for Innings ${currentInnings}, Over ${nextOver}.`,
      });
    } catch (err) {
      setFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Could not submit prediction",
      });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-2.5">
      <section className="editorial-card p-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-slate-800 dark:text-slate-200" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
              Predict Over {nextOver} · Innings {currentInnings}
            </h2>
          </div>
          <span className="rounded bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            10 / 3 / 0 pts
          </span>
        </div>

        <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
          Pick the runs bucket before Over {nextOver} starts. Exact bucket earns{" "}
          <strong className="text-slate-900 dark:text-slate-100">10 pts</strong>, adjacent earns{" "}
          <strong className="text-slate-900 dark:text-slate-100">3 pts</strong>.
        </p>

        {noUpcomingOver ? (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-100 p-3 text-xs text-slate-600">
            <Lock className="h-4 w-4" />
            <span>Final over of the innings is underway. Next innings opens soon.</span>
          </div>
        ) : alreadyPredicted ? (
          <div className="mt-4 flex items-center justify-between rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <div className="flex items-center gap-2 text-xs text-emerald-900">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              <span>
                You picked <strong>{alreadyPredicted.bucket}</strong> runs
              </span>
            </div>
            <span className="text-[11px] font-bold text-emerald-700">Locked in</span>
          </div>
        ) : (
          <div className="mt-4 grid grid-cols-3 gap-2.5">
            {BUCKETS.map((b) => (
              <button
                key={b.value}
                type="button"
                disabled={submitting}
                onClick={() => void submit(b.value)}
                className={`rounded border p-4 text-center transition disabled:opacity-60 ${
                  selectedBucket === b.value && submitting
                    ? "border-[#EF4444] bg-[#EF4444] text-white"
                    : "border-slate-200 bg-[#fafbfc] text-slate-900 hover:border-slate-900 hover:bg-slate-900 hover:text-white dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC] dark:hover:border-[#EF4444] dark:hover:bg-[#EF4444] dark:hover:text-white"
                }`}
              >
                <div className="text-sm font-bold">{b.label}</div>
                <div className="mt-0.5 text-[10.5px] opacity-70">{b.hint}</div>
              </button>
            ))}
          </div>
        )}

        {!user && (
          <button
            type="button"
            onClick={onRequireAuth}
            className="mt-3 w-full rounded bg-[#EF4444] py-2.5 text-xs font-semibold text-white transition hover:bg-[#DC2626]"
          >
            Sign in to save your prediction
          </button>
        )}

        {feedback && (
          <p
            role="status"
            className={`mt-3 rounded-xl px-3 py-2 text-xs font-medium ${
              feedback.type === "ok"
                ? "bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200"
                : "bg-red-50 text-red-700 ring-1 ring-red-200"
            }`}
          >
            {feedback.text}
          </p>
        )}
      </section>

      <section className="editorial-card p-4">
        <h3 className="mb-3 text-[15px] font-bold text-slate-900 dark:text-slate-100">Your Predictions</h3>
        {!user ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            Sign in to track your over-by-over picks and points.
          </p>
        ) : predictions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-500">
            No predictions yet. Pick a bucket for Over {nextOver}.
          </p>
        ) : (
          <ul className="space-y-2">
            {predictions.map((p) => (
              <li
                key={p.id}
                className="flex items-center justify-between rounded border border-slate-200/80 bg-[#fafbfc] px-3.5 py-2.5 text-xs dark:border-slate-800 dark:bg-[#0f141a]"
              >
                <div>
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    Inn {p.innings} · Over {p.over}
                  </span>
                  <span className="ml-2 rounded bg-slate-200/80 px-1.5 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    {p.bucket}
                  </span>
                </div>
                {p.pointsAwarded === null ? (
                  <span className="text-slate-500">Pending</span>
                ) : (
                  <span
                    className={`font-bold tabular-nums ${
                      p.pointsAwarded === 10
                        ? "text-emerald-700"
                        : p.pointsAwarded === 3
                          ? "text-amber-700"
                          : "text-slate-400"
                    }`}
                  >
                    +{p.pointsAwarded} pts
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
