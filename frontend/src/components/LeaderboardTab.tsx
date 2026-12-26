import { useEffect, useState } from "react";
import { Trophy } from "lucide-react";
import { api } from "../api/client";
import type {
  DynamicLeaderboardEntry,
  LeaderboardEntry,
  LeaderboardScope,
} from "../types";

interface LeaderboardTabProps {
  matchId?: string;
  entries: LeaderboardEntry[];
  currentUserId?: string;
  lastScored?: { over: number; innings: number; actualRuns: number; actualBucket: string } | null;
  refreshTick?: number;
}

const SCOPES: Array<{ id: LeaderboardScope; label: string }> = [
  { id: "global", label: "Overall" },
  { id: "match", label: "This Match" },
  { id: "daily", label: "Today" },
  { id: "weekly", label: "Week" },
  { id: "monthly", label: "Month" },
];

export function LeaderboardTab({
  matchId = "demo",
  entries,
  currentUserId,
  lastScored,
  refreshTick = 0,
}: LeaderboardTabProps) {
  const [scope, setScope] = useState<LeaderboardScope>("global");
  const [dynEntries, setDynEntries] = useState<DynamicLeaderboardEntry[]>([]);
  const [dynLoading, setDynLoading] = useState<boolean>(true);
  const [dynError, setDynError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setDynLoading(true);
    setDynError(null);
    api
      .getDynamicLeaderboards(matchId, scope)
      .then((res) => {
        if (active) setDynEntries(res.leaderboard ?? []);
      })
      .catch((err) => {
        if (active) setDynError(err instanceof Error ? err.message : "Failed to load rankings");
      })
      .finally(() => {
        if (active) setDynLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId, scope, refreshTick]);

  return (
    <div className="space-y-2.5">
      {lastScored && (
        <div className="editorial-card border-l-[3px] border-[#15803D] px-4 py-2.5 text-xs text-[#111827] dark:border-[#10B981] dark:text-[#F8FAFC]">
          Last scored:{" "}
          <strong>
            Inn {lastScored.innings}, Over {lastScored.over}
          </strong>{" "}
          —{" "}
          <span className="font-bold tabular-nums">{lastScored.actualRuns} runs</span>{" "}
          <span className="font-semibold text-[#15803D] dark:text-[#10B981]">
            ({lastScored.actualBucket})
          </span>
        </div>
      )}

      {/* Prediction Engine Leaderboard (Overall / This Match / Today / Week / Month) */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h2 className="text-[14.5px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              Fan Ranks
            </h2>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {dynLoading ? "—" : `${dynEntries.length} ${dynEntries.length === 1 ? "fan" : "fans"}`}
          </span>
        </div>

        {/* Scope Filter Strip */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] px-3 dark:border-[#30363D]">
          {SCOPES.map((s) => {
            const active = scope === s.id;
            return (
              <button
                key={s.id}
                type="button"
                onClick={() => setScope(s.id)}
                className={`shrink-0 whitespace-nowrap border-b-[3px] px-2.5 py-2 text-[11.5px] font-bold transition ${
                  active
                    ? "border-[#DC2626] text-[#DC2626] dark:border-[#EF4444] dark:text-[#EF4444]"
                    : "border-transparent text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>

        {dynLoading && dynEntries.length === 0 ? (
          <div className="space-y-2 p-4" aria-busy="true">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="skeleton-shimmer h-9 w-full" />
            ))}
          </div>
        ) : dynError ? (
          <div className="p-8 text-center text-xs font-medium text-[#DC2626] dark:text-[#EF4444]">
            {dynError}
          </div>
        ) : dynEntries.length === 0 ? (
          <div className="p-10 text-center">
            <Trophy
              className="mx-auto h-7 w-7 text-[#94A3B8] dark:text-[#64748B]"
              aria-hidden="true"
            />
            <p className="mt-2 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
              {scope === "match" ? "No scored picks in this match yet" : "No scores yet"}
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              Make a prediction on the Predict tab — rankings update live as questions settle.
            </p>
            {scope !== "global" && (
              <button
                type="button"
                onClick={() => setScope("global")}
                className="mt-3 bg-[#DC2626] px-3.5 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
              >
                View Overall Rankings
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" aria-label="Prediction leaderboard">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/60 dark:text-[#94A3B8]">
                  <th className="w-12 py-2.5 pl-4 pr-2">Rank</th>
                  <th className="px-2 py-2.5">Fan</th>
                  <th className="px-2 py-2.5 text-right">Won</th>
                  <th className="px-2 py-2.5 text-right">Lost</th>
                  <th className="px-2 py-2.5 text-right">Acc</th>
                  <th className="py-2.5 pl-2 pr-4 text-right">Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {dynEntries.map((entry) => {
                  const isMe = entry.userId === currentUserId;
                  return (
                    <tr
                      key={entry.userId}
                      className={
                        isMe
                          ? "border-l-[3px] border-l-[#DC2626] bg-[#FEF2F2]/75 dark:border-l-[#EF4444] dark:bg-[#EF4444]/10"
                          : "hover:bg-[#EBEDF0]/70 dark:hover:bg-[#21262D]/60"
                      }
                    >
                      <td className="py-3 pl-4 pr-2">
                        <span
                          className={`inline-flex h-6 w-6 items-center justify-center text-[11px] font-black tabular-nums ${
                            entry.rank === 1
                              ? "bg-[#DC2626] text-white dark:bg-[#EF4444]"
                              : entry.rank === 2
                                ? "bg-[#111827] text-white dark:bg-[#30363D]"
                                : entry.rank === 3
                                  ? "bg-[#92400E]/15 text-[#92400E] dark:bg-[#F59E0B]/20 dark:text-[#FCD34D]"
                                  : "text-[#64748B] dark:text-[#94A3B8]"
                          }`}
                        >
                          {entry.rank}
                        </span>
                      </td>
                      <td className="px-2 py-3 font-bold text-[#111827] dark:text-[#F8FAFC]">
                        <span>{entry.name}</span>
                        {isMe && (
                          <span className="ml-1.5 text-[10px] font-extrabold uppercase tracking-wide text-[#DC2626] dark:text-[#EF4444]">
                            You
                          </span>
                        )}
                        {entry.currentStreak >= 2 && (
                          <span className="ml-1.5 text-[10px] font-bold tabular-nums text-[#15803D] dark:text-[#10B981]">
                            {entry.currentStreak}W
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums text-[#15803D] dark:text-[#10B981]">
                        {entry.correctCount}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {entry.incorrectCount}
                      </td>
                      <td className="px-2 py-3 text-right tabular-nums text-[#475569] dark:text-[#CBD5E1]">
                        {entry.accuracyPct.toFixed(0)}%
                      </td>
                      <td className="py-3 pl-2 pr-4 text-right text-sm font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {entry.totalPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Classic Over-Bucket Ranks (shown when fans have scored picks in this match) */}
      {entries.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Over-Bucket Picks (This Match)
            </h3>
            <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {entries.length} {entries.length === 1 ? "fan" : "fans"}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs" aria-label="Over bucket leaderboard">
              <thead>
                <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/60 dark:text-[#94A3B8]">
                  <th className="w-12 py-2 pl-4 pr-2">Rank</th>
                  <th className="px-2 py-2">Fan</th>
                  <th className="px-2 py-2 text-right">Exact</th>
                  <th className="px-2 py-2 text-right">Close</th>
                  <th className="py-2 pl-2 pr-4 text-right">Pts</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {entries.map((entry) => {
                  const isMe = entry.userId === currentUserId;
                  return (
                    <tr
                      key={entry.userId}
                      className={
                        isMe
                          ? "border-l-[3px] border-l-[#DC2626] bg-[#FEF2F2]/75 dark:border-l-[#EF4444] dark:bg-[#EF4444]/10"
                          : ""
                      }
                    >
                      <td className="py-2.5 pl-4 pr-2 font-black tabular-nums text-[#64748B]">
                        {entry.rank}
                      </td>
                      <td className="px-2 py-2.5 font-bold text-[#111827] dark:text-[#F8FAFC]">
                        {entry.name}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-[#15803D] dark:text-[#10B981]">
                        {entry.exactHits}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-[#92400E] dark:text-[#F59E0B]">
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
          </div>
        </section>
      )}
    </div>
  );
}
