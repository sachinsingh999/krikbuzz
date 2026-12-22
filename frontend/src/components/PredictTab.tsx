import { useEffect, useState } from "react";
import { CheckCircle2, Lock, Target, Trophy } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { LeaderboardEntry, PredictionBucket, PredictionRecord, User } from "../types";

interface PredictTabProps {
  matchId: string;
  currentInnings: number;
  currentOver: number;
  oversLimit: number;
  user: User | null;
  token: string | null;
  predictions: PredictionRecord[];
  leaderboard?: LeaderboardEntry[];
  lastScored?: { over: number; innings: number; actualRuns: number; actualBucket: string } | null;
  onPredicted: (prediction: PredictionRecord) => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; range: string; label: string }> = [
  { value: "0-5", range: "0–5", label: "Tight over" },
  { value: "6-10", range: "6–10", label: "Steady over" },
  { value: "11+", range: "11+", label: "Big over" },
];

export function PredictTab({
  matchId,
  currentInnings,
  currentOver,
  oversLimit,
  user,
  token,
  predictions,
  leaderboard = [],
  lastScored = null,
  onPredicted,
  onRequireAuth,
}: PredictTabProps) {
  const nextOver = Math.min(oversLimit, currentOver + 1);
  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Clear stale feedback once the match advances to a new over/innings.
  useEffect(() => {
    setFeedback(null);
    setSelectedBucket(null);
  }, [currentInnings, nextOver]);

  const alreadyPredicted = predictions.find(
    (p) => p.innings === currentInnings && p.over === nextOver,
  );
  const noUpcomingOver = currentOver >= oversLimit;

  const scoredPicks = predictions.filter((p) => p.pointsAwarded !== null);
  const totalPoints = scoredPicks.reduce((sum, p) => sum + (p.pointsAwarded ?? 0), 0);
  const exactHits = scoredPicks.filter((p) => p.pointsAwarded === 10).length;
  const closeHits = scoredPicks.filter((p) => p.pointsAwarded === 3).length;
  const myEntry = user ? leaderboard.find((e) => e.userId === user.id) : null;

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
        text: `Locked ${bucket} runs for Inn ${currentInnings}, Over ${nextOver}.`,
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
      {/* 1. Predict Next Over Card */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h2 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              Over {nextOver} Prediction
            </h2>
            <span className="text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              · Inn {currentInnings}
            </span>
          </div>
          <span className="text-[10.5px] font-bold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            10 / 3 / 0 pts
          </span>
        </div>

        <div className="p-4">
          <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
            Predict total runs (including extras) before Over {nextOver} starts. Exact earns{" "}
            <strong className="text-[#111827] dark:text-[#F8FAFC]">10 pts</strong>, adjacent earns{" "}
            <strong className="text-[#111827] dark:text-[#F8FAFC]">3 pts</strong>.
          </p>

          {noUpcomingOver ? (
            <div className="mt-3.5 flex items-center gap-2 border-l-[3px] border-[#64748B] bg-[#EBEDF0] px-3.5 py-2.5 text-xs text-[#475569] dark:bg-[#21262D] dark:text-[#CBD5E1]">
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Final over underway. Next innings opens soon.</span>
            </div>
          ) : alreadyPredicted ? (
            <div className="mt-3.5 flex items-center justify-between border-l-[3px] border-[#15803D] bg-[#F0FDF4] px-3.5 py-3 text-xs dark:border-[#10B981] dark:bg-[#10B981]/10">
              <div className="flex items-center gap-2 text-[#14532D] dark:text-[#6EE7B7]">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D] dark:text-[#10B981]" />
                <span>
                  Picked <strong className="tabular-nums">{alreadyPredicted.bucket} runs</strong> for
                  Over {nextOver}
                </span>
              </div>
              <span className="text-[10.5px] font-extrabold uppercase tracking-wider text-[#15803D] dark:text-[#10B981]">
                Locked
              </span>
            </div>
          ) : (
            <div className="mt-3.5 grid grid-cols-3 gap-2">
              {BUCKETS.map((b) => {
                const isSubmittingThis = selectedBucket === b.value && submitting;
                return (
                  <button
                    key={b.value}
                    type="button"
                    disabled={submitting}
                    onClick={() => void submit(b.value)}
                    className={`rounded-none border px-2 py-3.5 text-center transition disabled:opacity-60 ${
                      isSubmittingThis
                        ? "border-[#DC2626] bg-[#DC2626] text-white dark:border-[#EF4444] dark:bg-[#EF4444]"
                        : "border-[#D5DAE0] bg-white text-[#111827] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:hover:border-[#EF4444] dark:hover:bg-[#EF4444]"
                    }`}
                  >
                    <div className="text-[16px] font-black leading-none tabular-nums">
                      {b.range}
                    </div>
                    <div className="mt-1 text-[10.5px] font-medium opacity-75">{b.label}</div>
                  </button>
                );
              })}
            </div>
          )}

          {!user && (
            <button
              type="button"
              onClick={onRequireAuth}
              className="mt-3 w-full rounded-none bg-[#DC2626] py-2.5 text-xs font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444] dark:hover:bg-[#DC2626]"
            >
              Sign in to lock predictions
            </button>
          )}

          {feedback && (
            <p
              role="status"
              className={`mt-3 border-l-[3px] px-3 py-2 text-xs font-medium ${
                feedback.type === "ok"
                  ? "border-[#15803D] bg-[#F0FDF4] text-[#14532D] dark:border-[#10B981] dark:bg-[#10B981]/10 dark:text-[#6EE7B7]"
                  : "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        {/* User summary strip */}
        {user && (
          <div className="grid grid-cols-4 divide-x divide-[#E2E8F0] border-t border-[#E2E8F0] bg-[#ECEFF3]/70 text-center dark:divide-[#30363D] dark:border-[#30363D] dark:bg-[#0D1117]/60">
            {[
              { label: "Rank", value: myEntry ? `#${myEntry.rank}` : "—" },
              { label: "Points", value: String(totalPoints) },
              { label: "Exact", value: String(exactHits) },
              { label: "Close", value: String(closeHits) },
            ].map((s) => (
              <div key={s.label} className="py-2">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  {s.label}
                </p>
                <p className="text-sm font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                  {s.value}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* 2. Your Predictions Table */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
          <h3 className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            Your Predictions
          </h3>
          {predictions.length > 0 && (
            <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {predictions.length} {predictions.length === 1 ? "pick" : "picks"}
            </span>
          )}
        </div>

        {!user ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            Sign in to track your over-by-over picks and points.
          </p>
        ) : predictions.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No predictions yet. Pick a bucket for Over {nextOver}.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
                <th className="py-2 pl-4 pr-2">Over</th>
                <th className="px-2 py-2">Pick</th>
                <th className="py-2 pl-2 pr-4 text-right">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              {predictions.slice(0, 12).map((p) => (
                <tr key={p.id}>
                  <td className="py-2.5 pl-4 pr-2 font-semibold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                    Inn {p.innings} · Ov {p.over}
                  </td>
                  <td className="px-2 py-2.5 font-bold tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                    {p.bucket} runs
                  </td>
                  <td className="py-2.5 pl-2 pr-4 text-right font-extrabold tabular-nums">
                    {p.pointsAwarded === null ? (
                      <span className="font-semibold text-[#64748B] dark:text-[#94A3B8]">
                        Pending
                      </span>
                    ) : p.pointsAwarded === 10 ? (
                      <span className="text-[#15803D] dark:text-[#10B981]">+10 pts</span>
                    ) : p.pointsAwarded === 3 ? (
                      <span className="text-[#92400E] dark:text-[#F59E0B]">+3 pts</span>
                    ) : (
                      <span className="text-[#64748B] dark:text-[#94A3B8]">0 pts</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      {/* 3. Embedded Live Leaderboard */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <Trophy className="h-3.5 w-3.5 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h3 className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              Match Leaderboard
            </h3>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {leaderboard.length} {leaderboard.length === 1 ? "fan" : "fans"}
          </span>
        </div>

        {lastScored && (
          <div className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 px-4 py-2 text-[11px] text-[#475569] dark:border-[#30363D] dark:bg-[#0D1117]/60 dark:text-[#CBD5E1]">
            Last scored: <strong>Inn {lastScored.innings}, Ov {lastScored.over}</strong> —{" "}
            <strong className="tabular-nums text-[#111827] dark:text-[#F8FAFC]">
              {lastScored.actualRuns} runs ({lastScored.actualBucket})
            </strong>
          </div>
        )}

        {leaderboard.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No scored predictions in this match yet.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/40 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/40 dark:text-[#94A3B8]">
                <th className="w-10 py-2 pl-4 pr-1">#</th>
                <th className="px-2 py-2">Fan</th>
                <th className="px-2 py-2 text-right">Exact</th>
                <th className="px-2 py-2 text-right">Close</th>
                <th className="py-2 pl-2 pr-4 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              {leaderboard.slice(0, 8).map((entry) => {
                const isMe = entry.userId === user?.id;
                return (
                  <tr
                    key={entry.userId}
                    className={
                      isMe
                        ? "border-l-[3px] border-l-[#DC2626] bg-[#FEF2F2]/70 dark:border-l-[#EF4444] dark:bg-[#EF4444]/10"
                        : ""
                    }
                  >
                    <td className="py-2.5 pl-4 pr-1 font-black tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      {entry.rank}
                    </td>
                    <td className="px-2 py-2.5 font-semibold text-[#111827] dark:text-[#F8FAFC]">
                      {entry.name}
                      {isMe && (
                        <span className="ml-1.5 text-[10px] font-bold uppercase text-[#DC2626] dark:text-[#EF4444]">
                          You
                        </span>
                      )}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                      {entry.exactHits}
                    </td>
                    <td className="px-2 py-2.5 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                      {entry.adjacentHits}
                    </td>
                    <td className="py-2.5 pl-2 pr-4 text-right font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                      {entry.totalPoints}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
