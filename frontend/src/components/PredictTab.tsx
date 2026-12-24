import { useCallback, useEffect, useState } from "react";
import { Flame, Lock, Target, Trophy } from "lucide-react";
import { api, ApiError } from "../api/client";
import type {
  DynamicLeaderboardEntry,
  DynamicPredictionDifficulty,
  DynamicPredictionView,
  LeaderboardEntry,
  LeaderboardScope,
  PredictionBucket,
  PredictionRecord,
  User,
  UserPredictionStatsView,
} from "../types";

interface PredictTabProps {
  matchId: string;
  loopCount?: number;
  currentInnings: number;
  currentOver: number;
  oversLimit: number;
  user: User | null;
  token: string | null;
  predictions: PredictionRecord[];
  leaderboard?: LeaderboardEntry[];
  lastScored?: { over: number; innings: number; actualRuns: number; actualBucket: string } | null;
  refreshTick?: number;
  onPredicted: (prediction: PredictionRecord) => void;
  onRequireAuth: () => void;
}

const BUCKETS: Array<{ value: PredictionBucket; range: string; label: string }> = [
  { value: "0-5", range: "0–5", label: "Tight over" },
  { value: "6-10", range: "6–10", label: "Steady over" },
  { value: "11+", range: "11+", label: "Big over" },
];

const DIFF_STYLE: Record<DynamicPredictionDifficulty, string> = {
  easy: "text-[#15803D] dark:text-[#10B981]",
  medium: "text-[#1D4ED8] dark:text-[#60A5FA]",
  hard: "text-[#92400E] dark:text-[#F59E0B]",
  expert: "text-[#DC2626] dark:text-[#EF4444]",
};

const SCOPES: Array<{ id: LeaderboardScope; label: string }> = [
  { id: "match", label: "Match" },
  { id: "daily", label: "Daily" },
  { id: "weekly", label: "Weekly" },
  { id: "monthly", label: "Monthly" },
  { id: "global", label: "Global" },
];

