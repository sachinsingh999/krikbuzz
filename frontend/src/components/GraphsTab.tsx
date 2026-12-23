import { useMemo, useState } from "react";
import type { BallEvent, MatchStatsSnapshot } from "../types";
import { PlayerAvatar } from "./TeamAssets";

type GraphSubTab = "ball_map" | "win_prob" | "partnerships" | "overs" | "run_rate" | "worm";

const SUB_TABS: Array<{ id: GraphSubTab; label: string }> = [
  { id: "ball_map", label: "Ball Map" },
  { id: "win_prob", label: "Win Probability" },
  { id: "partnerships", label: "Partnerships" },
  { id: "overs", label: "Overs" },
  { id: "run_rate", label: "Run Rate" },
  { id: "worm", label: "Worm" },
];

interface GraphsTabProps {
  stats: MatchStatsSnapshot | null;
  balls?: BallEvent[];
}

// Clean broadcast dual-blue palette matching reference screenshots (light & dark legible)
const SKY = "#0EA5E9"; // Chasing / Team B
const SKY_FILL = "#93C5FD";
const ROYAL = "#2563EB"; // Batting first / Team A
const ROYAL_LIGHT = "#93B4F5";
const ROYAL_FILL = "#A5B4FC";

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function computeWinProbTeamB(params: {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  target: number | null;
}): number {
  const maxBalls = Math.max(6, params.oversLimit * 6);
  const progress = clamp(params.legalBalls / maxBalls, 0, 1);
  const wktsLeft = Math.max(0, 10 - params.wickets);

  if (params.innings === 1) {
    const parRuns = params.oversLimit * 8.2 * progress;
    const runDelta = (params.runs - parRuns) / 42;
    const wktPenalty = (params.wickets - progress * 5) * 0.085;
    const teamAEdge = clamp(0.5 + runDelta * 0.28 - wktPenalty, 0.14, 0.86);
    return Math.round((1 - teamAEdge) * 100);
  }

  const target = params.target ?? 160;
  const runsNeeded = target - params.runs;
  const ballsLeft = Math.max(0, maxBalls - params.legalBalls);
  if (runsNeeded <= 0) return 100;
  if (ballsLeft === 0 || wktsLeft === 0) return 0;

  const rrr = (runsNeeded * 6) / ballsLeft;
  const parRrr = 7.5 + (10 - wktsLeft) * 0.52;
  const z = (parRrr - rrr) * 0.52 + (wktsLeft - 5) * 0.18;
  return Math.round(clamp((1 / (1 + Math.exp(-z))) * 100, 1, 99));
}

function smoothPath(points: Array<{ x: number; y: number }>): string {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const curr = points[i];
    const mx = (prev.x + curr.x) / 2;
    d += ` C ${mx} ${prev.y}, ${mx} ${curr.y}, ${curr.x} ${curr.y}`;
  }
  return d;
}

