import { useState, type ReactNode } from "react";
import { BarChart3, MessageSquareText, UserRound } from "lucide-react";
import type { BallEvent, BatterStat, MatchStatsSnapshot } from "../types";
import { ballBadge } from "./ballBadge";
import { getBatterStyle, getBowlerStyle } from "./playerMeta";
import { PlayerAvatar } from "./TeamAssets";

function computeRunBreakdown(
  balls: BallEvent[],
  batter: BatterStat,
  loopCount: number,
  innings: number,
) {
  let ones = 0;
  let twos = 0;
  let threes = 0;
  for (const b of balls) {
    if (b.loopCount !== loopCount || b.innings !== innings || b.batter !== batter.name) continue;
    if (b.runsOffBat === 1) ones += 1;
    else if (b.runsOffBat === 2) twos += 1;
    else if (b.runsOffBat === 3) threes += 1;
  }
  return { ones, twos, threes, fours: batter.fours, sixes: batter.sixes };
}

interface LiveCardViewProps {
  balls: BallEvent[];
  stats: MatchStatsSnapshot | null;
  loading: boolean;
  /** Optional replacement content for the right column (desktop persistent live feed). */
  rightContent?: ReactNode;
}

export function LiveCardView({ balls, stats, loading, rightContent }: LiveCardViewProps) {
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const inningsList = stats?.innings ?? [];
  const liveInnings =
    inningsList.length > 0 ? inningsList[inningsList.length - 1] : null;
  const activeInnings =
    (selectedInnings !== null
      ? inningsList.find((i) => i.innings === selectedInnings)
      : undefined) ?? liveInnings;

  const latestBall = balls[0] ?? null;
  const overs = activeInnings?.overByOver ?? [];
  const maxOverRuns = Math.max(20, ...overs.map((o) => o.runs));
  const bestOver = activeInnings?.highestOver ?? null;

  // Both current batters at the crease (striker + non-striker) and current bowler
  const notOutBatters = (liveInnings?.batters ?? []).filter((b) => !b.out);
  const striker =
    (liveInnings &&
      latestBall &&
      notOutBatters.find((b) => b.name === latestBall.batter)) ??
    notOutBatters[0] ??
    liveInnings?.topScorer ??
    null;

  const otherRecentBatterName =
    latestBall && liveInnings
      ? balls.find(
          (b) =>
            b.loopCount === latestBall.loopCount &&
            b.innings === liveInnings.innings &&
            b.batter !== striker?.name &&
            notOutBatters.some((nb) => nb.name === b.batter),
        )?.batter
      : undefined;

  const nonStriker =
    (otherRecentBatterName &&
      notOutBatters.find((b) => b.name === otherRecentBatterName)) ??
    notOutBatters.find((b) => b.name !== striker?.name) ??
    null;

  const currentBowler =
    (liveInnings &&
      latestBall &&
      liveInnings.bowlers.find((b) => b.name === latestBall.bowler)) ??
    liveInnings?.topWicketTaker ??
    null;

  // This over balls + remaining empty legal-ball slots
  const thisOverBalls =
    latestBall && liveInnings
      ? balls
          .filter(
            (b) =>
              b.loopCount === latestBall.loopCount &&
              b.innings === liveInnings.innings &&
              b.over === latestBall.over,
          )
          .sort((a, b) => a.seq - b.seq)
      : [];
  const legalBallsThisOver = thisOverBalls.filter((b) => b.legal).length;
  const remainingSlots = Math.max(0, 6 - legalBallsThisOver);
  const currentLoop = latestBall?.loopCount ?? stats?.loopCount ?? 1;

  if (loading && balls.length === 0) {
    return (
      <div className="grid gap-2.5 lg:grid-cols-12" aria-busy="true">
        <div className="space-y-2.5 lg:col-span-7">
          <div className="h-36 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-28 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-64 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
        <div className="space-y-2.5 lg:col-span-5">
          <div className="h-44 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-56 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
          <div className="h-36 animate-pulse rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-2.5 lg:grid-cols-12 lg:items-start">
      {/* LEFT COLUMN (7/12): Current Players, Ball-by-Ball Commentary */}
      <div className="space-y-2.5 lg:col-span-7">
        {/* Current Players Card — broadcast dark/light editorial layout */}
        {liveInnings && (striker || nonStriker || currentBowler) && (
          <section className="editorial-card overflow-hidden">
            {/* Header with left crimson accent bar + INN badge + LIVE dot */}
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#30363D]">
              <div className="flex items-center gap-2.5">
                <span className="h-5 w-[3px] rounded-sm bg-[#EF4444]" aria-hidden="true" />
                <UserRound className="h-4 w-4 text-[#EF4444]" aria-hidden="true" />
                <h2 className="text-[15px] font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                  Current Players
                </h2>
              </div>
              <div className="flex items-center gap-2.5">
                <span className="rounded border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-700 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC]">
                  Inn {liveInnings.innings}
                </span>
                <span className="inline-flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#EF4444]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" aria-hidden="true" />
                  <span>Live</span>
                </span>
              </div>
            </div>

            {/* Body: left stacked batters | right bowling + This Over */}
            <div className="grid divide-y divide-slate-100 dark:divide-[#30363D] sm:grid-cols-[1.45fr_1fr] sm:divide-x sm:divide-y-0">
              <div className="divide-y divide-slate-100 px-4 dark:divide-[#30363D]">
                {[
                  { player: striker, onStrike: true },
                  { player: nonStriker, onStrike: false },
                ].map(({ player, onStrike }) => {
                  if (!player) return null;
                  const bd = computeRunBreakdown(
                    balls,
                    player,
                    currentLoop,
                    liveInnings.innings,
                  );
                  return (
                    <div
                      key={player.name}
                      className="flex items-center justify-between gap-3 py-3.5"
                    >
                      <div className="flex min-w-0 items-center gap-3">
                        <PlayerAvatar
                          team={liveInnings.battingTeam}
                          name={player.name}
                          shape="circle"
                          size={50}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <p
                              className={`truncate text-[14.5px] tracking-tight ${
                                onStrike
                                  ? "font-extrabold text-slate-950 dark:text-[#F8FAFC]"
                                  : "font-bold text-slate-800 dark:text-[#F8FAFC]/90"
                              }`}
                            >
                              {player.name}
                              {onStrike && <span className="ml-1 text-[#EF4444]">*</span>}
                            </p>
                            {onStrike && (
                              <span className="shrink-0 rounded-sm bg-[#EF4444] px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-white">
                                Strike
                              </span>
                            )}
                          </div>

                          <p className="mt-0.5 text-[11.5px] tabular-nums text-slate-500 dark:text-[#94A3B8]">
                            {getBatterStyle(player.name)}
                            <span className="mx-1.5 text-slate-300 dark:text-[#30363D]">|</span>
                            SR {player.strikeRate.toFixed(1)}
                          </p>

                          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] font-medium tabular-nums text-slate-500 dark:text-[#94A3B8]">
                            <span>
                              1s <strong className="text-slate-900 dark:text-[#F8FAFC]">{bd.ones}</strong>
                            </span>
                            <span className="text-slate-300 dark:text-[#30363D]">|</span>
                            <span>
                              2s <strong className="text-slate-900 dark:text-[#F8FAFC]">{bd.twos}</strong>
                            </span>
                            <span className="text-slate-300 dark:text-[#30363D]">|</span>
                            <span>
                              3s <strong className="text-slate-900 dark:text-[#F8FAFC]">{bd.threes}</strong>
                            </span>
                            <span className="text-slate-300 dark:text-[#30363D]">|</span>
                            <span className="font-semibold text-[#1D4ED8] dark:text-[#3B82F6]">
                              4s <strong>{bd.fours}</strong>
                            </span>
                            <span className="text-slate-300 dark:text-[#30363D]">|</span>
                            <span className="font-semibold text-[#6D28D9] dark:text-[#8B5CF6]">
                              6s <strong>{bd.sixes}</strong>
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 text-right tabular-nums">
                        <span
                          className={`text-[26px] leading-none tracking-tight ${
                            onStrike
                              ? "font-black text-slate-950 dark:text-[#F8FAFC]"
                              : "font-extrabold text-slate-800 dark:text-[#F8FAFC]/90"
                          }`}
                        >
                          {player.runs}
                        </span>
                        <span className="ml-1 text-sm font-medium text-slate-500 dark:text-[#94A3B8]">
                          ({player.ballsFaced})
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Right column: Bowling + This Over tracker */}
              {currentBowler && (
                <div className="flex flex-col justify-between px-4 py-3.5">
                  <div>
                    <div className="mb-2.5 flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wider text-slate-600 dark:text-[#94A3B8]">
                      <span
                        className="inline-block h-2.5 w-2.5 rounded-full bg-[#EF4444]"
                        aria-hidden="true"
                      />
                      <span>Bowling</span>
                    </div>

                    <div className="flex items-center gap-3">
                      <PlayerAvatar
                        team={liveInnings.bowlingTeam}
                        name={currentBowler.name}
                        shape="circle"
                        size={54}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[14.5px] font-extrabold tracking-tight text-slate-950 dark:text-[#F8FAFC]">
                          {currentBowler.name}
                        </p>
                        <p className="mt-0.5 text-[11.5px] tabular-nums text-slate-500 dark:text-[#94A3B8]">
                          {getBowlerStyle(currentBowler.name)}
                          <span className="mx-1.5 text-slate-300 dark:text-[#30363D]">|</span>
                          Econ {currentBowler.economy.toFixed(2)}
                        </p>
                        <div className="mt-1 flex items-baseline gap-1.5 tabular-nums">
                          <span className="text-[22px] font-black leading-none text-slate-950 dark:text-[#F8FAFC]">
                            {currentBowler.wickets}/{currentBowler.runsConceded}
                          </span>
                          <span className="text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                            ({currentBowler.overs} ov)
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* This Over rail with hollow remaining circles (fixed height) */}
                  <div className="mt-4 border-t border-slate-100 pt-3 dark:border-[#30363D]">
                    <div className="flex min-h-[26px] items-center gap-1.5 overflow-x-auto">
                      <span className="mr-1 shrink-0 text-[11px] font-semibold text-slate-500 dark:text-[#94A3B8]">
                        This Over <span className="ml-0.5 text-slate-400">•</span>
                      </span>
                      {thisOverBalls.map((b) => {
                        const badge = ballBadge(b);
                        return (
                          <span
                            key={b.seq}
                            className={`flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded px-1 text-[11px] font-bold tabular-nums ${badge.className}`}
                          >
                            {badge.label}
                          </span>
                        );
                      })}
                      {Array.from({ length: remainingSlots }).map((_, idx) => (
                        <span
                          key={`slot-${idx}`}
                          aria-hidden="true"
                          className="h-5 w-5 shrink-0 rounded-full border border-slate-300 dark:border-[#64748B]/70"
                        />
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>
        )}

        {/* Ball-by-Ball Commentary Card */}
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#30363D]">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">Ball-by-Ball Commentary</h2>
            </div>
            <span className="rounded bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {balls.length} balls
            </span>
          </div>

          {balls.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-700">Waiting for the first ball…</p>
              <p className="mt-1 text-xs text-slate-500">
                The live demo simulator bowls every 2.5 seconds.
              </p>
            </div>
          ) : (
            <ol aria-label="Ball by ball feed">
              {balls.slice(0, 45).map((ball, idx) => {
                const badge = ballBadge(ball);
                const overDisplay = ball.legal
                  ? `${ball.over - 1}.${ball.ballInOver}`
                  : `${ball.over - 1}.${ball.ballInOver}`;
                const isEndOfOver = ball.legal && ball.ballInOver === 6;
                const endOverRuns = isEndOfOver
                  ? balls
                      .filter(
                        (b) =>
                          b.loopCount === ball.loopCount &&
                          b.innings === ball.innings &&
                          b.over === ball.over,
                      )
                      .reduce((sum, b) => sum + b.totalRuns, 0)
                  : 0;
                const teamCode =
                  ball.innings === 1 ? (stats?.teamA ?? "IND") : (stats?.teamB ?? "AUS");

                return (
                  <li key={ball.seq} className={idx === 0 ? "animate-event-pop" : ""}>
                    {isEndOfOver && (
                      <div className="flex items-center justify-between border-y border-slate-200/80 bg-slate-100/90 px-4 py-1.5 text-xs dark:border-slate-700 dark:bg-[#21262D]">
                        <span className="font-bold text-slate-800 dark:text-slate-100">
                          End of Over {ball.over}{" "}
                          <span className="mx-1 text-slate-400">•</span>
                          <span className="font-semibold text-slate-700 tabular-nums dark:text-slate-300">
                            {endOverRuns} runs
                          </span>
                        </span>
                        <span className="font-bold tabular-nums text-slate-700 dark:text-slate-200">
                          {teamCode} {ball.score.runs}/{ball.score.wickets}
                        </span>
                      </div>
                    )}

                    <div className="flex items-start gap-3 border-b border-slate-100 px-4 py-3 last:border-b-0 hover:bg-slate-50/70 dark:border-[#30363D] dark:hover:bg-slate-800/40">
                      <span className="mt-1.5 w-7 shrink-0 text-xs font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {ball.legal && ball.ballInOver === 6 ? `${ball.over}.0` : overDisplay}
                      </span>

                      <div
                        className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-sm text-xs font-bold tabular-nums ${badge.className}`}
                      >
                        {badge.label}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[13px] font-bold text-slate-900 dark:text-slate-100">
                              {ball.bowler} to {ball.batter}
                            </p>
                            {ball.commentary ? (
                              <p className="mt-0.5 text-[12.5px] leading-snug text-slate-700 dark:text-slate-300">
                                {ball.commentary}
                              </p>
                            ) : (
                              <p className="mt-0.5 animate-pulse text-xs italic text-slate-400 dark:text-slate-500">
                                Generating commentary…
                              </p>
                            )}
                            <p className="mt-1 text-[10.5px] tabular-nums text-slate-400 dark:text-slate-500">
                              Inn {ball.innings} • Ov {ball.over} • #{ball.seq}
                            </p>
                          </div>

                          <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-200">
                            {teamCode} {ball.score.runs}/{ball.score.wickets}
                          </span>
                        </div>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      </div>

      {/* RIGHT COLUMN (5/12): Either active tab panel OR Innings Switcher, Runs per Over, Batting, Bowling */}
      <div className="space-y-2.5 lg:col-span-5">
        {rightContent ? (
          rightContent
        ) : (
          <>
        {inningsList.length > 1 && (
          <div className="editorial-card grid grid-cols-2 gap-1 p-1">
            {inningsList.map((inn) => {
              const isSelected = activeInnings?.innings === inn.innings;
              return (
                <button
                  key={inn.innings}
                  type="button"
                  onClick={() => setSelectedInnings(inn.innings)}
                  className={`rounded-none px-2.5 py-1.5 text-xs font-bold tabular-nums transition ${
                    isSelected
                      ? "bg-[#111827] text-white dark:bg-[#21262D] dark:text-[#F8FAFC] dark:ring-1 dark:ring-[#30363D]"
                      : "text-[#475569] hover:bg-[#F1F5F9] dark:text-[#94A3B8] dark:hover:bg-[#21262D]"
                  }`}
                >
                  Inn {inn.innings} · {inn.battingTeam} {inn.runs}/{inn.wickets} ({inn.overs})
                </button>
              );
            })}
          </div>
        )}

        {/* Runs per Over Manhattan Chart — crisp broadcast style */}
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#30363D]">
            <div className="flex items-center gap-2">
              <span className="h-4 w-[3px] bg-[#1D4ED8] dark:bg-[#3B82F6]" aria-hidden="true" />
              <BarChart3 className="h-4 w-4 text-slate-700 dark:text-[#94A3B8]" aria-hidden="true" />
              <h2 className="text-[14.5px] font-bold tracking-tight text-slate-900 dark:text-[#F8FAFC]">
                Runs per Over
              </h2>
            </div>

            {overs.length > 0 && (
              <div className="flex items-center gap-3 text-[11px] tabular-nums">
                <span className="text-slate-500 dark:text-[#94A3B8]">
                  Avg{" "}
                  <strong className="text-slate-900 dark:text-[#F8FAFC]">
                    {(overs.reduce((s, o) => s + o.runs, 0) / overs.length).toFixed(1)}
                  </strong>
                </span>
                {bestOver && (
                  <span className="bg-slate-100 px-2 py-0.5 font-semibold text-slate-700 dark:bg-[#21262D] dark:text-[#F8FAFC]">
                    Best: Ov {bestOver.over} ({bestOver.runs})
                  </span>
                )}
              </div>
            )}
          </div>

          <div className="px-4 pb-3 pt-4">
            {overs.length === 0 ? (
              <div className="flex h-36 items-center justify-center text-xs text-slate-400 dark:text-[#64748B]">
                Chart populates as overs progress
              </div>
            ) : (() => {
              const visibleOvers = overs.slice(-12);
              const chartMax = Math.max(10, Math.ceil(maxOverRuns / 5) * 5);
              const yTicks = [chartMax, Math.round(chartMax * 0.5), 0];
              const liveOverNum = latestBall?.over;

              return (
                <>
                  <div className="relative flex h-[132px] gap-2.5">
                    {/* Y-axis ticks */}
                    <div className="flex h-[112px] w-5 shrink-0 flex-col justify-between text-right text-[10px] font-medium tabular-nums text-slate-400 dark:text-[#64748B]">
                      {yTicks.map((tick) => (
                        <span key={tick} className="leading-none">
                          {tick}
                        </span>
                      ))}
                    </div>

                    {/* Plot area: strictly aligned baseline + bars */}
                    <div className="relative flex-1">
                      {/* Horizontal gridlines anchored to the 112px bar area */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 flex h-[112px] flex-col justify-between">
                        {yTicks.map((tick) => (
                          <div
                            key={tick}
                            className={`h-px w-full ${
                              tick === 0
                                ? "bg-slate-300 dark:bg-[#30363D]"
                                : "border-t border-dashed border-slate-200 dark:border-[#30363D]/70"
                            }`}
                          />
                        ))}
                      </div>

                      {/* Bars row */}
                      <div className="relative z-10 flex h-[132px] items-end gap-1.5 sm:gap-2">
                        {visibleOvers.map((o) => {
                          const heightPx = Math.max(
                            o.runs === 0 ? 2 : 6,
                            Math.round((o.runs / chartMax) * 96),
                          );
                          const isBest = bestOver && o.over === bestOver.over && o.runs > 0;
                          const isCurrentOver =
                            liveInnings?.innings === activeInnings?.innings &&
                            o.over === liveOverNum;

                          return (
                            <div
                              key={o.over}
                              className="group flex flex-1 flex-col items-center"
                              title={`Over ${o.over}: ${o.runs} run${o.runs === 1 ? "" : "s"}${o.wickets > 0 ? `, ${o.wickets} wicket${o.wickets === 1 ? "" : "s"}` : ""}`}
                            >
                              {/* 112px bar container sitting directly on the 0 baseline */}
                              <div className="flex h-[112px] w-full flex-col items-center justify-end">
                                {o.wickets > 0 && (
                                  <div className="mb-1 flex items-center gap-0.5">
                                    {Array.from({ length: Math.min(o.wickets, 3) }).map((_, i) => (
                                      <span
                                        key={i}
                                        className="h-1.5 w-1.5 rounded-full bg-[#B91C1C] dark:bg-[#EF4444]"
                                        aria-label="wicket"
                                      />
                                    ))}
                                  </div>
                                )}
                                <span
                                  className={`mb-1 text-[10px] font-bold leading-none tabular-nums transition ${
                                    isBest
                                      ? "text-[#1D4ED8] dark:text-[#3B82F6]"
                                      : "text-slate-500 group-hover:text-[#111827] dark:text-[#94A3B8] dark:group-hover:text-[#F8FAFC]"
                                  }`}
                                >
                                  {o.runs}
                                </span>
                                <div
                                  className={`w-full max-w-[30px] transition-all duration-300 ${
                                    isBest
                                      ? "bg-[#1D4ED8] dark:bg-[#3B82F6]"
                                      : isCurrentOver
                                        ? "bg-[#475569] dark:bg-[#94A3B8]"
                                        : "bg-[#CBD5E1] group-hover:bg-[#94A3B8] dark:bg-[#30363D] dark:group-hover:bg-[#64748B]"
                                  }`}
                                  style={{ height: `${heightPx}px` }}
                                />
                              </div>

                              {/* X-axis over label */}
                              <span
                                className={`flex h-5 items-end text-[10.5px] font-semibold tabular-nums ${
                                  isCurrentOver
                                    ? "text-slate-900 dark:text-[#F8FAFC]"
                                    : "text-slate-400 dark:text-[#64748B]"
                                }`}
                              >
                                {o.over}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Minimal semantic legend */}
                  <div className="mt-2.5 flex items-center justify-end gap-4 border-t border-slate-100 pt-2 text-[10.5px] text-slate-500 dark:border-[#30363D] dark:text-[#94A3B8]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 bg-[#1D4ED8] dark:bg-[#3B82F6]" />
                      <span>Highest over</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-[#B91C1C] dark:bg-[#EF4444]" />
                      <span>Wicket</span>
                    </span>
                  </div>
                </>
              );
            })()}
          </div>
        </section>

        {/* Batting Table */}
        {activeInnings && (
          <section className="editorial-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-[#30363D]">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                {activeInnings.battingTeam} Batting
              </h2>
              <span className="text-xs font-bold tabular-nums text-slate-900 dark:text-slate-100">
                {activeInnings.runs}/{activeInnings.wickets}{" "}
                <span className="font-medium text-slate-500 dark:text-slate-400">({activeInnings.overs})</span>
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium text-slate-500 dark:border-[#30363D] dark:bg-[#21262D]/60 dark:text-slate-400">
                    <th className="py-2 pl-4 pr-2 font-medium">Batter</th>
                    <th className="px-2 py-2 text-right font-medium">R</th>
                    <th className="px-2 py-2 text-right font-medium">B</th>
                    <th className="px-2 py-2 text-right font-medium">4s</th>
                    <th className="px-2 py-2 text-right font-medium">6s</th>
                    <th className="py-2 pl-2 pr-4 text-right font-medium">SR</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#30363D]">
                  {activeInnings.batters.map((b) => (
                    <tr key={b.name} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pl-4 pr-2">
                        <div className="font-bold text-slate-900 dark:text-slate-100">
                          {b.name}
                          {!b.out && <span className="ml-0.5 text-slate-900 dark:text-slate-100">*</span>}
                        </div>
                        <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                          {b.out ? b.dismissal : "batting"}
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {b.runs}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {b.ballsFaced}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {b.fours}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {b.sixes}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {b.strikeRate.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 bg-slate-50/60 px-4 py-2 text-[11px] text-slate-600 dark:border-[#30363D] dark:bg-[#21262D]/60 dark:text-slate-400">
              <span>
                Extras:{" "}
                <strong className="tabular-nums text-slate-900 dark:text-slate-100">
                  {activeInnings.extras.total}
                </strong>{" "}
                <span className="text-slate-500">
                  (wd {activeInnings.extras.wides}, nb {activeInnings.extras.noballs}, b{" "}
                  {activeInnings.extras.byes}, lb {activeInnings.extras.legbyes})
                </span>
              </span>
              <span className="tabular-nums">
                <strong className="text-slate-900 dark:text-slate-100">{activeInnings.fours}</strong> fours ·{" "}
                <strong className="text-slate-900 dark:text-slate-100">{activeInnings.sixes}</strong> sixes
              </span>
            </div>
          </section>
        )}

        {/* Bowling Table */}
        {activeInnings && (
          <section className="editorial-card overflow-hidden">
            <div className="border-b border-slate-100 px-4 py-3 dark:border-[#30363D]">
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">
                {activeInnings.bowlingTeam} Bowling
              </h2>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-medium text-slate-500 dark:border-[#30363D] dark:bg-[#21262D]/60 dark:text-slate-400">
                    <th className="py-2 pl-4 pr-2 font-medium">Bowler</th>
                    <th className="px-2 py-2 text-right font-medium">O</th>
                    <th className="px-2 py-2 text-right font-medium">M</th>
                    <th className="px-2 py-2 text-right font-medium">R</th>
                    <th className="px-2 py-2 text-right font-medium">W</th>
                    <th className="py-2 pl-2 pr-4 text-right font-medium">Econ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#30363D]">
                  {activeInnings.bowlers.map((bw) => (
                    <tr key={bw.name} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pl-4 pr-2 font-bold text-slate-900 dark:text-slate-100">{bw.name}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {bw.overs}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {bw.maidens ?? 0}
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {bw.runsConceded}
                      </td>
                      <td className="px-2 py-2.5 text-right font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {bw.wickets}
                      </td>
                      <td className="py-2.5 pl-2 pr-4 text-right font-semibold tabular-nums text-slate-800 dark:text-slate-200">
                        {bw.economy.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
          </>
        )}
      </div>
    </div>
  );
}