export function PredictTab({
  matchId,
  loopCount,
  currentInnings,
  currentOver,
  oversLimit,
  user,
  token,
  predictions,
  leaderboard = [],
  lastScored = null,
  refreshTick = 0,
  onPredicted,
  onRequireAuth,
}: PredictTabProps) {
  const nextOver = Math.min(oversLimit, currentOver + 1);
  const [dynActive, setDynActive] = useState<DynamicPredictionView[]>([]);
  const [dynRecent, setDynRecent] = useState<DynamicPredictionView[]>([]);
  const [dynStats, setDynStats] = useState<UserPredictionStatsView | null>(null);
  const [dynMatchStatus, setDynMatchStatus] = useState<string>("live");
  const [dynLoading, setDynLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [pendingOption, setPendingOption] = useState<{ id: string; optionKey: string } | null>(null);
  const [dynMsg, setDynMsg] = useState<{ id: string; type: "ok" | "err"; text: string } | null>(null);

  const [scope, setScope] = useState<LeaderboardScope>("match");
  const [scopeBoard, setScopeBoard] = useState<DynamicLeaderboardEntry[]>([]);

  const [selectedBucket, setSelectedBucket] = useState<PredictionBucket | null>(null);
  const [submittingClassic, setSubmittingClassic] = useState(false);
  const [classicFeedback, setClassicFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const loadDynamic = useCallback(async () => {
    try {
      const res = await api.getDynamicPredictions(matchId, token);
      setDynActive(res.active.slice(0, 2));
      setDynRecent(res.recentSettled);
      setDynStats(res.stats);
      setDynMatchStatus(res.matchStatus);
    } catch {
      // Keep existing view on transient network blips
    } finally {
      setDynLoading(false);
    }
  }, [matchId, token]);

  const loadScopeLeaderboard = useCallback(async () => {
    try {
      const res = await api.getDynamicLeaderboards(matchId, scope);
      setScopeBoard(res.leaderboard);
    } catch {
      setScopeBoard([]);
    }
  }, [matchId, scope]);

  useEffect(() => {
    void loadDynamic();
  }, [loadDynamic, currentInnings, currentOver, refreshTick]);

  useEffect(() => {
    void loadScopeLeaderboard();
  }, [loadScopeLeaderboard, refreshTick]);

  useEffect(() => {
    setClassicFeedback(null);
    setSelectedBucket(null);
  }, [currentInnings, nextOver]);

  const submitDynamic = async (pred: DynamicPredictionView, optionKey: string) => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSubmittingId(pred.id);
    setPendingOption({ id: pred.id, optionKey });
    setDynMsg(null);
    try {
      const res = await api.submitDynamicPrediction(matchId, pred.id, optionKey, token);
      const confirmedPick = res.prediction.userPick ?? {
        selectedOptionKey: optionKey,
        status: "submitted" as const,
        pointsAwarded: 0,
        submittedAt: new Date().toISOString(),
      };
      setDynActive((prev) =>
        prev.map((p) => (p.id === pred.id ? { ...res.prediction, userPick: confirmedPick } : p)),
      );
      setDynMsg({
        id: pred.id,
        type: "ok",
        text:
          dynMatchStatus === "paused"
            ? "Pick saved — will settle once match resumes."
            : "Prediction locked on server.",
      });
    } catch (err) {
      setDynMsg({
        id: pred.id,
        type: "err",
        text: err instanceof ApiError ? err.message : "Could not submit prediction",
      });
      void loadDynamic();
    } finally {
      setSubmittingId(null);
      setPendingOption(null);
    }
  };

  const submitClassic = async (bucket: PredictionBucket) => {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setSelectedBucket(bucket);
    setClassicFeedback(null);
    setSubmittingClassic(true);
    try {
      const res = await api.submitPrediction(
        matchId,
        { innings: currentInnings, over: nextOver, bucket },
        token,
      );
      onPredicted(res.prediction);
      setClassicFeedback({
        type: "ok",
        text: `Locked ${bucket} runs for Inn ${currentInnings}, Over ${nextOver}.`,
      });
    } catch (err) {
      setClassicFeedback({
        type: "err",
        text: err instanceof ApiError ? err.message : "Could not submit prediction",
      });
    } finally {
      setSubmittingClassic(false);
    }
  };

  const alreadyPredictedClassic = predictions.find(
    (p) =>
      p.innings === currentInnings &&
      p.over === nextOver &&
      (!loopCount || !p.loopCount || p.loopCount === loopCount),
  );
  const noUpcomingOver = currentOver >= oversLimit;

  return (
    <div className="space-y-0 divide-y divide-[#D5DAE0] dark:divide-[#30363D] sm:space-y-1.5 sm:divide-y-0">
      {dynMatchStatus === "paused" && (
        <div
          role="status"
          className="editorial-card flex items-center gap-2 border-l-[3px] border-[#F59E0B] px-3.5 py-2 text-[11.5px] font-medium text-[#92400E] dark:text-[#FCD34D] sm:px-4"
        >
          <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>
            Match is temporarily paused — your picks are saved and will lock &amp; settle automatically when play resumes.
          </span>
        </div>
      )}

      {/* 1. User Prediction Stats Strip */}
      {user && dynStats && (
        <section className="editorial-card grid grid-cols-4 divide-x divide-[#E2E8F0] text-center dark:divide-[#30363D]">
          {[
            { label: "Points", value: String(dynStats.totalPoints) },
            { label: "Accuracy", value: `${dynStats.accuracyPct.toFixed(0)}%` },
            { label: "Streak", value: String(dynStats.currentStreak), flame: dynStats.currentStreak >= 2 },
            { label: "Best", value: String(dynStats.longestStreak) },
          ].map((s) => (
            <div key={s.label} className="py-2.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                {s.label}
              </p>
              <p className="mt-0.5 flex items-center justify-center gap-0.5 text-sm font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                {s.flame && <Flame className="h-3.5 w-3.5 text-[#DC2626] dark:text-[#EF4444]" />}
                {s.value}
              </p>
            </div>
          ))}
        </section>
      )}

      {/* 2. Personalized Dynamic Predictions (3–5 Active Context-Aware Picks) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
          <div className="flex items-center gap-2">
            <Target className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h2 className="text-[13.5px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              For You · Live Predictions
            </h2>
          </div>
          <span className="text-[10.5px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {dynActive.length} open
          </span>
        </div>

        {dynLoading && dynActive.length === 0 ? (
          <div className="space-y-2 p-4">
            <div className="h-20 animate-pulse bg-slate-200/70 dark:bg-slate-800/70" />
            <div className="h-20 animate-pulse bg-slate-200/70 dark:bg-slate-800/70" />
          </div>
        ) : dynActive.length === 0 ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No open dynamic predictions right now. New context-aware questions open automatically as play continues.
          </p>
        ) : (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {dynActive.map((pred) => {
              const userChoice = pred.userPick?.selectedOptionKey ?? null;
              const isBusy = submittingId === pred.id;
              const msg = dynMsg?.id === pred.id ? dynMsg : null;

              return (
                <div key={pred.id} className="px-3.5 py-3 sm:px-4">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-wider">
                    <span className="text-[#64748B] dark:text-[#94A3B8]">
                      {pred.category}
                      {pred.lockOver !== null && ` · Locks Ov ${pred.lockOver}`}
                    </span>
                    <span className={`tabular-nums ${DIFF_STYLE[pred.difficulty]}`}>
                      {pred.difficulty} · +{pred.rewardPoints} pts
                    </span>
                  </div>

                  <p className="mt-1 text-[13px] font-bold leading-snug text-[#111827] dark:text-[#F8FAFC]">
                    {pred.questionText}
                  </p>

                  <div
                    className={`mt-2.5 grid gap-1.5 ${
                      pred.options.length === 2 ? "grid-cols-2" : "grid-cols-3"
                    }`}
                  >
                    {pred.options.map((opt) => {
                      const isPending =
                        pendingOption?.id === pred.id && pendingOption.optionKey === opt.optionKey;
                      const picked = userChoice === opt.optionKey;
                      return (
                        <button
                          key={opt.optionKey}
                          type="button"
                          disabled={Boolean(userChoice) || isBusy || pred.status !== "open"}
                          onClick={() => void submitDynamic(pred, opt.optionKey)}
                          className={`inline-flex items-center justify-center gap-1 rounded-none border px-2 py-2 text-[11.5px] font-semibold leading-tight transition disabled:cursor-default ${
                            picked || isPending
                              ? "border-[#15803D] bg-[#15803D] text-white dark:border-[#10B981] dark:bg-[#10B981] dark:text-[#0D1117]"
                              : userChoice
                                ? "border-[#E2E8F0] bg-[#F8FAFC] text-[#94A3B8] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#64748B]"
                                : "border-[#D5DAE0] bg-white text-[#111827] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC] dark:hover:border-[#EF4444] dark:hover:bg-[#EF4444]"
                          }`}
                        >
                          {picked && <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />}
                          <span>{isPending ? "Saving..." : opt.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {userChoice && (
                    <p className="mt-1.5 flex items-center gap-1 text-[10.5px] font-semibold text-[#15803D] dark:text-[#10B981]">
                      <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />{" "}
                      {dynMatchStatus === "paused"
                        ? "Locked · settles when play resumes"
                        : "Locked in · Auto-settles on official data"}
                    </p>
                  )}

                  {msg && msg.type === "err" && (
                    <p className="mt-1.5 text-[11px] font-medium text-[#DC2626] dark:text-[#FCA5A5]">
                      {msg.text}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {!user && (
          <div className="border-t border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
            <button
              type="button"
              onClick={onRequireAuth}
              className="w-full rounded-none bg-[#DC2626] py-2 text-xs font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
            >
              Sign in to lock personalized picks &amp; earn points
            </button>
          </div>
        )}
      </section>

      {/* 3. Recent Results (ONLY predictions the user actually answered) */}
      {(() => {
        const activeIdSet = new Set(dynActive.map((a) => a.id));
        const playedRecent = dynRecent.filter(
          (item) =>
            !activeIdSet.has(item.id) &&
            item.userPick &&
            (item.userPick.status === "won" ||
              item.userPick.status === "lost" ||
              item.userPick.status === "submitted"),
        );
        if (playedRecent.length === 0) return null;
        return (
          <section className="editorial-card overflow-hidden">
            <div className="border-b border-[#E2E8F0] px-3.5 py-2 dark:border-[#30363D] sm:px-4">
              <h3 className="text-[12px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                Recent Results
              </h3>
            </div>
            <ul className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#30363D]">
              {playedRecent.slice(0, 6).map((item) => {
                const status = item.userPick!.status;
                const pickedOpt = item.options.find(
                  (o) => o.optionKey === item.userPick?.selectedOptionKey,
                );
                return (
                  <li key={item.id} className="flex items-start justify-between gap-3 px-3.5 py-2.5 sm:px-4">
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#111827] dark:text-[#F8FAFC]">
                        {item.questionText}
                      </p>
                      <p className="mt-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                        {pickedOpt ? `Your pick: ${pickedOpt.label}` : ""}
                        {pickedOpt && item.resultDetail ? " · " : ""}
                        {item.resultDetail ?? (status === "submitted" ? "Waiting for result" : "")}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 text-[11px] font-extrabold uppercase tabular-nums ${
                        status === "won"
                          ? "text-[#15803D] dark:text-[#10B981]"
                          : status === "lost"
                            ? "text-[#DC2626] dark:text-[#EF4444]"
                            : "text-[#64748B] dark:text-[#94A3B8]"
                      }`}
                    >
                      {status === "won"
                        ? `+${item.userPick?.pointsAwarded ?? item.rewardPoints}`
                        : status === "lost"
                          ? "0 pts"
                          : "Pending"}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })()}

      {/* 4. Classic Quick Next-Over Bucket Pick (preserves existing API & leaderboard) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2 dark:border-[#30363D] sm:px-4">
          <span className="text-[12px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            Quick Over {nextOver} Bucket · Inn {currentInnings}
          </span>
          <span className="text-[10.5px] font-semibold tabular-nums text-[#64748B]">
            10 / 3 / 0
          </span>
        </div>
        <div className="p-3.5 sm:px-4">
          {noUpcomingOver ? (
            <p className="flex items-center gap-1.5 text-xs text-[#64748B]">
              <Lock className="h-3.5 w-3.5" /> Final over underway.
            </p>
          ) : alreadyPredictedClassic ? (
            <p className="flex items-center gap-1.5 text-xs font-semibold text-[#15803D] dark:text-[#10B981]">
              <Lock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Locked {alreadyPredictedClassic.bucket} runs for Over {nextOver}.</span>
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-1.5">
              {BUCKETS.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  disabled={submittingClassic}
                  onClick={() => void submitClassic(b.value)}
                  className={`rounded-none border px-2 py-2 text-center transition ${
                    selectedBucket === b.value && submittingClassic
                      ? "border-[#DC2626] bg-[#DC2626] text-white"
                      : "border-[#D5DAE0] bg-white text-[#111827] hover:border-[#DC2626] hover:bg-[#DC2626] hover:text-white dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC]"
                  }`}
                >
                  <div className="text-xs font-black tabular-nums">
                    {selectedBucket === b.value && submittingClassic ? "Saving..." : b.range}
                  </div>
                  <div className="text-[10px] opacity-75">{b.label}</div>
                </button>
              ))}
            </div>
          )}
          {classicFeedback && (
            <p
              className={`mt-2 text-[11px] font-medium ${
                classicFeedback.type === "ok"
                  ? "text-[#15803D] dark:text-[#10B981]"
                  : "text-[#DC2626] dark:text-[#FCA5A5]"
              }`}
            >
              {classicFeedback.text}
            </p>
          )}
        </div>
      </section>

      {/* 5. Multi-Scope Leaderboards (Match · Daily · Weekly · Monthly · Global) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
          <div className="flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h3 className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              Prediction Rankings
            </h3>
          </div>
          <div className="flex items-center gap-1 overflow-x-auto">
            {SCOPES.map((sc) => (
              <button
                key={sc.id}
                type="button"
                onClick={() => setScope(sc.id)}
                className={`shrink-0 rounded-none px-2 py-0.5 text-[10.5px] font-bold transition ${
                  scope === sc.id
                    ? "bg-[#DC2626] text-white dark:bg-[#EF4444]"
                    : "text-[#64748B] hover:bg-[#E2E8F0]/70 dark:text-[#94A3B8] dark:hover:bg-[#21262D]"
                }`}
              >
                {sc.label}
              </button>
            ))}
          </div>
        </div>

        {lastScored && scope === "match" && (
          <div className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 px-3.5 py-1.5 text-[11px] text-[#475569] dark:border-[#30363D] dark:bg-[#0D1117]/60 dark:text-[#CBD5E1] sm:px-4">
            Last over: <strong>Inn {lastScored.innings}, Ov {lastScored.over}</strong> —{" "}
            <strong className="tabular-nums">{lastScored.actualRuns} runs ({lastScored.actualBucket})</strong>
          </div>
        )}

        {scopeBoard.length === 0 && (scope !== "match" || leaderboard.length === 0) ? (
          <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
            No settled rankings for this window yet. Lock a pick above to climb the board.
          </p>
        ) : (
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/40 text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/40 dark:text-[#94A3B8]">
                <th className="w-9 py-2 pl-3.5 pr-1">#</th>
                <th className="px-2 py-2">Fan</th>
                <th className="px-2 py-2 text-right">Acc</th>
                <th className="px-2 py-2 text-right">Streak</th>
                <th className="py-2 pl-2 pr-3.5 text-right">Pts</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              {scopeBoard.length > 0
                ? scopeBoard.slice(0, 10).map((entry) => {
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
                        <td className="py-2 pl-3.5 pr-1 font-black tabular-nums text-[#64748B]">
                          {entry.rank}
                        </td>
                        <td className="px-2 py-2 font-semibold text-[#111827] dark:text-[#F8FAFC]">
                          {entry.name}
                          {isMe && (
                            <span className="ml-1 text-[9.5px] font-bold uppercase text-[#DC2626]">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                          {entry.accuracyPct.toFixed(0)}%
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                          {entry.currentStreak}
                        </td>
                        <td className="py-2 pl-2 pr-3.5 text-right font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                          {entry.totalPoints}
                        </td>
                      </tr>
                    );
                  })
                : leaderboard.slice(0, 10).map((entry) => {
                    const isMe = entry.userId === user?.id;
                    return (
                      <tr key={entry.userId}>
                        <td className="py-2 pl-3.5 pr-1 font-black tabular-nums text-[#64748B]">
                          {entry.rank}
                        </td>
                        <td className="px-2 py-2 font-semibold text-[#111827] dark:text-[#F8FAFC]">
                          {entry.name}
                          {isMe && (
                            <span className="ml-1 text-[9.5px] font-bold uppercase text-[#DC2626]">
                              You
                            </span>
                          )}
                        </td>
                        <td className="px-2 py-2 text-right tabular-nums text-[#475569]">—</td>
                        <td className="px-2 py-2 text-right tabular-nums text-[#475569]">—</td>
                        <td className="py-2 pl-2 pr-3.5 text-right font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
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
