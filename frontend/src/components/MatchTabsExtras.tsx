import { useState } from "react";
import { BarChart3, Calendar, Clock, Shield, Trophy, Users } from "lucide-react";
import type { BallEvent, MatchStatsSnapshot, MatchSummary, UpcomingFixture } from "../types";
import { ballBadge } from "./ballBadge";
import {
  getBatterStyle,
  getBowlerStyle,
  getTeamBattingLineup,
  getTeamInfo,
  getTeamPlayers,
} from "./playerMeta";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

export function InfoTab({
  match,
  allMatches,
  stats,
  upcomingFixtures = [],
  selectedMatchId,
  onSelectMatch,
}: {
  match: MatchSummary | null;
  allMatches: MatchSummary[];
  stats: MatchStatsSnapshot | null;
  upcomingFixtures?: UpcomingFixture[];
  selectedMatchId?: string;
  onSelectMatch?: (matchId: string) => void;
}) {
  const completed = allMatches.filter((m) => m.status === "completed");
  const oversLimit = stats?.oversLimit ?? match?.oversLimit ?? 20;

  return (
    <div className="space-y-2.5">
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center gap-2 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <Shield className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <h2 className="text-[14.5px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            Match Info
          </h2>
        </div>

        <dl className="divide-y divide-[#E2E8F0] text-xs dark:divide-[#30363D]">
          {[
            { label: "Match", value: match?.title ?? "International T20 — Live" },
            ...(match?.venue ? [{ label: "Venue", value: match.venue }] : []),
            ...(match?.toss?.summary ? [{ label: "Toss", value: match.toss.summary }] : []),
            { label: "Format", value: `T${oversLimit} (${oversLimit} overs per side)` },
            { label: "Status", value: (match?.status ?? "live").toUpperCase() },
            { label: "Powerplay", value: "Overs 1–6 (max 2 fielders outside circle)" },
            { label: "Bowler Limit", value: "Max 4 overs (24 legal balls) per bowler" },
            {
              label: "Cycle / Seq",
              value: `${match?.matchCycleId ?? `Loop #${stats?.loopCount ?? match?.loopCount ?? 1}`} · Seq #${match?.lastSeq ?? 0}`,
            },
          ].map((row) => (
            <div key={row.label} className="flex items-center justify-between gap-4 px-4 py-2.5">
              <dt className="shrink-0 font-medium text-[#64748B] dark:text-[#94A3B8]">{row.label}</dt>
              <dd className="text-right font-semibold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      {upcomingFixtures.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
              <h3 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                Upcoming Fixtures
              </h3>
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              Next {upcomingFixtures.length}
            </span>
          </div>

          <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {upcomingFixtures.map((fix) => (
              <li key={`${fix.position}-${fix.teamA}-${fix.teamB}`} className="px-4 py-2.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-bold text-[#111827] dark:text-[#F8FAFC]">
                    <TeamFlag team={fix.teamA} size={18} />
                    <span>{fix.teamA}</span>
                    <span className="text-[10.5px] font-medium text-[#64748B]">vs</span>
                    <TeamFlag team={fix.teamB} size={18} />
                    <span>{fix.teamB}</span>
                  </div>
                  <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                    #{fix.position} in queue
                  </span>
                </div>
                <p className="mt-1 truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  {fix.teamAName} vs {fix.teamBName} · {fix.venue}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {completed.length > 0 && (
        <section className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
            <div className="flex items-center gap-2">
              <Trophy className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" aria-hidden="true" />
              <h3 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                Completed Matches
              </h3>
            </div>
            <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
              {completed.length} archived
            </span>
          </div>

          <ul className="max-h-[420px] divide-y divide-[#E2E8F0] overflow-y-auto dark:divide-[#30363D]">
            {completed.map((m) => {
              const s1 = m.inningsScores?.find((s) => s.innings === 1);
              const s2 = m.inningsScores?.find((s) => s.innings === 2);
              const isSelected = selectedMatchId === m.id;
              return (
                <li key={m.id}>
                  <button
                    type="button"
                    onClick={() => onSelectMatch?.(m.id)}
                    className={`w-full px-4 py-2.5 text-left text-xs transition ${
                      isSelected
                        ? "border-l-2 border-[#DC2626] bg-[#EBEEF2] dark:border-[#EF4444] dark:bg-[#21262D]"
                        : "hover:bg-[#EBEEF2]/70 dark:hover:bg-[#21262D]/60"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">{m.id}</span>
                      <span className="font-semibold tabular-nums text-[#475569] dark:text-[#94A3B8]">
                        {m.teamA} {s1 ? `${s1.runs}/${s1.wickets}` : "—"} · {m.teamB}{" "}
                        {s2 ? `${s2.runs}/${s2.wickets}` : "—"}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2">
                      {m.result ? (
                        <p className="text-[11px] font-medium text-[#15803D] dark:text-[#10B981]">
                          {m.result}
                        </p>
                      ) : (
                        <span />
                      )}
                      {m.completedAt && (
                        <span className="text-[10px] tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                          {new Date(m.completedAt).toLocaleString([], {
                            month: "short",
                            day: "numeric",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}

export function SquadsTab({ stats }: { stats: MatchStatsSnapshot | null }) {
  const teamA = stats?.teamA ?? "IND";
  const teamB = stats?.teamB ?? "AUS";
  const [selectedTeam, setSelectedTeam] = useState<string>(teamA);
  const activeTeam = selectedTeam === teamB ? teamB : teamA;
  const lineup = getTeamBattingLineup(activeTeam);
  const teamPlayers = getTeamPlayers(activeTeam);
  const teamMeta = getTeamInfo(activeTeam);
  const battingInnings = stats?.innings.find((i) => i.battingTeam === activeTeam);

  const roleLabel = (name: string) => {
    const p = teamPlayers.find((pl) => pl.name === name);
    if (p) {
      return p.role === "allrounder"
        ? "All-rounder"
        : p.role === "wicketkeeper"
          ? "Wicketkeeper"
          : p.role === "bowler"
            ? "Bowler"
            : "Batter";
    }
    return `${getBatterStyle(name)}${getBowlerStyle(name) !== "BOWL" ? ` · ${getBowlerStyle(name)}` : ""}`;
  };

  return (
    <section className="editorial-card overflow-hidden">
      <div className="grid grid-cols-2 divide-x divide-[#E2E8F0] border-b border-[#E2E8F0] dark:divide-[#30363D] dark:border-[#30363D]">
        {[teamA, teamB].map((team) => {
          const active = activeTeam === team;
          return (
            <button
              key={team}
              type="button"
              onClick={() => setSelectedTeam(team)}
              className={`flex items-center justify-center gap-2 py-2.5 text-xs font-bold transition ${
                active
                  ? "border-b-2 border-[#DC2626] bg-[#EBEEF2] text-[#111827] dark:border-[#EF4444] dark:bg-[#21262D] dark:text-[#F8FAFC]"
                  : "border-b-2 border-transparent text-[#64748B] hover:bg-[#EBEEF2]/60 dark:text-[#94A3B8] dark:hover:bg-[#21262D]/60"
              }`}
            >
              <TeamFlag team={team} size={20} />
              <span>{team} XI</span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 text-xs font-semibold text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
        <div className="flex items-center gap-2">
          <Users className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Playing XI — {teamMeta?.name ?? activeTeam}</span>
        </div>
        <span className="text-[10.5px] uppercase tracking-wide">
          {teamMeta?.membership === "associate" ? "Associate · Demo" : "Demo Roster"}
        </span>
      </div>

      <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
        {lineup.map((name, idx) => {
          const batStat = battingInnings?.batters.find((b) => b.name === name);
          const meta = teamPlayers.find((pl) => pl.name === name);
          const tag =
            meta?.isCaptain && meta?.isWicketkeeper
              ? " (C & WK)"
              : meta?.isCaptain
                ? " (C)"
                : meta?.isWicketkeeper
                  ? " (WK)"
                  : "";
          return (
            <li key={name} className="flex items-center justify-between px-4 py-2.5 text-xs">
              <div className="flex items-center gap-2.5">
                <span className="w-5 text-right font-semibold tabular-nums text-[#64748B]">
                  {idx + 1}.
                </span>
                <PlayerAvatar
                  playerId={meta?.id}
                  team={activeTeam}
                  name={name}
                  imageUrl={meta?.imageUrl}
                  shape="circle"
                  className="h-6 w-6 sm:h-7 sm:w-7"
                />
                <div>
                  <p className="font-semibold text-[#111827] dark:text-[#F8FAFC]">
                    {name}
                    {tag && (
                      <span className="text-[10.5px] font-bold text-[#64748B] dark:text-[#94A3B8]">
                        {tag}
                      </span>
                    )}
                    {batStat && !batStat.out && (
                      <span className="ml-1 text-[#DC2626] dark:text-[#EF4444]">*</span>
                    )}
                  </p>
                  <p className="text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">{roleLabel(name)}</p>
                </div>
              </div>
              {batStat ? (
                <span className="tabular-nums text-[11px] font-semibold text-[#111827] dark:text-[#F8FAFC]">
                  {batStat.runs} ({batStat.ballsFaced})
                  {batStat.out && (
                    <span className="ml-1.5 text-[10px] font-normal text-[#64748B]">OUT</span>
                  )}
                </span>
              ) : (
                <span className="text-[10.5px] text-[#64748B]">Yet to bat</span>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function OversTab({
  balls,
  stats,
}: {
  balls: BallEvent[];
  stats: MatchStatsSnapshot | null;
}) {
  const [selectedInnings, setSelectedInnings] = useState<number | null>(null);
  const inningsList = stats?.innings ?? [];
  const activeInnings =
    (selectedInnings !== null
      ? inningsList.find((i) => i.innings === selectedInnings)
      : undefined) ??
    (inningsList.length > 0 ? inningsList[inningsList.length - 1] : null);
  const oversSummary = [...(activeInnings?.overByOver ?? [])].reverse();
  const currentLoop = stats?.loopCount ?? balls[0]?.loopCount ?? 1;

  if (!activeInnings || oversSummary.length === 0) {
    return (
      <section className="editorial-card p-8 text-center">
        <Clock className="mx-auto h-6 w-6 text-[#64748B]" aria-hidden="true" />
        <p className="mt-2 text-sm font-semibold text-[#111827] dark:text-[#F8FAFC]">
          No overs yet
        </p>
        <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
          Over-by-over ball pills appear once deliveries are recorded.
        </p>
      </section>
    );
  }

  return (
    <section className="editorial-card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-[#475569] dark:text-[#94A3B8]" aria-hidden="true" />
          <h2 className="text-[14px] font-bold text-[#111827] dark:text-[#F8FAFC]">
            Overs — {activeInnings.battingTeam}
          </h2>
          {inningsList.length > 1 && (
            <div className="ml-2 flex border border-[#D5DAE0] dark:border-[#30363D]">
              {inningsList.map((inn) => (
                <button
                  key={inn.innings}
                  type="button"
                  onClick={() => setSelectedInnings(inn.innings)}
                  className={`px-2 py-0.5 text-[10.5px] font-bold uppercase ${
                    inn.innings === activeInnings.innings
                      ? "bg-[#DC2626] text-white"
                      : "text-[#475569] hover:bg-slate-100 dark:text-[#94A3B8] dark:hover:bg-[#21262D]"
                  }`}
                >
                  {inn.battingTeam}
                </button>
              ))}
            </div>
          )}
        </div>
        <span className="text-xs font-bold tabular-nums text-[#475569] dark:text-[#94A3B8]">
          {activeInnings.runs}/{activeInnings.wickets} ({activeInnings.overs})
        </span>
      </div>

      {/* Column Headers matching crisp cricket over table */}
      <div className="grid grid-cols-[72px_1fr_56px] border-b border-[#E2E8F0] bg-[#ECEFF3]/70 text-[11px] font-semibold text-[#475569] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
        <div className="px-3 py-2 text-center">Overs</div>
        <div className="px-3 py-2">Balls</div>
        <div className="px-3 py-2 text-center">Runs</div>
      </div>

      <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
        {oversSummary.map((o) => {
          const overBalls = balls
            .filter(
              (b) =>
                b.loopCount === currentLoop &&
                b.innings === activeInnings.innings &&
                b.over === o.over,
            )
            .sort((a, b) => a.seq - b.seq);
          const lastBall = overBalls[overBalls.length - 1] ?? null;
          const bowlers = Array.from(new Set(overBalls.map((b) => b.bowler)));
          const batters = Array.from(new Set(overBalls.map((b) => b.batter)));
          const matchupLabel =
            bowlers.length > 0 && batters.length > 0
              ? `${bowlers.join(" / ")} to ${batters.join(" & ")}`
              : null;

          return (
            <li
              key={o.over}
              className="grid grid-cols-[72px_1fr_56px] items-stretch"
            >
              {/* Over number + score at end of over */}
              <div className="flex flex-col items-center justify-center border-r border-dashed border-[#D5DAE0] px-2 py-3 text-center dark:border-[#30363D]">
                <span className="text-[12.5px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                  Ov {o.over}
                </span>
                <span className="mt-0.5 text-[11px] font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                  {lastBall ? `${lastBall.score.runs}-${lastBall.score.wickets}` : "—"}
                </span>
              </div>

              {/* Bowler-to-batters line + rounded ball pills */}
              <div className="min-w-0 px-3.5 py-3">
                {matchupLabel && (
                  <p className="mb-2 truncate text-[12px] font-medium text-[#475569] dark:text-[#CBD5E1]">
                    {matchupLabel}
                  </p>
                )}
                <div className="flex flex-wrap items-center gap-1.5">
                  {overBalls.length > 0 ? (
                    overBalls.map((b) => {
                      const badge = ballBadge(b);
                      const isDot = b.legal && !b.isWicket && b.totalRuns === 0;
                      return (
                        <span
                          key={b.seq}
                          className={`flex h-7 min-w-[28px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold tabular-nums ${badge.className}`}
                        >
                          {isDot ? "•" : badge.label}
                        </span>
                      );
                    })
                  ) : (
                    <span className="text-[11px] text-[#64748B]">
                      Earlier over (extras: {o.extras})
                    </span>
                  )}
                </div>
              </div>

              {/* Runs total */}
              <div className="flex flex-col items-center justify-center border-l border-dashed border-[#D5DAE0] px-2 py-3 text-center dark:border-[#30363D]">
                <span className="text-[14px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                  {o.runs}
                </span>
                {o.wickets > 0 && (
                  <span className="text-[10px] font-bold text-[#DC2626] dark:text-[#EF4444]">
                    {o.wickets}W
                  </span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function GraphsTab({ stats }: { stats: MatchStatsSnapshot | null }) {
  const inn1 = stats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = stats?.innings.find((i) => i.innings === 2) ?? null;
  const oversLimit = stats?.oversLimit ?? 20;

  const toCumulative = (overByOver: Array<{ over: number; runs: number }>) => {
    let total = 0;
    return overByOver.map((o) => {
      total += o.runs;
      return { over: o.over, total };
    });
  };

  const c1 = inn1 ? toCumulative(inn1.overByOver ?? []) : [];
  const c2 = inn2 ? toCumulative(inn2.overByOver ?? []) : [];
  const maxRuns = Math.max(
    40,
    c1[c1.length - 1]?.total ?? 0,
    c2[c2.length - 1]?.total ?? 0,
  );

  const width = 420;
  const height = 180;
  const padX = 28;
  const padY = 18;
  const xFor = (over: number) =>
    padX + (Math.min(over, oversLimit) / oversLimit) * (width - padX * 2);
  const yFor = (runs: number) =>
    height - padY - (runs / maxRuns) * (height - padY * 2);

  const toPolyline = (pts: Array<{ over: number; total: number }>) =>
    pts.length === 0
      ? ""
      : [`${xFor(0)},${yFor(0)}`, ...pts.map((p) => `${xFor(p.over)},${yFor(p.total)}`)].join(" ");

  return (
    <div className="space-y-2.5">
      {/* Cumulative Worm Chart */}
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-[#1D4ED8] dark:text-[#3B82F6]" aria-hidden="true" />
            <h2 className="text-[14.5px] font-bold text-[#111827] dark:text-[#F8FAFC]">
              Worm Chart (Cumulative Runs)
            </h2>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-semibold">
            <span className="inline-flex items-center gap-1.5 text-[#1D4ED8] dark:text-[#3B82F6]">
              <span className="h-2 w-2 bg-[#1D4ED8] dark:bg-[#3B82F6]" />
              {stats?.teamA ?? "IND"}
            </span>
            {inn2 && (
              <span className="inline-flex items-center gap-1.5 text-[#DC2626] dark:text-[#EF4444]">
                <span className="h-2 w-2 bg-[#DC2626] dark:bg-[#EF4444]" />
                {stats?.teamB ?? "AUS"}
              </span>
            )}
          </div>
        </div>

        <div className="p-4">
          {c1.length === 0 && c2.length === 0 ? (
            <p className="py-10 text-center text-xs text-[#64748B]">
              Graph populates once the first over starts.
            </p>
          ) : (
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full" aria-label="Worm graph">
              {[0, 0.5, 1].map((f) => {
                const val = Math.round(maxRuns * f);
                const y = yFor(val);
                return (
                  <g key={f}>
                    <line
                      x1={padX}
                      x2={width - padX}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-[#E2E8F0] dark:text-[#30363D]"
                      strokeDasharray={f === 0 ? undefined : "3 3"}
                    />
                    <text
                      x={padX - 4}
                      y={y + 3}
                      textAnchor="end"
                      className="fill-[#64748B] text-[9px]"
                    >
                      {val}
                    </text>
                  </g>
                );
              })}

              {[0, 5, 10, 15, oversLimit].map((ov) => (
                <text
                  key={ov}
                  x={xFor(ov)}
                  y={height - 4}
                  textAnchor="middle"
                  className="fill-[#64748B] text-[9px]"
                >
                  {ov}
                </text>
              ))}

              {c1.length > 0 && (
                <polyline
                  fill="none"
                  stroke="#3B82F6"
                  strokeWidth="2.5"
                  points={toPolyline(c1)}
                />
              )}
              {c2.length > 0 && (
                <polyline
                  fill="none"
                  stroke="#EF4444"
                  strokeWidth="2.5"
                  points={toPolyline(c2)}
                />
              )}
            </svg>
          )}
        </div>
      </section>

      {/* Run rate comparison */}
      <section className="editorial-card p-4">
        <h3 className="mb-3 text-xs font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
          Innings Comparison
        </h3>
        <div className="grid grid-cols-2 gap-3 text-xs">
          {[inn1, inn2].map((inn, i) => (
            <div
              key={i}
              className="border border-[#E2E8F0] bg-[#EBEEF2]/50 p-3 dark:border-[#30363D] dark:bg-[#0D1117]"
            >
              <p className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                {inn ? `${inn.battingTeam} (Inn ${inn.innings})` : `Inn ${i + 1}`}
              </p>
              {inn ? (
                <div className="mt-1.5 space-y-1 tabular-nums text-[#475569] dark:text-[#94A3B8]">
                  <p>
                    Score:{" "}
                    <strong className="text-[#111827] dark:text-[#F8FAFC]">
                      {inn.runs}/{inn.wickets} ({inn.overs})
                    </strong>
                  </p>
                  <p>
                    RR:{" "}
                    <strong className="text-[#111827] dark:text-[#F8FAFC]">
                      {inn.runRate.toFixed(2)}
                    </strong>
                  </p>
                  <p>
                    4s/6s:{" "}
                    <strong className="text-[#1D4ED8] dark:text-[#3B82F6]">{inn.fours}</strong> /{" "}
                    <strong className="text-[#6D28D9] dark:text-[#8B5CF6]">{inn.sixes}</strong>
                  </p>
                  <p>
                    Dots / Extras:{" "}
                    <strong className="text-[#111827] dark:text-[#F8FAFC]">
                      {inn.dots} / {inn.extras.total}
                    </strong>
                  </p>
                </div>
              ) : (
                <p className="mt-1.5 text-[#64748B]">Yet to bat</p>
              )}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
