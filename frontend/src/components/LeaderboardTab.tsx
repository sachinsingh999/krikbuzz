import { Trophy } from "lucide-react";
import type { LeaderboardEntry } from "../types";

interface LeaderboardTabProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
  lastScored?: { over: number; innings: number; actualRuns: number; actualBucket: string } | null;
}

export function LeaderboardTab({
  entries,
  currentUserId,
  lastScored,
}: LeaderboardTabProps) {
  return (
    <div className="mx-auto max-w-2xl space-y-2.5">
      {lastScored && (
        <div className="editorial-card border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-900">
          Scored <strong>Inn {lastScored.innings}, Over {lastScored.over}</strong>:{" "}
          <span className="tabular-nums font-bold">{lastScored.actualRuns} runs</span>{" "}
          <span className="rounded bg-emerald-200/70 px-1.5 py-0.5 text-[10px] font-bold">
            {lastScored.actualBucket}
          </span>
        </div>
      )}

      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-slate-800 dark:text-slate-200" aria-hidden="true" />
            <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">Live Leaderboard</h2>
          </div>
          <span className="rounded bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            {entries.length} fans
          </span>
        </div>

        {entries.length === 0 ? (
          <div className="p-10 text-center">
            <Trophy className="mx-auto h-7 w-7 text-slate-300" aria-hidden="true" />
            <p className="mt-2 text-sm font-semibold text-slate-700">No scores yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Make a prediction on the Predict tab — points update right after each over.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100 dark:divide-slate-800" aria-label="Match leaderboard">
            {entries.map((entry) => {
              const isMe = entry.userId === currentUserId;
              return (
                <li
                  key={entry.userId}
                  className={`flex items-center justify-between px-4 py-3 ${
                    isMe ? "bg-emerald-50/70 dark:bg-emerald-500/10" : "hover:bg-slate-50/60 dark:hover:bg-slate-800/40"
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-7 w-7 items-center justify-center rounded-sm text-xs font-bold tabular-nums ${
                        entry.rank === 1
                          ? "bg-[#EF4444] text-white"
                          : entry.rank === 2
                            ? "bg-slate-200 text-slate-900 dark:bg-[#21262D] dark:text-[#F8FAFC] dark:border dark:border-[#30363D]"
                            : entry.rank === 3
                              ? "bg-[#F59E0B]/20 text-[#B45309] dark:text-[#F59E0B]"
                              : "bg-slate-100 text-slate-600 dark:bg-[#21262D] dark:text-[#94A3B8]"
                      }`}
                    >
                      {entry.rank}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                        {entry.name}
                        {isMe && (
                          <span className="ml-1.5 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200">
                            YOU
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                        {entry.exactHits} exact · {entry.adjacentHits} close · {entry.scoredCount}{" "}
                        scored
                      </p>
                    </div>
                  </div>
                  <span className="text-base font-extrabold tabular-nums text-slate-900 dark:text-slate-100">
                    {entry.totalPoints}
                    <span className="ml-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400">pts</span>
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