function Segmented<T extends string>({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: T; label: string }>;
  value: T;
  onChange: (next: T) => void;
}) {
  return (
    <div className="inline-flex rounded-md bg-[#F1F5F9] p-0.5 text-[11.5px] font-semibold dark:bg-[#0D1117]">
      {options.map((opt) => (
        <button
          key={opt.id}
          type="button"
          onClick={() => onChange(opt.id)}
          className={`rounded-[5px] px-2.5 py-1 transition ${
            value === opt.id
              ? "bg-white text-[#111827] shadow-sm dark:bg-[#21262D] dark:text-[#F8FAFC]"
              : "text-[#475569] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
          }`}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}

function LegendRow({
  teamA,
  teamB,
  showWickets = true,
  avgRr = false,
}: {
  teamA: string;
  teamB: string;
  showWickets?: boolean;
  avgRr?: boolean;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center gap-4 text-[12px] font-medium text-[#111827] dark:text-[#E2E8F0]">
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: SKY }} />
        {teamB}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: ROYAL }} />
        {teamA}
      </span>
      {showWickets && (
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-[#111827] dark:bg-white" />
          Wickets
        </span>
      )}
      {avgRr && (
        <span className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-[#111827] dark:border-white" />
          Avg RR
        </span>
      )}
    </div>
  );
}

export function GraphsTab({ stats, balls = [] }: GraphsTabProps) {
  const [subTab, setSubTab] = useState<GraphSubTab>("win_prob");
  const [filter, setFilter] = useState<"both" | "a" | "b">("both");
  const [chartStyle, setChartStyle] = useState<"area" | "line">("area");
  const [inningsPick, setInningsPick] = useState<1 | 2>(1);

  const inn1 = stats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = stats?.innings.find((i) => i.innings === 2) ?? null;
  const teamA = inn1?.battingTeam ?? stats?.teamA ?? "TEAM A";
  const teamB = inn2?.battingTeam ?? stats?.teamB ?? "TEAM B";
  const oversLimit = stats?.oversLimit ?? 20;
  const currentLoop = stats?.loopCount ?? balls[0]?.loopCount ?? 1;

  const loopBalls = useMemo(
    () => balls.filter((b) => b.loopCount === currentLoop).sort((a, b) => a.seq - b.seq),
    [balls, currentLoop],
  );

  // Win probability series
  const winProbSeries = useMemo(() => {
    const target = inn1 ? inn1.runs + 1 : null;
    const pts: Array<{
      innings: number;
      teamAProb: number;
      teamBProb: number;
      isWicket: boolean;
      label: string;
    }> = [{ innings: 1, teamAProb: 50, teamBProb: 50, isWicket: false, label: "Start" }];

    let l1 = 0;
    let l2 = 0;
    let hasInn2 = false;

    loopBalls.forEach((b, i) => {
      if (b.innings === 1) {
        if (b.legal) l1 += 1;
      } else {
        hasInn2 = true;
        if (b.legal) l2 += 1;
      }
      if (!b.isWicket && i % 2 !== 0 && i !== loopBalls.length - 1) return;

      const teamBProb = computeWinProbTeamB({
        innings: b.innings,
        runs: b.score.runs,
        wickets: b.score.wickets,
        legalBalls: b.innings === 1 ? l1 : l2,
        oversLimit,
        target,
      });
      pts.push({
        innings: b.innings,
        teamAProb: 100 - teamBProb,
        teamBProb,
        isWicket: b.isWicket,
        label: `${b.innings === 1 ? teamA : teamB} ${b.score.runs}/${b.score.wickets} (${b.score.overs})`,
      });
    });

    const splitIdx = hasInn2 ? pts.findIndex((p) => p.innings === 2) : -1;
    return { pts, splitIdx };
  }, [loopBalls, inn1, oversLimit, teamA, teamB]);

  // Over-by-over series
  const overSeries1 = useMemo(() => {
    let total = 0;
    return (inn1?.overByOver ?? []).map((o) => {
      total += o.runs;
      return { over: o.over, runs: o.runs, wickets: o.wickets, total, rr: total / o.over };
    });
  }, [inn1]);

  const overSeries2 = useMemo(() => {
    let total = 0;
    return (inn2?.overByOver ?? []).map((o) => {
      total += o.runs;
      return { over: o.over, runs: o.runs, wickets: o.wickets, total, rr: total / o.over };
    });
  }, [inn2]);

  // Partnerships with exact per-batter run & ball contributions
  const partnerships = useMemo(() => {
    const build = (innNum: 1 | 2) => {
      const innBalls = loopBalls.filter((b) => b.innings === innNum);
      const list: Array<{
        wicketNo: number;
        totalRuns: number;
        totalBalls: number;
        left: { name: string; runs: number; balls: number };
        right: { name: string; runs: number; balls: number };
      }> = [];
      if (innBalls.length === 0) return list;

      let totalRuns = 0;
      let totalBalls = 0;
      const contrib = new Map<string, { runs: number; balls: number }>();
      let wicketNo = 1;

      const pushEntry = () => {
        const entries = Array.from(contrib.entries()).sort((a, b) => b[1].balls - a[1].balls);
        const [lName, lStat] = entries[0] ?? ["Batter 1", { runs: 0, balls: 0 }];
        const [rName, rStat] = entries[1] ?? ["Batter 2", { runs: 0, balls: 0 }];
        list.push({
          wicketNo,
          totalRuns,
          totalBalls,
          left: { name: lName, runs: lStat.runs, balls: lStat.balls },
          right: { name: rName, runs: rStat.runs, balls: rStat.balls },
        });
      };

      for (const b of innBalls) {
        totalRuns += b.totalRuns;
        if (b.legal) totalBalls += 1;
        const curr = contrib.get(b.batter) ?? { runs: 0, balls: 0 };
        curr.runs += b.runsOffBat;
        if (b.extraType !== "wide") curr.balls += 1;
        contrib.set(b.batter, curr);

        if (b.isWicket) {
          pushEntry();
          totalRuns = 0;
          totalBalls = 0;
          contrib.clear();
          wicketNo += 1;
        }
      }
      if (totalRuns > 0 || totalBalls > 0) pushEntry();
      return list;
    };

    return { 1: build(1), 2: build(2) };
  }, [loopBalls]);

  const activeInnings: 1 | 2 = inningsPick === 2 && inn2 ? 2 : 1;
  const mapBalls = loopBalls.filter((b) => b.innings === activeInnings);
  const mapOvers = Array.from(new Set(mapBalls.map((b) => b.over))).sort((a, b) => b - a);
  const avgRunRate = useMemo(() => {
    const all = [...overSeries1, ...overSeries2];
    if (all.length === 0) return 0;
    return all.reduce((s, o) => s + o.runs, 0) / all.length;
  }, [overSeries1, overSeries2]);

  const maxPartnershipRuns = Math.max(
    10,
    ...partnerships[activeInnings].map((p) => p.totalRuns),
  );

  return (
    <div className="editorial-card overflow-hidden">
      {/* Clean single-row scrollable sub-navigation attached to the card */}
      <div
        role="tablist"
        aria-label="Graph views"
        className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] px-2.5 py-2 dark:border-[#30363D] sm:px-4"
      >
        {SUB_TABS.map((t) => {
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(t.id)}
              className={`shrink-0 whitespace-nowrap rounded-full px-3 py-1 text-[11.5px] font-semibold transition ${
                active
                  ? "bg-[#DC2626] text-white dark:bg-[#EF4444]"
                  : "text-[#475569] hover:bg-[#E2E8F0]/70 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#21262D] dark:hover:text-white"
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Chart / Map body */}
      <section className="p-3 sm:p-4">
        {/* 1. WIN PROBABILITY */}
        {subTab === "win_prob" && (
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "both", label: "Both" },
                  { id: "a", label: teamA },
                  { id: "b", label: teamB },
                ]}
              />
              <Segmented
                value={chartStyle}
                onChange={setChartStyle}
                options={[
                  { id: "area", label: "Area" },
                  { id: "line", label: "Line" },
                ]}
              />
            </div>

            {winProbSeries.pts.length <= 1 ? (
              <div className="flex h-56 items-center justify-center text-xs text-[#64748B]">
                Win probability populates once deliveries are bowled.
              </div>
            ) : (() => {
              const W = 500;
              const H = 260;
              const pL = 32;
              const pR = 10;
              const pT = 24;
              const pB = 30;
              const plotW = W - pL - pR;
              const plotH = H - pT - pB;
              const lastIdx = Math.max(1, winProbSeries.pts.length - 1);
              const x = (i: number) => pL + (i / lastIdx) * plotW;
              const y = (pct: number) => pT + ((100 - pct) / 100) * plotH;

              const bPts = winProbSeries.pts.map((p, i) => ({ x: x(i), y: y(p.teamBProb) }));
              const aPts = winProbSeries.pts.map((p, i) => ({ x: x(i), y: y(p.teamAProb) }));
              const bPath = smoothPath(bPts);
              const aPath = smoothPath(aPts);
              const splitX = winProbSeries.splitIdx > 0 ? x(winProbSeries.splitIdx) : null;

              return (
                <>
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-label="Win Probability chart">
                    <text x={pL - 10} y={13} textAnchor="middle" className="fill-[#475569] text-[12px] font-semibold dark:fill-[#94A3B8]">
                      %
                    </text>

                    {/* Background Area Fills */}
                    {chartStyle === "area" && filter === "both" && (
                      <>
                        <rect x={pL} y={y(100)} width={plotW} height={plotH} fill={ROYAL_FILL} fillOpacity="0.65" />
                        <path
                          d={`${bPath} L ${x(lastIdx)} ${y(0)} L ${x(0)} ${y(0)} Z`}
                          fill={SKY_FILL}
                          fillOpacity="0.72"
                        />
                      </>
                    )}
                    {chartStyle === "area" && filter === "b" && (
                      <path d={`${bPath} L ${x(lastIdx)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill={SKY_FILL} fillOpacity="0.7" />
                    )}
                    {chartStyle === "area" && filter === "a" && (
                      <path d={`${aPath} L ${x(lastIdx)} ${y(0)} L ${x(0)} ${y(0)} Z`} fill={ROYAL_FILL} fillOpacity="0.65" />
                    )}

                    {/* Dashed Gridlines */}
                    {[0, 25, 50, 75, 100].map((v) => (
                      <g key={v}>
                        <line
                          x1={pL}
                          x2={W - pR}
                          y1={y(v)}
                          y2={y(v)}
                          stroke={v === 100 ? ROYAL : "#94A3B8"}
                          strokeWidth={v === 100 ? 1.5 : 0.8}
                          strokeOpacity={v === 100 ? 0.9 : 0.35}
                          strokeDasharray={v === 0 || v === 100 ? undefined : "3 3"}
                        />
                        <text x={pL - 7} y={y(v) + 4} textAnchor="end" className="fill-[#64748B] text-[10.5px] tabular-nums">
                          {v}
                        </text>
                      </g>
                    ))}

                    {/* Innings break vertical line */}
                    {splitX !== null && (
                      <line x1={splitX} x2={splitX} y1={pT} y2={H - pB} stroke="#FFFFFF" strokeWidth="1.4" opacity="0.85" />
                    )}

                    {/* Curves */}
                    {(filter === "both" || filter === "b") && (
                      <path d={bPath} fill="none" stroke={SKY} strokeWidth="1.8" />
                    )}
                    {filter === "a" && (
                      <path d={aPath} fill="none" stroke={ROYAL} strokeWidth="2" />
                    )}

                    {/* Wicket markers */}
                    {winProbSeries.pts.map((pt, i) => {
                      if (!pt.isWicket) return null;
                      if (filter === "both" && pt.innings === 1) {
                        return (
                          <circle key={i} cx={x(i)} cy={y(100)} r="3.8" fill={ROYAL}>
                            <title>{pt.label} · WICKET</title>
                          </circle>
                        );
                      }
                      const cy = filter === "a" ? y(pt.teamAProb) : y(pt.teamBProb);
                      return (
                        <circle key={i} cx={x(i)} cy={cy} r="3.8" fill={filter === "a" ? ROYAL : SKY}>
                          <title>{pt.label} · WICKET</title>
                        </circle>
                      );
                    })}

                    {/* X-axis labels */}
                    <text
                      x={splitX ? (pL + splitX) / 2 : (pL + W - pR) / 2}
                      y={H - 8}
                      textAnchor="middle"
                      className="fill-[#64748B] text-[11px] font-medium"
                    >
                      1st Inn ({teamA})
                    </text>
                    {splitX !== null && (
                      <text
                        x={(splitX + W - pR) / 2}
                        y={H - 8}
                        textAnchor="middle"
                        className="fill-[#64748B] text-[11px] font-medium"
                      >
                        2nd Inn ({teamB})
                      </text>
                    )}
                  </svg>
                  <LegendRow teamA={teamA} teamB={teamB} />
                </>
              );
            })()}
          </div>
        )}

        {/* 2. PARTNERSHIPS (exact mirror of screenshot 2) */}
        {subTab === "partnerships" && (
          <div>
            <div className="mb-4">
              <Segmented
                value={String(activeInnings) as "1" | "2"}
                onChange={(v) => setInningsPick(v === "2" ? 2 : 1)}
                options={[
                  { id: "1", label: `${teamA} (1st Inn)` },
                  ...(inn2 ? [{ id: "2" as const, label: `${teamB} (2nd Inn)` }] : []),
                ]}
              />
            </div>

            {partnerships[activeInnings].length === 0 ? (
              <div className="py-12 text-center text-xs text-[#64748B]">No partnerships yet.</div>
            ) : (
              <div className="space-y-2.5">
                {partnerships[activeInnings].map((p) => {
                  const totalBarPct = Math.max(8, (p.totalRuns / maxPartnershipRuns) * 100);
                  const sumBat = Math.max(1, p.left.runs + p.right.runs);
                  const leftShare = (p.left.runs / sumBat) * 100;
                  const rightShare = 100 - leftShare;
                  return (
                    <div
                      key={p.wicketNo}
                      className="grid grid-cols-1 items-center gap-1.5 rounded-sm border-b border-[#E2E8F0] pb-2.5 last:border-b-0 last:pb-0 dark:border-[#30363D] sm:grid-cols-[1fr_1.15fr_1fr] sm:gap-3 sm:border-b-0 sm:pb-0"
                    >
                      {/* Left Batter */}
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PlayerAvatar
                          team={activeInnings === 2 ? teamB : teamA}
                          name={p.left.name}
                          shape="circle"
                          className="h-7 w-7 sm:h-8 sm:w-8"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-[#111827] dark:text-[#F8FAFC]">
                            {p.left.name}
                          </p>
                          <p className="text-[11.5px] tabular-nums text-[#64748B]">
                            {p.left.runs} ({p.left.balls})
                          </p>
                        </div>
                      </div>

                      {/* Center Split Bar */}
                      <div className="flex flex-col items-center">
                        <span className="mb-1.5 text-[12px] font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                          {p.totalRuns} ({p.totalBalls})
                        </span>
                        <div className="flex w-full justify-center">
                          <div
                            className="flex h-2 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#21262D]"
                            style={{ width: `${totalBarPct}%` }}
                          >
                            <div
                              style={{ width: `${leftShare}%`, backgroundColor: ROYAL }}
                              className="h-full border-r border-white dark:border-[#161B22]"
                            />
                            <div
                              style={{ width: `${rightShare}%`, backgroundColor: ROYAL_LIGHT }}
                              className="h-full"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Right Batter */}
                      <div className="flex min-w-0 items-center justify-end gap-2.5 text-right">
                        <div className="min-w-0">
                          <p className="truncate text-[12px] font-medium text-[#111827] dark:text-[#F8FAFC]">
                            {p.right.name}
                          </p>
                          <p className="text-[11.5px] tabular-nums text-[#64748B]">
                            {p.right.runs} ({p.right.balls})
                          </p>
                        </div>
                        <PlayerAvatar
                          team={activeInnings === 2 ? teamB : teamA}
                          name={p.right.name}
                          shape="circle"
                          className="h-7 w-7 sm:h-8 sm:w-8"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 3. OVERS (Manhattan Bar Chart with dashed Avg RR & wicket dots) */}
        {subTab === "overs" && (
          <div>
            <div className="mb-2 flex items-center justify-between">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "both", label: "Both" },
                  { id: "a", label: teamA },
                  { id: "b", label: teamB },
                ]}
              />
            </div>

            {overSeries1.length === 0 && overSeries2.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-[#64748B]">
                No completed overs yet.
              </div>
            ) : (() => {
              const ovCount = Math.max(overSeries1.length, overSeries2.length, 6);
              const maxRuns = Math.max(14, ...overSeries1.map((o) => o.runs), ...overSeries2.map((o) => o.runs));
              const step = Math.ceil(maxRuns / 5 / 2) * 2 || 4;
              const yMax = step * 5;
              const W = Math.max(460, ovCount * 36);
              const H = 250;
              const pL = 34;
              const pR = 16;
              const pT = 26;
              const pB = 26;
              const plotW = W - pL - pR;
              const plotH = H - pT - pB;
              const y = (r: number) => pT + ((yMax - r) / yMax) * plotH;
              const slotW = plotW / ovCount;

              return (
                <>
                  <div className="overflow-x-auto">
                    <svg viewBox={`0 0 ${W} ${H}`} className="w-full min-w-[420px]" aria-label="Overs Manhattan chart">
                      <text x={4} y={13} className="fill-[#64748B] text-[11px] font-medium">Runs</text>

                      {[0, 1, 2, 3, 4, 5].map((k) => {
                        const val = step * k;
                        return (
                          <g key={k}>
                            <line
                              x1={pL}
                              x2={W - pR}
                              y1={y(val)}
                              y2={y(val)}
                              stroke="#CBD5E1"
                              strokeOpacity="0.6"
                              strokeDasharray={k === 0 ? undefined : "3 3"}
                            />
                            <text x={pL - 7} y={y(val) + 4} textAnchor="end" className="fill-[#64748B] text-[10px] tabular-nums">
                              {val}
                            </text>
                          </g>
                        );
                      })}

                      {/* Bars */}
                      {Array.from({ length: ovCount }, (_, i) => {
                        const ov = i + 1;
                        const o1 = filter !== "b" ? overSeries1.find((o) => o.over === ov) : undefined;
                        const o2 = filter !== "a" ? overSeries2.find((o) => o.over === ov) : undefined;
                        const cx = pL + slotW * i + slotW / 2;
                        const barW = filter === "both" && o1 && o2 ? Math.min(11, slotW * 0.34) : Math.min(14, slotW * 0.48);

                        return (
                          <g key={ov}>
                            {o1 && (
                              <g>
                                <rect
                                  x={filter === "both" && o2 ? cx - barW - 1.5 : cx - barW / 2}
                                  y={y(o1.runs)}
                                  width={barW}
                                  height={Math.max(2, y(0) - y(o1.runs))}
                                  rx="2"
                                  fill={ROYAL}
                                >
                                  <title>{teamA} Ov {ov}: {o1.runs}r{o1.wickets ? ` (${o1.wickets}W)` : ""}</title>
                                </rect>
                                {Array.from({ length: Math.min(o1.wickets, 3) }, (_, wi) => (
                                  <circle
                                    key={wi}
                                    cx={filter === "both" && o2 ? cx - barW / 2 - 1.5 : cx}
                                    cy={y(o1.runs) - 6 - wi * 7}
                                    r="2.6"
                                    fill={ROYAL}
                                  />
                                ))}
                              </g>
                            )}
                            {o2 && (
                              <g>
                                <rect
                                  x={filter === "both" && o1 ? cx + 1.5 : cx - barW / 2}
                                  y={y(o2.runs)}
                                  width={barW}
                                  height={Math.max(2, y(0) - y(o2.runs))}
                                  rx="2"
                                  fill={SKY}
                                >
                                  <title>{teamB} Ov {ov}: {o2.runs}r{o2.wickets ? ` (${o2.wickets}W)` : ""}</title>
                                </rect>
                                {Array.from({ length: Math.min(o2.wickets, 3) }, (_, wi) => (
                                  <circle
                                    key={wi}
                                    cx={filter === "both" && o1 ? cx + barW / 2 + 1.5 : cx}
                                    cy={y(o2.runs) - 6 - wi * 7}
                                    r="2.6"
                                    fill={SKY}
                                  />
                                ))}
                              </g>
                            )}
                            {ov % 2 === 0 && (
                              <text x={cx} y={H - 8} textAnchor="middle" className="fill-[#64748B] text-[10px] tabular-nums">
                                {ov}
                              </text>
                            )}
                          </g>
                        );
                      })}

                      {/* Dashed Avg RR Line */}
                      {avgRunRate > 0 && (
                        <line
                          x1={pL}
                          x2={W - pR}
                          y1={y(avgRunRate)}
                          y2={y(avgRunRate)}
                          stroke={ROYAL}
                          strokeWidth="1.5"
                          strokeDasharray="3 3"
                        />
                      )}
                    </svg>
                  </div>
                  <LegendRow teamA={teamA} teamB={teamB} avgRr />
                </>
              );
            })()}
          </div>
        )}

        {/* 4. RUN RATE (exact mirror of screenshot 4) */}
        {subTab === "run_rate" && (
          <div>
            <div className="mb-2">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "both", label: "Both" },
                  { id: "a", label: teamA },
                  { id: "b", label: teamB },
                ]}
              />
            </div>

            {overSeries1.length === 0 && overSeries2.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-[#64748B]">
                Run rate chart appears after Over 1.
              </div>
            ) : (() => {
              const W = 500;
              const H = 250;
              const pL = 34;
              const pR = 28;
              const pT = 26;
              const pB = 26;
              const maxRr = Math.max(15, ...overSeries1.map((o) => o.rr), ...overSeries2.map((o) => o.rr));
              const yMax = Math.ceil(maxRr / 5) * 5;
              const x = (ov: number) => pL + (ov / oversLimit) * (W - pL - pR);
              const y = (r: number) => pT + ((yMax - r) / yMax) * (H - pT - pB);
              const p1 = smoothPath([{ x: x(0), y: y(0) }, ...overSeries1.map((o) => ({ x: x(o.over), y: y(o.rr) }))]);
              const p2 = smoothPath([{ x: x(0), y: y(0) }, ...overSeries2.map((o) => ({ x: x(o.over), y: y(o.rr) }))]);

              return (
                <>
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-label="Run Rate chart">
                    <text x={4} y={13} className="fill-[#64748B] text-[11px] font-medium">Run Rate</text>
                    {Array.from({ length: 6 }, (_, k) => {
                      const val = Math.round((yMax / 5) * k);
                      return (
                        <g key={k}>
                          <line x1={pL} x2={W - pR} y1={y(val)} y2={y(val)} stroke="#CBD5E1" strokeOpacity="0.6" strokeDasharray={k === 0 ? undefined : "3 3"} />
                          <text x={pL - 7} y={y(val) + 4} textAnchor="end" className="fill-[#64748B] text-[10px] tabular-nums">{val}</text>
                        </g>
                      );
                    })}
                    {[0, 4, 8, 12, 16, oversLimit].map((ov) => (
                      <text key={ov} x={x(ov)} y={H - 8} textAnchor="middle" className="fill-[#64748B] text-[10px] tabular-nums">{ov}</text>
                    ))}
                    <text x={W - 4} y={H - 8} textAnchor="end" className="fill-[#64748B] text-[10.5px] font-medium">Ovs</text>

                    {filter !== "b" && overSeries1.length > 0 && <path d={p1} fill="none" stroke={ROYAL} strokeWidth="2" />}
                    {filter !== "a" && overSeries2.length > 0 && <path d={p2} fill="none" stroke={SKY} strokeWidth="2" />}
                    {filter !== "b" && overSeries1.map((o) => o.wickets > 0 ? <circle key={`r1-${o.over}`} cx={x(o.over)} cy={y(o.rr)} r="3.4" fill={ROYAL}><title>{teamA} Ov {o.over}: {o.rr.toFixed(2)} rpo ({o.wickets}W)</title></circle> : null)}
                    {filter !== "a" && overSeries2.map((o) => o.wickets > 0 ? <circle key={`r2-${o.over}`} cx={x(o.over)} cy={y(o.rr)} r="3.4" fill={SKY}><title>{teamB} Ov {o.over}: {o.rr.toFixed(2)} rpo ({o.wickets}W)</title></circle> : null)}
                  </svg>
                  <LegendRow teamA={teamA} teamB={teamB} />
                </>
              );
            })()}
          </div>
        )}

        {/* 5. WORM (exact mirror of screenshot 5) */}
        {subTab === "worm" && (
          <div>
            <div className="mb-2">
              <Segmented
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "both", label: "Both" },
                  { id: "a", label: teamA },
                  { id: "b", label: teamB },
                ]}
              />
            </div>

            {overSeries1.length === 0 && overSeries2.length === 0 ? (
              <div className="flex h-56 items-center justify-center text-xs text-[#64748B]">
                Worm chart appears after Over 1.
              </div>
            ) : (() => {
              const W = 500;
              const H = 250;
              const pL = 34;
              const pR = 28;
              const pT = 26;
              const pB = 26;
              const maxRuns = Math.max(80, overSeries1[overSeries1.length - 1]?.total ?? 0, overSeries2[overSeries2.length - 1]?.total ?? 0);
              const yMax = Math.ceil(maxRuns / 40) * 40;
              const x = (ov: number) => pL + (Math.min(ov, oversLimit) / oversLimit) * (W - pL - pR);
              const y = (r: number) => pT + ((yMax - r) / yMax) * (H - pT - pB);
              const p1 = smoothPath([{ x: x(0), y: y(0) }, ...overSeries1.map((o) => ({ x: x(o.over), y: y(o.total) }))]);
              const p2 = smoothPath([{ x: x(0), y: y(0) }, ...overSeries2.map((o) => ({ x: x(o.over), y: y(o.total) }))]);

              return (
                <>
                  <svg viewBox={`0 0 ${W} ${H}`} className="w-full" aria-label="Worm chart">
                    <text x={4} y={13} className="fill-[#64748B] text-[11px] font-medium">Runs</text>
                    {[0, 0.2, 0.4, 0.6, 0.8, 1].map((f, k) => {
                      const val = Math.round(yMax * f);
                      return (
                        <g key={k}>
                          <line x1={pL} x2={W - pR} y1={y(val)} y2={y(val)} stroke="#CBD5E1" strokeOpacity="0.6" strokeDasharray={k === 0 ? undefined : "3 3"} />
                          <text x={pL - 7} y={y(val) + 4} textAnchor="end" className="fill-[#64748B] text-[10px] tabular-nums">{val}</text>
                        </g>
                      );
                    })}
                    {[0, 4, 8, 12, 16, oversLimit].map((ov) => (
                      <text key={ov} x={x(ov)} y={H - 8} textAnchor="middle" className="fill-[#64748B] text-[10px] tabular-nums">{ov}</text>
                    ))}
                    <text x={W - 4} y={H - 8} textAnchor="end" className="fill-[#64748B] text-[10.5px] font-medium">Ovs</text>

                    {filter !== "b" && overSeries1.length > 0 && <path d={p1} fill="none" stroke={ROYAL} strokeWidth="2" />}
                    {filter !== "a" && overSeries2.length > 0 && <path d={p2} fill="none" stroke={SKY} strokeWidth="2" />}
                    {filter !== "b" && overSeries1.map((o) => o.wickets > 0 ? <circle key={`w1-${o.over}`} cx={x(o.over)} cy={y(o.total)} r="3.4" fill={ROYAL}><title>{teamA} Ov {o.over}: {o.total} ({o.wickets}W)</title></circle> : null)}
                    {filter !== "a" && overSeries2.map((o) => o.wickets > 0 ? <circle key={`w2-${o.over}`} cx={x(o.over)} cy={y(o.total)} r="3.4" fill={SKY}><title>{teamB} Ov {o.over}: {o.total} ({o.wickets}W)</title></circle> : null)}
                  </svg>
                  <LegendRow teamA={teamA} teamB={teamB} />
                </>
              );
            })()}
          </div>
        )}

        {/* 6. BALL MAP */}
        {subTab === "ball_map" && (() => {
          const activeInn = activeInnings === 2 ? inn2 : inn1;
          const activeTeamCode = activeInnings === 2 ? teamB : teamA;
          const maxOvRuns = Math.max(
            6,
            ...mapOvers.map((ov) =>
              mapBalls.filter((b) => b.over === ov).reduce((s, b) => s + b.totalRuns, 0),
            ),
          );
          return (
            <div>
              {/* Compact header: innings switcher (only when 2nd inn exists) or team label + score */}
              <div className="mb-2.5 flex items-center justify-between gap-2">
                {inn2 ? (
                  <Segmented
                    value={String(activeInnings) as "1" | "2"}
                    onChange={(v) => setInningsPick(v === "2" ? 2 : 1)}
                    options={[
                      { id: "1", label: `${teamA} (1st)` },
                      { id: "2", label: `${teamB} (2nd)` },
                    ]}
                  />
                ) : (
                  <span className="text-[12px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                    {activeTeamCode}{" "}
                    <span className="font-normal text-[#64748B] dark:text-[#94A3B8]">
                      · 1st Innings
                    </span>
                  </span>
                )}
                {activeInn && (
                  <span className="text-[12px] font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                    {activeInn.runs}/{activeInn.wickets}{" "}
                    <span className="font-normal text-[#64748B] dark:text-[#94A3B8]">
                      ({activeInn.overs})
                    </span>
                  </span>
                )}
              </div>

              {mapOvers.length === 0 ? (
                <p className="py-10 text-center text-xs text-[#64748B]">No deliveries yet.</p>
              ) : (
                <>
                  {/* Column headers */}
                  <div className="grid grid-cols-[44px_1fr_54px] items-center bg-[#EBEEF2] px-2.5 py-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:bg-[#21262D] dark:text-[#94A3B8]">
                    <span>Ov</span>
                    <span>Deliveries</span>
                    <span className="text-right">Runs</span>
                  </div>

                  <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                    {mapOvers.map((ov) => {
                      const ovBalls = mapBalls.filter((b) => b.over === ov);
                      const ovRuns = ovBalls.reduce((s, b) => s + b.totalRuns, 0);
                      const barPct = Math.round((ovRuns / maxOvRuns) * 100);
                      const isBigOver = ovRuns >= 15;
                      return (
                        <div
                          key={ov}
                          className="grid grid-cols-[44px_1fr_54px] items-center gap-2 px-2.5 py-2 text-xs"
                        >
                          <span className="font-bold tabular-nums text-[#475569] dark:text-[#94A3B8]">
                            {ov}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {ovBalls.map((b) => {
                              const cls = b.isWicket
                                ? "bg-[#DC2626] text-white"
                                : b.extraType !== "none"
                                  ? "bg-[#D97706] text-white"
                                  : b.runsOffBat === 6
                                    ? "bg-[#7C3AED] text-white"
                                    : b.runsOffBat === 4
                                      ? "bg-[#2563EB] text-white"
                                      : b.totalRuns === 0
                                        ? "bg-[#E2E8F0] text-[#475569] dark:bg-[#21262D] dark:text-[#94A3B8]"
                                        : "bg-[#334155] text-white dark:bg-[#475569]";
                              return (
                                <span
                                  key={b.seq}
                                  title={`${b.over}.${b.ballInOver} ${b.bowler} to ${b.batter}: ${b.totalRuns}r`}
                                  className={`flex h-6 min-w-[24px] items-center justify-center rounded-full px-1 text-[10.5px] font-bold tabular-nums ${cls}`}
                                >
                                  {b.isWicket
                                    ? "W"
                                    : b.extraType === "wide"
                                      ? "Wd"
                                      : b.extraType === "noball"
                                        ? "Nb"
                                        : b.totalRuns === 0
                                          ? "•"
                                          : b.totalRuns}
                                </span>
                              );
                            })}
                          </div>
                          <div className="flex flex-col items-end gap-1">
                            <span
                              className={`text-[12.5px] font-black leading-none tabular-nums ${
                                isBigOver
                                  ? "text-[#DC2626] dark:text-[#EF4444]"
                                  : "text-[#111827] dark:text-[#F8FAFC]"
                              }`}
                            >
                              {ovRuns}
                            </span>
                            <div className="h-1 w-9 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#21262D]">
                              <div
                                className={`h-full rounded-full ${
                                  isBigOver ? "bg-[#DC2626] dark:bg-[#EF4444]" : "bg-[#64748B] dark:bg-[#94A3B8]"
                                }`}
                                style={{ width: `${barPct}%` }}
                              />
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Subtle compact color key */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-end gap-3 border-t border-[#E2E8F0] pt-2 text-[10.5px] font-medium text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
                    {[
                      { label: "4", cls: "bg-[#2563EB]" },
                      { label: "6", cls: "bg-[#7C3AED]" },
                      { label: "W", cls: "bg-[#DC2626]" },
                      { label: "Ext", cls: "bg-[#D97706]" },
                    ].map((item) => (
                      <span key={item.label} className="inline-flex items-center gap-1">
                        <span className={`h-2 w-2 rounded-full ${item.cls}`} />
                        {item.label}
                      </span>
                    ))}
                  </div>
                </>
              )}
            </div>
          );
        })()}
      </section>

      {/* Subtle instructional caption underneath matching reference screenshots */}
      {(subTab === "overs" || subTab === "run_rate" || subTab === "worm") && (
        <ul className="list-disc space-y-1 border-t border-[#E2E8F0] px-4 py-2.5 pl-8 text-[11.5px] text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
          <li>
            {subTab === "overs"
              ? "Runs scored over-by-over with wicket markers above wicket overs."
              : subTab === "run_rate"
                ? "Cumulative run rate progression across the innings."
                : "Score progression over the innings with wicket markers."}
          </li>
          <li>X-axis shows overs, Y-axis shows {subTab === "run_rate" ? "run rate" : "runs"}.</li>
        </ul>
      )}
    </div>
  );
}
