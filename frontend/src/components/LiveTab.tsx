import { Sparkles, TrendingUp, Zap } from "lucide-react";
import type { BallEvent, InningsSummaryRecord, MatchStatsSnapshot } from "../types";
import { ballBadge } from "./ballBadge";

interface LiveTabProps {
  balls: BallEvent[];
  summaries: InningsSummaryRecord[];
  stats: MatchStatsSnapshot | null;
  loading: boolean;
}

export function LiveTab({ balls, summaries, stats, loading }: LiveTabProps) {
  const latestInnings =
    stats && stats.innings.length > 0 ? stats.innings[stats.innings.length - 1] : null;
  const latestSummary = summaries.length > 0 ? summaries[0] : null;

  if (loading && balls.length === 0) {
    return (
      <div className="space-y-3" aria-busy="true" aria-label="Loading live feed">
        {[1, 2, 3, 4].map((n) => (
          <div key={n} className="h-20 animate-pulse rounded-2xl bg-white/[0.04]" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3.5">
      {/* G2 AI Innings Summary */}
      {latestSummary && (
        <section
          aria-label="Innings summary"
          className="animate-event-pop rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-500/[0.14] via-[#0e1b15] to-[#0b1611] p-4 shadow-lg shadow-amber-950/20"
        >
          <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Innings {latestSummary.innings} AI Summary</span>
          </div>
          <p className="mt-1.5 text-sm font-semibold leading-snug text-white">
            {latestSummary.summary}
          </p>
          <ul className="mt-3 space-y-1.5 text-xs text-slate-200/90">
            {latestSummary.highlights.map((h, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                <span>{h}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Match leaders pulse cards */}
      {latestInnings && (latestInnings.topScorer || latestInnings.topWicketTaker) && (
        <section className="grid grid-cols-2 gap-2.5">
          {latestInnings.topScorer && (
            <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-emerald-500/[0.08] to-[#0b1611] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-emerald-300/90">
                <TrendingUp className="h-3 w-3" aria-hidden="true" />
                <span>Top scorer</span>
              </div>
              <p className="mt-1.5 truncate text-sm font-bold text-white">
                {latestInnings.topScorer.name}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-slate-300">
                <span className="font-bold text-emerald-400">{latestInnings.topScorer.runs}</span>{" "}
                ({latestInnings.topScorer.ballsFaced}) · SR {latestInnings.topScorer.strikeRate}
              </p>
            </div>
          )}
          {latestInnings.topWicketTaker && (
            <div className="rounded-2xl border border-white/[0.08] bg-gradient-to-b from-amber-500/[0.08] to-[#0b1611] p-3">
              <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300/90">
                <Zap className="h-3 w-3" aria-hidden="true" />
                <span>Top bowler</span>
              </div>
              <p className="mt-1.5 truncate text-sm font-bold text-white">
                {latestInnings.topWicketTaker.name}
              </p>
              <p className="mt-0.5 text-xs tabular-nums text-slate-300">
                <span className="font-bold text-amber-300">
                  {latestInnings.topWicketTaker.wickets}/{latestInnings.topWicketTaker.runsConceded}
                </span>{" "}
                ({latestInnings.topWicketTaker.overs} ov)
              </p>
            </div>
          )}
        </section>
      )}

      {/* Feed header */}
      <div className="flex items-center justify-between px-0.5 pt-1">
        <h2 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
          Ball-by-ball commentary
        </h2>
        <span className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] font-semibold tabular-nums text-slate-400">
          {balls.length} balls
        </span>
      </div>

      {balls.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-10 text-center">
          <p className="text-sm font-semibold text-slate-200">Waiting for the first ball…</p>
          <p className="mt-1 text-xs text-slate-500">
            The live demo simulator bowls every 2.5 seconds.
          </p>
        </div>
      ) : (
        <ol className="space-y-2.5" aria-label="Ball by ball feed">
          {balls.slice(0, 48).map((ball, idx) => {
            const badge = ballBadge(ball);
            const isEndOfOver = ball.legal && ball.ballInOver === 6;
            const prevOverRuns = isEndOfOver
              ? balls
                  .filter(
                    (b) =>
                      b.loopCount === ball.loopCount &&
                      b.innings === ball.innings &&
                      b.over === ball.over,
                  )
                  .reduce((sum, b) => sum + b.totalRuns, 0)
              : 0;

            return (
              <li key={ball.seq} className={idx === 0 ? "animate-event-pop" : ""}>
                {isEndOfOver && (
                  <div className="mb-2 flex items-center gap-2 rounded-xl border border-emerald-500/20 bg-emerald-500/[0.07] px-3 py-1.5 text-[11px]">
                    <span className="font-bold uppercase tracking-wide text-emerald-300">
                      End of Over {ball.over}
                    </span>
                    <span className="h-1 w-1 rounded-full bg-emerald-400/60" />
                    <span className="tabular-nums font-semibold text-white">
                      {prevOverRuns} runs
                    </span>
                    <span className="ml-auto tabular-nums font-semibold text-slate-300">
                      {ball.score.runs}/{ball.score.wickets}
                    </span>
                  </div>
                )}

                <div
                  className={`rounded-2xl border p-3.5 shadow-sm transition ${
                    ball.isWicket
                      ? "border-red-500/40 bg-gradient-to-r from-red-500/[0.12] to-[#0b1611]"
                      : ball.runsOffBat === 6
                        ? "border-violet-500/40 bg-gradient-to-r from-violet-500/[0.12] to-[#0b1611]"
                        : ball.runsOffBat === 4
                          ? "border-amber-400/35 bg-gradient-to-r from-amber-400/[0.1] to-[#0b1611]"
                          : "border-white/[0.08] bg-[#0b1611]/90"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-black tabular-nums ${badge.className}`}
                    >
                      {badge.label}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-xs font-bold text-white">
                          {ball.bowler}{" "}
                          <span className="font-normal text-slate-400">to</span> {ball.batter}
                        </span>
                        <span className="shrink-0 rounded-md bg-black/35 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-slate-300">
                          {ball.score.overs} · {ball.score.runs}/{ball.score.wickets}
                        </span>
                      </div>

                      {ball.commentary ? (
                        <p className="mt-1.5 text-xs leading-relaxed text-slate-200/90">
                          {ball.commentary}
                        </p>
                      ) : (
                        <p className="mt-1.5 animate-pulse text-xs italic text-slate-500">
                          AI commentary coming in…
                        </p>
                      )}

                      <div className="mt-2 flex items-center gap-2 text-[10px] tabular-nums text-slate-500">
                        <span>Inn {ball.innings}</span>
                        <span>·</span>
                        <span>Ov {ball.over}</span>
                        <span>·</span>
                        <span>#{ball.seq}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
