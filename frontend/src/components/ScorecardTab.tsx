import { useState } from "react";
import { BarChart3, Flame } from "lucide-react";
import type { MatchStatsSnapshot } from "../types";

interface ScorecardTabProps {
  stats: MatchStatsSnapshot | null;
  loading: boolean;
}

export function ScorecardTab({ stats, loading }: ScorecardTabProps) {
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);

  if (loading && !stats) {
    return (
      <div className="space-y-3" aria-busy="true">
        {[1, 2, 3].map((n) => (
          <div key={n} className="h-28 animate-pulse rounded-2xl bg-white/[0.04]" />
        ))}
      </div>
    );
  }

  const inningsList = stats?.innings ?? [];
  if (inningsList.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-white/15 bg-white/[0.02] p-8 text-center">
        <BarChart3 className="mx-auto h-6 w-6 text-slate-500" aria-hidden="true" />
        <p className="mt-2 text-sm font-medium text-slate-300">Scorecard starts soon</p>
        <p className="mt-1 text-xs text-slate-500">
          Batting, bowling, and over-by-over stats appear once the first ball is bowled.
        </p>
      </div>
    );
  }

  const active =
    inningsList.find((i) => i.innings === selectedInnings) ??
    inningsList[inningsList.length - 1];
  const overs = active.overByOver ?? [];
  const maxOverRuns = Math.max(12, ...overs.map((o) => o.runs));
  const fow = active.fallOfWickets ?? [];

  return (
    <div className="space-y-3.5">
      {/* Innings selector */}
      {inningsList.length > 1 && (
        <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-white/[0.08] bg-black/30 p-1">
          {inningsList.map((inn) => {
            const isActive = inn.innings === active.innings;
            return (
              <button
                key={inn.innings}
                type="button"
                onClick={() => setSelectedInnings(inn.innings)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  isActive
                    ? "bg-emerald-500 text-slate-950 shadow-sm"
                    : "text-slate-300 hover:bg-white/5"
                }`}
              >
                {inn.battingTeam} · {inn.runs}/{inn.wickets} ({inn.overs})
              </button>
            );
          })}
        </div>
      )}

      {/* Over-by-over Manhattan chart */}
      {overs.length > 0 && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#0b1611]/90 p-3.5 shadow-lg shadow-black/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              <Flame className="h-3.5 w-3.5 text-amber-400" aria-hidden="true" />
              <span>Runs per over</span>
            </div>
            {active.highestOver && (
              <span className="text-[11px] tabular-nums text-amber-300">
                Best: Ov {active.highestOver.over} ({active.highestOver.runs})
              </span>
            )}
          </div>
          <div className="mt-3 flex h-24 items-end gap-1.5 overflow-x-auto pb-1">
            {overs.map((o) => {
              const heightPct = Math.max(8, Math.round((o.runs / maxOverRuns) * 100));
              const barColor =
                o.runs >= 11
                  ? "from-violet-500 to-fuchsia-400"
                  : o.runs >= 6
                    ? "from-emerald-500 to-teal-300"
                    : "from-slate-500 to-slate-400";
              return (
                <div
                  key={o.over}
                  className="flex min-w-[20px] flex-1 flex-col items-center gap-1"
                  title={`Over ${o.over}: ${o.runs} runs, ${o.wickets} wicket(s)`}
                >
                  <span className="text-[9px] font-semibold tabular-nums text-slate-400">
                    {o.runs}
                  </span>
                  <div className="relative flex h-16 w-full items-end justify-center">
                    <div
                      className={`w-full max-w-[22px] rounded-t-md bg-gradient-to-t ${barColor} transition-all duration-300`}
                      style={{ height: `${heightPct}%` }}
                    />
                    {o.wickets > 0 && (
                      <span
                        aria-label={`${o.wickets} wicket(s)`}
                        className="absolute -top-1 h-2 w-2 rounded-full bg-red-500 ring-2 ring-[#0b1611]"
                      />
                    )}
                  </div>
                  <span className="text-[9px] tabular-nums text-slate-500">{o.over}</span>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Batting table */}
      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b1611]/90 shadow-lg shadow-black/20">
        <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            {active.battingTeam} Batting
          </h3>
          <span className="text-[11px] font-semibold tabular-nums text-emerald-400">
            {active.runs}/{active.wickets} ({active.overs})
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.05] text-[10px] uppercase tracking-wide text-slate-500">
                <th className="py-2 pl-3.5 pr-2 font-medium">Batter</th>
                <th className="px-2 py-2 text-right font-medium">R</th>
                <th className="px-2 py-2 text-right font-medium">B</th>
                <th className="px-2 py-2 text-right font-medium">4s</th>
                <th className="px-2 py-2 text-right font-medium">6s</th>
                <th className="py-2 pl-2 pr-3.5 text-right font-medium">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {active.batters.map((b) => (
                <tr key={b.name} className="transition hover:bg-white/[0.025]">
                  <td className="py-2.5 pl-3.5 pr-2">
                    <div className="font-semibold text-white">
                      {b.name}
                      {!b.out && (
                        <span className="ml-1 text-emerald-400" aria-label="not out">
                          *
                        </span>
                      )}
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {b.out ? b.dismissal : "batting"}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-right font-bold tabular-nums text-white">
                    {b.runs}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-slate-400">
                    {b.ballsFaced}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-amber-300/90">
                    {b.fours}
                  </td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-violet-300/90">
                    {b.sixes}
                  </td>
                  <td className="py-2.5 pl-2 pr-3.5 text-right tabular-nums text-slate-300">
                    {b.strikeRate.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] bg-black/20 px-3.5 py-2 text-[11px] text-slate-400">
          <span>
            Extras <strong className="tabular-nums text-white">{active.extras.total}</strong>{" "}
            <span className="text-slate-500">
              (wd {active.extras.wides}, nb {active.extras.noballs}, b {active.extras.byes}, lb{" "}
              {active.extras.legbyes})
            </span>
          </span>
          <span className="tabular-nums">
            <strong className="text-amber-300">{active.fours}</strong> fours ·{" "}
            <strong className="text-violet-300">{active.sixes}</strong> sixes
          </span>
        </div>
      </section>

      {/* Bowling table */}
      <section className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0b1611]/90 shadow-lg shadow-black/20">
        <div className="border-b border-white/[0.06] px-3.5 py-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white">
            {active.bowlingTeam} Bowling
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/[0.05] text-[10px] uppercase tracking-wide text-slate-500">
                <th className="py-2 pl-3.5 pr-2 font-medium">Bowler</th>
                <th className="px-2 py-2 text-right font-medium">O</th>
                <th className="px-2 py-2 text-right font-medium">R</th>
                <th className="px-2 py-2 text-right font-medium">W</th>
                <th className="py-2 pl-2 pr-3.5 text-right font-medium">Econ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.04]">
              {active.bowlers.map((bw) => (
                <tr key={bw.name} className="transition hover:bg-white/[0.025]">
                  <td className="py-2.5 pl-3.5 pr-2 font-semibold text-white">{bw.name}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">{bw.overs}</td>
                  <td className="px-2 py-2.5 text-right tabular-nums text-slate-300">
                    {bw.runsConceded}
                  </td>
                  <td className="px-2 py-2.5 text-right font-bold tabular-nums text-red-400">
                    {bw.wickets}
                  </td>
                  <td className="py-2.5 pl-2 pr-3.5 text-right tabular-nums text-emerald-300">
                    {bw.economy.toFixed(2)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fall of wickets */}
      {fow.length > 0 && (
        <section className="rounded-2xl border border-white/[0.08] bg-[#0b1611]/90 p-3.5">
          <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Fall of wickets
          </h3>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {fow.map((w) => (
              <span
                key={w.seq}
                className="rounded-lg border border-red-500/20 bg-red-500/[0.07] px-2.5 py-1 text-[11px] text-slate-200"
              >
                <strong className="tabular-nums text-red-300">{w.score}</strong> {w.batter}{" "}
                <span className="tabular-nums text-slate-400">({w.overs})</span>
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
