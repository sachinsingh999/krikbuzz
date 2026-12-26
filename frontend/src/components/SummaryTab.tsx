import { ClipboardList, Sparkles } from "lucide-react";
import type { InningsSummaryRecord, MatchStatsSnapshot } from "../types";

interface SummaryTabProps {
  stats: MatchStatsSnapshot | null;
  summaries: InningsSummaryRecord[];
  loading: boolean;
}

export function SummaryTab({ stats, summaries, loading }: SummaryTabProps) {
  const inningsList = stats?.innings ?? [];
  const currentLoop = stats?.loopCount;
  const currentLoopSummaries =
    currentLoop !== undefined
      ? summaries.filter((s) => s.loopCount === currentLoop)
      : summaries;
  const previousSummaries =
    currentLoop !== undefined
      ? summaries.filter((s) => s.loopCount !== currentLoop).slice(0, 4)
      : [];

  if (loading && inningsList.length === 0 && summaries.length === 0) {
    return (
      <div className="space-y-2.5" aria-busy="true" aria-label="Loading highlights">
        <div className="editorial-card overflow-hidden">
          <div className="loading-progress-bar" aria-hidden="true" />
          <div className="space-y-2.5 p-4">
            <div className="skeleton-shimmer h-4 w-1/3" />
            <div className="skeleton-shimmer h-3 w-full" />
            <div className="skeleton-shimmer h-3 w-5/6" />
          </div>
        </div>
        <div className="editorial-card space-y-2.5 p-4">
          <div className="skeleton-shimmer h-4 w-1/4" />
          <div className="skeleton-shimmer h-20 w-full" />
        </div>
      </div>
    );
  }

  if (inningsList.length === 0 && summaries.length === 0) {
    return (
      <div className="editorial-card p-10 text-center">
        <ClipboardList className="mx-auto h-7 w-7 text-slate-300 dark:text-slate-600" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
          No match summary yet
        </p>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Live innings highlights and AI summaries appear once balls are recorded.
        </p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-2.5">
      {/* Current match innings cards */}
      {inningsList.map((inn) => {
        const aiSummary = currentLoopSummaries.find((s) => s.innings === inn.innings);
        const fow = inn.fallOfWickets ?? [];

        return (
          <section key={inn.innings} className="editorial-card p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {aiSummary ? (
                  <Sparkles className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                ) : (
                  <ClipboardList className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
                )}
                <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                  Innings {inn.innings} ({inn.battingTeam}) Summary
                </h2>
                {aiSummary && (
                  <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-800 dark:bg-amber-500/20 dark:text-amber-200">
                    AI Final
                  </span>
                )}
              </div>

              <span className="rounded bg-slate-200/80 px-2.5 py-1 text-xs font-bold tabular-nums text-slate-800 dark:bg-slate-800 dark:text-slate-100">
                {inn.battingTeam} {inn.runs}/{inn.wickets}{" "}
                <span className="font-semibold text-slate-600 dark:text-slate-400">({inn.overs})</span>
              </span>
            </div>

            <div className="my-3 h-px bg-slate-100 dark:bg-slate-800" />

            <ul className="space-y-2 text-[13px] leading-snug text-slate-700 dark:text-slate-300">
              {aiSummary ? (
                <>
                  <li className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                    <span className="font-medium text-slate-900 dark:text-slate-100">
                      {aiSummary.summary}
                    </span>
                  </li>
                  {aiSummary.highlights.map((h, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                      <span>{h}</span>
                    </li>
                  ))}
                </>
              ) : (
                <>
                  <li className="flex gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                    <span>
                      {inn.battingTeam} are {inn.runs}/{inn.wickets} in {inn.overs} overs (RR{" "}
                      {inn.runRate}).
                    </span>
                  </li>
                  {inn.topScorer && (
                    <li className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                      <span>
                        Top scorer: {inn.topScorer.name} with {inn.topScorer.runs} off{" "}
                        {inn.topScorer.ballsFaced} balls ({inn.topScorer.fours} fours,{" "}
                        {inn.topScorer.sixes} sixes).
                      </span>
                    </li>
                  )}
                  {inn.topWicketTaker && (
                    <li className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                      <span>
                        Leading bowler: {inn.topWicketTaker.name} ({inn.topWicketTaker.wickets}/
                        {inn.topWicketTaker.runsConceded} in {inn.topWicketTaker.overs} overs, econ{" "}
                        {inn.topWicketTaker.economy}).
                      </span>
                    </li>
                  )}
                  {inn.highestOver && (
                    <li className="flex gap-2">
                      <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800 dark:bg-slate-400" />
                      <span>
                        Biggest over: over {inn.highestOver.over} produced {inn.highestOver.runs}{" "}
                        runs ({inn.highestOver.wickets} wicket{inn.highestOver.wickets === 1 ? "" : "s"}).
                      </span>
                    </li>
                  )}
                </>
              )}
            </ul>

            {/* Quick stat strip */}
            <div className="mt-4 grid grid-cols-2 gap-2 border-t border-slate-100 pt-3 text-xs dark:border-slate-800 sm:grid-cols-4">
              <div className="rounded border border-slate-200/70 bg-[#fafbfc] px-3 py-2 dark:border-slate-800 dark:bg-[#0f141a]">
                <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Run Rate
                </p>
                <p className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-white">
                  {inn.runRate.toFixed(2)}
                </p>
              </div>
              <div className="rounded border border-slate-200/70 bg-[#fafbfc] px-3 py-2 dark:border-slate-800 dark:bg-[#0f141a]">
                <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Boundaries
                </p>
                <p className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-white">
                  {inn.fours} fours · {inn.sixes} sixes
                </p>
              </div>
              <div className="rounded border border-slate-200/70 bg-[#fafbfc] px-3 py-2 dark:border-slate-800 dark:bg-[#0f141a]">
                <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Dot Balls
                </p>
                <p className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-white">
                  {inn.dots}
                </p>
              </div>
              <div className="rounded border border-slate-200/70 bg-[#fafbfc] px-3 py-2 dark:border-slate-800 dark:bg-[#0f141a]">
                <p className="text-[10px] font-semibold uppercase text-slate-500 dark:text-slate-400">
                  Extras
                </p>
                <p className="mt-0.5 font-bold tabular-nums text-slate-900 dark:text-white">
                  {inn.extras.total}
                </p>
              </div>
            </div>

            {fow.length > 0 && (
              <div className="mt-3.5 border-t border-slate-100 pt-3 dark:border-slate-800">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Fall of wickets
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {fow.map((w) => (
                    <span
                      key={w.seq}
                      className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      <strong className="tabular-nums text-[#EF4444]">{w.score}</strong> {w.batter}{" "}
                      <span className="tabular-nums text-slate-400">({w.overs})</span>
                    </span>
                  ))}
                </div>
              </div>
            )}
          </section>
        );
      })}

      {/* Previous completed demo loops */}
      {previousSummaries.length > 0 && (
        <section className="editorial-card p-5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Previous Completed Innings (AI Archive)
          </h3>
          <div className="mt-3 space-y-3">
            {previousSummaries.map((s) => (
              <div
                key={`${s.loopCount}-${s.innings}`}
                className="rounded border border-slate-200/80 bg-[#fafbfc] p-3.5 dark:border-slate-800 dark:bg-[#0f141a]"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100">
                  Loop #{s.loopCount} · Innings {s.innings} — {s.summary}
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-600 dark:text-slate-400">
                  {s.highlights.map((h, i) => (
                    <li key={i}>• {h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
