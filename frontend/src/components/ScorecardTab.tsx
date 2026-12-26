import { useState } from "react";
import type { BallEvent, MatchStatsSnapshot } from "../types";
import { getTeamBattingLineup, resolvePlayerId } from "./playerMeta";
import { useOpenPlayer } from "./PlayerNavContext";
import { PlayerAvatar } from "./TeamAssets";

interface ScorecardTabProps {
  stats: MatchStatsSnapshot | null;
  balls?: BallEvent[];
  loading?: boolean;
}

export function ScorecardTab({ stats, balls = [], loading = false }: ScorecardTabProps) {
  const openPlayer = useOpenPlayer();
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const inningsList = stats?.innings ?? [];
  const activeInnings =
    (selectedInnings !== null
      ? inningsList.find((i) => i.innings === selectedInnings)
      : undefined) ??
    (inningsList.length > 0 ? inningsList[inningsList.length - 1] : null);

  if (loading && !activeInnings) {
    return (
      <div className="space-y-1.5" aria-busy="true" aria-label="Loading scorecard">
        <div className="editorial-card overflow-hidden">
          <div className="loading-progress-bar" aria-hidden="true" />
          <div className="space-y-2.5 p-4">
            <div className="flex justify-between">
              <div className="skeleton-shimmer h-4 w-32" />
              <div className="skeleton-shimmer h-4 w-20" />
            </div>
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="flex items-center gap-3 pt-1">
                <div className="skeleton-shimmer h-6 w-6 rounded-full" />
                <div className="skeleton-shimmer h-3.5 flex-1" />
                <div className="skeleton-shimmer h-3.5 w-24" />
              </div>
            ))}
          </div>
        </div>
        <div className="editorial-card space-y-2.5 p-4">
          <div className="skeleton-shimmer h-4 w-28" />
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="skeleton-shimmer h-3.5 w-full" />
          ))}
        </div>
      </div>
    );
  }

  if (!activeInnings) {
    return (
      <section className="editorial-card p-8 text-center">
        <p className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
          Scorecard unavailable
        </p>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Batting and bowling tables populate once the first delivery is bowled.
        </p>
      </section>
    );
  }

  const currentLoop = stats?.loopCount ?? balls[0]?.loopCount ?? 1;
  const batted = new Set(activeInnings.batters.map((b) => b.name));
  const yetToBat = getTeamBattingLineup(activeInnings.battingTeam).filter(
    (name) => !batted.has(name),
  );

  // Derive Fall of Wickets cleanly from persisted delivery list
  const fallOfWickets = balls
    .filter(
      (b) =>
        b.isWicket &&
        b.innings === activeInnings.innings &&
        b.loopCount === currentLoop,
    )
    .sort((a, b) => a.seq - b.seq);

  return (
    <div className="space-y-0 divide-y divide-[#D5DAE0] dark:divide-[#30363D] sm:space-y-1.5 sm:divide-y-0">
      {/* Innings Switcher (shown when both innings exist) */}
      {inningsList.length > 1 && (
        <div className="editorial-card grid grid-cols-2 gap-1 bg-[#EBEEF2] p-1 dark:bg-[#0D1117]">
          {inningsList.map((inn) => {
            const isSelected = activeInnings.innings === inn.innings;
            return (
              <button
                key={inn.innings}
                type="button"
                onClick={() => setSelectedInnings(inn.innings)}
                className={`rounded-none px-2.5 py-2 text-xs font-bold tabular-nums transition ${
                  isSelected
                    ? "bg-[#DC2626] text-white dark:bg-[#EF4444]"
                    : "text-[#475569] hover:bg-white/70 dark:text-[#94A3B8] dark:hover:bg-[#21262D]"
                }`}
              >
                {inn.battingTeam} {inn.runs}/{inn.wickets} ({inn.overs})
              </button>
            );
          })}
        </div>
      )}

      {/* Batting Scorecard */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
          <h2 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            {activeInnings.battingTeam} Batting
          </h2>
          <span className="text-xs font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
            {activeInnings.runs}/{activeInnings.wickets}{" "}
            <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">
              ({activeInnings.overs})
            </span>
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[310px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#EBEEF2]/80 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/70 dark:text-[#94A3B8]">
                <th className="py-2 pl-3 pr-2 sm:pl-4">Batter</th>
                <th className="px-1.5 py-2 text-right sm:px-2">R</th>
                <th className="px-1.5 py-2 text-right sm:px-2">B</th>
                <th className="px-1.5 py-2 text-right sm:px-2">4s</th>
                <th className="px-1.5 py-2 text-right sm:px-2">6s</th>
                <th className="py-2 pl-1.5 pr-3 text-right sm:pl-2 sm:pr-4">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/80 dark:divide-[#30363D]">
              {activeInnings.batters.map((b) => (
                <tr key={b.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 pl-3 pr-2 sm:pl-4">
                    <div className="flex items-center gap-2">
                      <PlayerAvatar
                        team={activeInnings.battingTeam}
                        name={b.name}
                        shape="circle"
                        className="h-6 w-6 sm:h-7 sm:w-7"
                      />
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openPlayer?.(resolvePlayerId(activeInnings.battingTeam, b.name))}
                          className="block max-w-full truncate text-left font-bold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
                        >
                          {b.name}
                          {!b.out && <span className="ml-0.5">*</span>}
                        </button>
                        <p className="truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                          {b.out ? b.dismissal : "batting"}
                        </p>
                      </div>
                    </div>
                  </td>
                  <td className="px-1.5 py-2 text-right font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                    {b.runs}
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {b.ballsFaced}
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {b.fours}
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {b.sixes}
                  </td>
                  <td className="py-2 pl-1.5 pr-3 text-right font-semibold tabular-nums text-[#111827] dark:text-[#E2E8F0] sm:pl-2 sm:pr-4">
                    {b.strikeRate.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Extras & Boundary Summary */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#EBEEF2]/40 px-3.5 py-2 text-[11px] text-[#475569] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8] sm:px-4">
          <span>
            Extras:{" "}
            <strong className="tabular-nums text-[#111827] dark:text-[#F8FAFC]">
              {activeInnings.extras.total}
            </strong>{" "}
            <span>
              (wd {activeInnings.extras.wides}, nb {activeInnings.extras.noballs}, b{" "}
              {activeInnings.extras.byes}, lb {activeInnings.extras.legbyes})
            </span>
          </span>
          <span className="tabular-nums">
            <strong className="text-[#111827] dark:text-[#F8FAFC]">{activeInnings.fours}</strong> 4s ·{" "}
            <strong className="text-[#111827] dark:text-[#F8FAFC]">{activeInnings.sixes}</strong> 6s
          </span>
        </div>

        {yetToBat.length > 0 && (
          <div className="border-t border-[#E2E8F0] px-3.5 py-2.5 text-[11px] leading-relaxed text-[#475569] dark:border-[#30363D] dark:text-[#94A3B8] sm:px-4">
            <span className="mr-1.5 font-bold uppercase tracking-wide text-[#64748B]">
              Yet to bat:
            </span>
            <span>{yetToBat.join(" · ")}</span>
          </div>
        )}
      </section>

      {/* Fall of Wickets */}
      {fallOfWickets.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
            <h3 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
              Fall of Wickets
            </h3>
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 px-3.5 py-2.5 text-[11.5px] leading-snug text-[#475569] dark:text-[#CBD5E1] sm:px-4">
            {fallOfWickets.map((w, idx) => (
              <span key={w.seq} className="tabular-nums">
                <strong className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                  {w.score.runs}/{idx + 1}
                </strong>{" "}
                ({w.batter}, {w.score.overs})
              </span>
            ))}
          </div>
        </section>
      )}

      {/* Bowling Scorecard */}
      <section className="editorial-card overflow-hidden">
        <div className="border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-4">
          <h2 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            {activeInnings.bowlingTeam} Bowling
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[310px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#E2E8F0] bg-[#EBEEF2]/80 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/70 dark:text-[#94A3B8]">
                <th className="py-2 pl-3 pr-2 sm:pl-4">Bowler</th>
                <th className="px-1.5 py-2 text-right sm:px-2">O</th>
                <th className="px-1.5 py-2 text-right sm:px-2">M</th>
                <th className="px-1.5 py-2 text-right sm:px-2">R</th>
                <th className="px-1.5 py-2 text-right sm:px-2">W</th>
                <th className="py-2 pl-1.5 pr-3 text-right sm:pl-2 sm:pr-4">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]/80 dark:divide-[#30363D]">
              {activeInnings.bowlers.map((bw) => (
                <tr key={bw.name} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="py-2 pl-3 pr-2 font-bold text-[#1D4ED8] dark:text-[#60A5FA] sm:pl-4">
                    <div className="flex items-center gap-2">
                      <PlayerAvatar
                        team={activeInnings.bowlingTeam}
                        name={bw.name}
                        shape="circle"
                        className="h-6 w-6 sm:h-7 sm:w-7"
                      />
                      <button
                        type="button"
                        onClick={() => openPlayer?.(resolvePlayerId(activeInnings.bowlingTeam, bw.name))}
                        className="truncate text-left hover:underline"
                      >
                        {bw.name}
                      </button>
                    </div>
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {bw.overs}
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {bw.maidens ?? 0}
                  </td>
                  <td className="px-1.5 py-2 text-right tabular-nums text-[#475569] dark:text-[#94A3B8] sm:px-2">
                    {bw.runsConceded}
                  </td>
                  <td className="px-1.5 py-2 text-right font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                    {bw.wickets}
                  </td>
                  <td className="py-2 pl-1.5 pr-3 text-right font-semibold tabular-nums text-[#111827] dark:text-[#E2E8F0] sm:pl-2 sm:pr-4">
                    {bw.economy.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
