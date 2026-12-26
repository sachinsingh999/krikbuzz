import { useState, type ReactNode } from "react";
import { BarChart3, MessageSquareText } from "lucide-react";
import type { BallEvent, MatchStatsSnapshot } from "../types";
import { ballBadge } from "./ballBadge";
import { getBowlerStyle, getTeamBattingLineup, resolvePlayerId } from "./playerMeta";
import { useOpenPlayer } from "./PlayerNavContext";
import { PlayerAvatar } from "./TeamAssets";

interface LiveCardViewProps {
  balls: BallEvent[];
  stats: MatchStatsSnapshot | null;
  loading: boolean;
  /** True when inspecting a completed archived match report. */
  isArchive?: boolean;
  /** Optional content rendered directly above Ball-by-Ball Commentary. */
  beforeCommentary?: ReactNode;
  /** Optional replacement content for the right column (desktop persistent live feed). */
  rightContent?: ReactNode;
}

const NON_BOWLER_WICKETS = new Set([
  "run out",
  "obstructing the field",
  "hit the ball twice",
  "timed out",
  "retired out",
]);

function computeOverEndSnapshot(allBalls: BallEvent[], endBall: BallEvent) {
  const upto = allBalls
    .filter(
      (b) =>
        b.loopCount === endBall.loopCount &&
        b.innings === endBall.innings &&
        b.seq <= endBall.seq,
    )
    .sort((a, b) => a.seq - b.seq);

  let overRuns = 0;
  let overWickets = 0;
  const overSeqBalls: Array<{ key: number; label: string; color: string }> = [];
  const batMap = new Map<string, { runs: number; balls: number; out: boolean; lastSeq: number }>();
  const bowlMap = new Map<string, { legalBalls: number; runs: number; wickets: number; overRuns: Map<number, number>; overLegal: Map<number, number> }>();

  for (const b of upto) {
    if (b.over === endBall.over) {
      overRuns += b.totalRuns;
      if (b.isWicket) overWickets += 1;
      const lbl = b.isWicket
        ? "W"
        : b.extraType === "wide"
          ? "Wd"
          : b.extraType === "noball"
            ? "Nb"
            : String(b.totalRuns);
      const clr = b.isWicket
        ? "text-[#DC2626] dark:text-[#EF4444]"
        : b.runsOffBat === 6
          ? "text-[#6D28D9] dark:text-[#A78BFA]"
          : b.runsOffBat === 4
            ? "text-[#1D4ED8] dark:text-[#60A5FA]"
            : b.extraType !== "none"
              ? "text-[#92400E] dark:text-[#F59E0B]"
              : "text-[#334155] dark:text-[#CBD5E1]";
      overSeqBalls.push({ key: b.seq, label: lbl, color: clr });
    }

    const bat = batMap.get(b.batter) ?? { runs: 0, balls: 0, out: false, lastSeq: 0 };
    bat.runs += b.runsOffBat;
    if (b.extraType !== "wide") bat.balls += 1;
    if (b.isWicket) bat.out = true;
    bat.lastSeq = b.seq;
    batMap.set(b.batter, bat);

    const bowl = bowlMap.get(b.bowler) ?? {
      legalBalls: 0,
      runs: 0,
      wickets: 0,
      overRuns: new Map<number, number>(),
      overLegal: new Map<number, number>(),
    };
    const bowlerCharged = b.extraType === "bye" || b.extraType === "legbye" ? 0 : b.totalRuns;
    bowl.runs += bowlerCharged;
    bowl.overRuns.set(b.over, (bowl.overRuns.get(b.over) ?? 0) + bowlerCharged);
    if (b.legal) {
      bowl.legalBalls += 1;
      bowl.overLegal.set(b.over, (bowl.overLegal.get(b.over) ?? 0) + 1);
    }
    if (b.isWicket && !NON_BOWLER_WICKETS.has((b.wicketType ?? "").toLowerCase())) {
      bowl.wickets += 1;
    }
    bowlMap.set(b.bowler, bowl);
  }

  const batters = Array.from(batMap.entries())
    .filter(([, s]) => !s.out)
    .sort((a, b) => b[1].lastSeq - a[1].lastSeq)
    .slice(0, 2)
    .map(([name, s]) => ({ name, runs: s.runs, balls: s.balls }));

  const bw = bowlMap.get(endBall.bowler);
  let maidens = 0;
  if (bw) {
    for (const [ov, lc] of bw.overLegal.entries()) {
      if (lc >= 6 && (bw.overRuns.get(ov) ?? 0) === 0) maidens += 1;
    }
  }
  const bowler = bw
    ? {
        name: endBall.bowler,
        overs: `${Math.floor(bw.legalBalls / 6)}.${bw.legalBalls % 6}`,
        maidens,
        runs: bw.runs,
        wickets: bw.wickets,
      }
    : null;

  return { overRuns, overWickets, overSeqBalls, batters, bowler };
}

function computeCurrentPartnership(allBalls: BallEvent[], innings: number, loopCount: number) {
  const innBalls = allBalls
    .filter((b) => b.loopCount === loopCount && b.innings === innings)
    .sort((a, b) => a.seq - b.seq);
  let runs = 0;
  let legalBalls = 0;
  for (let i = innBalls.length - 1; i >= 0; i--) {
    const b = innBalls[i];
    if (b.isWicket) break;
    runs += b.totalRuns;
    if (b.legal) legalBalls += 1;
  }
  return { runs, balls: legalBalls };
}

function estimateWinProbPct(params: {
  innings: number;
  runs: number;
  wickets: number;
  legalBalls: number;
  oversLimit: number;
  target: number | null;
}): { teamAPct: number; teamBPct: number } {
  const maxBalls = Math.max(6, params.oversLimit * 6);
  const progress = Math.max(0, Math.min(1, params.legalBalls / maxBalls));
  const wktsLeft = Math.max(0, 10 - params.wickets);

  if (params.innings === 1) {
    const parRuns = params.oversLimit * 8.2 * progress;
    const runDelta = (params.runs - parRuns) / 42;
    const wktPenalty = (params.wickets - progress * 5) * 0.085;
    const edgeA = Math.max(0.14, Math.min(0.86, 0.5 + runDelta * 0.28 - wktPenalty));
    const teamAPct = Math.round(edgeA * 100);
    return { teamAPct, teamBPct: 100 - teamAPct };
  }

  const target = params.target ?? 160;
  const needed = target - params.runs;
  const left = Math.max(0, maxBalls - params.legalBalls);
  if (needed <= 0) return { teamAPct: 0, teamBPct: 100 };
  if (left === 0 || wktsLeft === 0) return { teamAPct: 100, teamBPct: 0 };
  const rrr = (needed * 6) / left;
  const parRrr = 7.5 + (10 - wktsLeft) * 0.52;
  const z = (parRrr - rrr) * 0.52 + (wktsLeft - 5) * 0.18;
  const teamBPct = Math.round(Math.max(1, Math.min(99, (1 / (1 + Math.exp(-z))) * 100)));
  return { teamAPct: 100 - teamBPct, teamBPct };
}

function cleanCommentaryLine(raw: string, ball: BallEvent): string {
  // Strip repeated trailing score/over suffix saved by earlier fallback templates
  let text = raw
    .replace(/\s*[—-]\s*\d+\/\d+\s*\(\d+\.\d+\)\.?$/i, "")
    .replace(/\s+at\s+\d+\/\d+\s*\(\d+\.\d+\)\.?$/i, "")
    .trim();

  // Compact older persisted fallback sentences so bowler/batter aren't repeated verbatim
  if (/^WICKET!\s+.+\s+gets\s+.+\((.+)\)$/i.test(text)) {
    const how = text.match(/\((.+)\)$/)?.[1] ?? "out";
    return `OUT! ${how}.`;
  }
  if (/^Dot ball\b.*keeps\b/i.test(text)) {
    return "no run.";
  }
  const runMatch = text.match(/^(\d+)\s+runs?\s+by\s+.+\s+off\s+.+$/i);
  if (runMatch) {
    const n = Number(runMatch[1]);
    return `${n} run${n === 1 ? "" : "s"}.`;
  }
  if (/^FOUR!\s+.+\s+finds the boundary off\s+.+$/i.test(text)) {
    return "FOUR! Finds the boundary.";
  }
  if (/^SIX!\s+.+\s+launches\s+.+\s+over the ropes$/i.test(text)) {
    return "SIX! Over the ropes.";
  }
  const wideMatch = text.match(/^Wide ball from\s+.+,\s*(\d+)\s+extra/i);
  if (wideMatch) {
    const n = Number(wideMatch[1]);
    return `Wide, ${n} extra${n === 1 ? "" : "s"}.`;
  }
  const nbMatch = text.match(/^No-ball by\s+.+!\s*(\d+)\s+run/i);
  if (nbMatch) {
    const n = Number(nbMatch[1]);
    return `No ball, ${n} run${n === 1 ? "" : "s"}.`;
  }
  const byeMatch = text.match(/^(\d+)\s+(bye|legbye)\(s\)\s+taken off/i);
  if (byeMatch) {
    const n = Number(byeMatch[1]);
    const label = byeMatch[2].toLowerCase() === "legbye" ? "leg bye" : "bye";
    return `${n} ${label}${n === 1 ? "" : "s"}.`;
  }
  // If AI text started with "Bowler to Batter, ...", strip the duplicate prefix
  const prefix = `${ball.bowler} to ${ball.batter}`;
  if (text.toLowerCase().startsWith(prefix.toLowerCase())) {
    text = text.slice(prefix.length).replace(/^[,:\s—-]+/, "").trim();
  }
  return text || raw;
}

export function LiveCardView({
  balls,
  stats,
  loading,
  isArchive = false,
  beforeCommentary,
  rightContent,
}: LiveCardViewProps) {
  const openPlayer = useOpenPlayer();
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

  const otherRecentBowlerName =
    latestBall && liveInnings
      ? balls.find(
          (b) =>
            b.loopCount === latestBall.loopCount &&
            b.innings === liveInnings.innings &&
            b.bowler !== currentBowler?.name,
        )?.bowler
      : undefined;

  const previousBowler =
    (otherRecentBowlerName &&
      liveInnings?.bowlers.find((b) => b.name === otherRecentBowlerName)) ??
    liveInnings?.bowlers.find((b) => b.name !== currentBowler?.name) ??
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

  const currentLoop = stats?.loopCount ?? latestBall?.loopCount ?? 1;
  const pship = liveInnings
    ? computeCurrentPartnership(balls, liveInnings.innings, currentLoop)
    : { runs: 0, balls: 0 };
  const inn1Stats = stats?.innings.find((i) => i.innings === 1) ?? null;
  const wp = liveInnings
    ? estimateWinProbPct({
        innings: liveInnings.innings,
        runs: liveInnings.runs,
        wickets: liveInnings.wickets,
        legalBalls: liveInnings.legalBalls,
        oversLimit: stats?.oversLimit ?? 20,
        target: liveInnings.innings === 2 && inn1Stats ? inn1Stats.runs + 1 : null,
      })
    : { teamAPct: 50, teamBPct: 50 };
  const teamACode = stats?.teamA ?? "TEAM A";
  const teamBCode = stats?.teamB ?? "TEAM B";

  if (loading && balls.length === 0) {
    return (
      <div className="grid gap-0 lg:grid-cols-12 lg:gap-1.5" aria-busy="true" aria-label="Loading match">
        <div className="space-y-1.5 lg:col-span-7">
          <div className="editorial-card overflow-hidden">
            <div className="loading-progress-bar" aria-hidden="true" />
            <div className="space-y-2.5 p-3.5">
              <div className="skeleton-shimmer h-3.5 w-1/4" />
              <div className="flex items-center gap-3">
                <div className="skeleton-shimmer h-7 w-7 rounded-full" />
                <div className="skeleton-shimmer h-4 flex-1" />
                <div className="skeleton-shimmer h-4 w-16" />
              </div>
              <div className="flex items-center gap-3">
                <div className="skeleton-shimmer h-7 w-7 rounded-full" />
                <div className="skeleton-shimmer h-4 flex-1" />
                <div className="skeleton-shimmer h-4 w-16" />
              </div>
              <div className="skeleton-shimmer mt-2 h-8 w-full" />
            </div>
          </div>
          <div className="editorial-card space-y-3 p-3.5">
            <div className="flex items-center justify-between">
              <div className="skeleton-shimmer h-4 w-44" />
              <div className="skeleton-shimmer h-4 w-14" />
            </div>
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex items-start gap-3 border-t border-[#E2E8F0] pt-3 dark:border-[#30363D]">
                <div className="skeleton-shimmer h-7 w-7 shrink-0 rounded-full" />
                <div className="flex-1 space-y-1.5">
                  <div className="skeleton-shimmer h-3.5 w-2/5" />
                  <div className="skeleton-shimmer h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="hidden space-y-1.5 lg:col-span-5 lg:block">
          <div className="editorial-card space-y-2.5 p-4">
            <div className="skeleton-shimmer h-4 w-1/3" />
            <div className="skeleton-shimmer h-32 w-full" />
          </div>
          <div className="editorial-card space-y-2.5 p-4">
            <div className="skeleton-shimmer h-4 w-2/5" />
            <div className="skeleton-shimmer h-44 w-full" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid gap-0 lg:grid-cols-12 lg:items-start lg:gap-1.5">
      {/* LEFT COLUMN (7/12): Current Players, Ball-by-Ball Commentary */}
      <div className="min-w-0 lg:col-span-7 lg:space-y-1.5">
        {/* Current Players — shown only for active live matches (removed on completed matches) */}
        {!isArchive && liveInnings && (striker || nonStriker || currentBowler) && (
          <section className="editorial-card overflow-hidden p-2.5 sm:p-3.5">
            {/* Batters mini-table */}
            <div className="overflow-x-auto">
            <table className="w-full min-w-[290px] text-left text-[12px] sm:text-[13px]">
              <thead>
                <tr className="bg-[#EBEEF2] text-[11px] font-medium text-[#64748B] dark:bg-[#21262D] dark:text-[#94A3B8] sm:text-[12px]">
                  <th className="py-1.5 pl-2 pr-1.5 font-medium sm:pl-3 sm:pr-2">Batter</th>
                  <th className="w-8 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">R</th>
                  <th className="w-8 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">B</th>
                  <th className="w-7 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">4s</th>
                  <th className="w-7 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">6s</th>
                  <th className="w-14 py-1.5 pl-1 pr-2 text-right font-medium sm:w-auto sm:pl-2 sm:pr-3">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E2E8F0]/70 dark:divide-[#30363D]/70">
                {[
                  { player: striker, active: true },
                  { player: nonStriker, active: false },
                ].map(({ player, active }) =>
                  player ? (
                    <tr key={player.name}>
                      <td className="max-w-[140px] py-1.5 pl-2 pr-1.5 font-medium text-[#1D4ED8] dark:text-[#60A5FA] sm:max-w-none sm:pl-3 sm:pr-2">
                        <div className="flex min-w-0 items-center gap-2">
                          <PlayerAvatar
                            team={liveInnings.battingTeam}
                            name={player.name}
                            shape="circle"
                            className="h-6 w-6 sm:h-7 sm:w-7"
                          />
                          <button
                            type="button"
                            onClick={() => openPlayer?.(resolvePlayerId(liveInnings.battingTeam, player.name))}
                            className="truncate text-left hover:underline"
                          >
                            {player.name}
                            {active && <span className="ml-0.5"> *</span>}
                          </button>
                        </div>
                      </td>
                      <td className="px-1 py-2 text-right font-semibold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                        {player.runs}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                        {player.ballsFaced}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                        {player.fours}
                      </td>
                      <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                        {player.sixes}
                      </td>
                      <td className="py-2 pl-1 pr-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:pl-2 sm:pr-3">
                        {player.strikeRate.toFixed(1)}
                      </td>
                    </tr>
                  ) : null,
                )}
              </tbody>
            </table>
            </div>

            {/* Bowlers mini-table */}
            {(currentBowler || previousBowler) && (
              <div className="mt-2.5 overflow-x-auto">
              <table className="w-full min-w-[290px] text-left text-[12px] sm:text-[13px]">
                <thead>
                  <tr className="bg-[#EBEEF2] text-[11px] font-medium text-[#64748B] dark:bg-[#21262D] dark:text-[#94A3B8] sm:text-[12px]">
                    <th className="py-1.5 pl-2 pr-1.5 font-medium sm:pl-3 sm:pr-2">Bowler</th>
                    <th className="w-9 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">O</th>
                    <th className="w-7 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">M</th>
                    <th className="w-8 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">R</th>
                    <th className="w-7 px-1 py-1.5 text-right font-medium sm:w-auto sm:px-2">W</th>
                    <th className="w-12 py-1.5 pl-1 pr-2 text-right font-medium sm:w-auto sm:pl-2 sm:pr-3">ECO</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]/70 dark:divide-[#30363D]/70">
                  {[
                    { bowler: currentBowler, active: true },
                    { bowler: previousBowler, active: false },
                  ].map(({ bowler, active }) =>
                    bowler ? (
                      <tr key={bowler.name}>
                        <td className="max-w-[140px] py-1.5 pl-2 pr-1.5 font-medium text-[#1D4ED8] dark:text-[#60A5FA] sm:max-w-none sm:pl-3 sm:pr-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <PlayerAvatar
                              team={liveInnings.bowlingTeam}
                              name={bowler.name}
                              shape="circle"
                              className="h-6 w-6 sm:h-7 sm:w-7"
                            />
                            <button
                              type="button"
                              onClick={() => openPlayer?.(resolvePlayerId(liveInnings.bowlingTeam, bowler.name))}
                              className="truncate text-left hover:underline"
                            >
                              {bowler.name}
                              {active && <span className="ml-0.5"> *</span>}
                            </button>
                          </div>
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                          {bowler.overs}
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                          {bowler.maidens ?? 0}
                        </td>
                        <td className="px-1 py-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                          {bowler.runsConceded}
                        </td>
                        <td className="px-1 py-2 text-right font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:px-2">
                          {bowler.wickets}
                        </td>
                        <td className="py-2 pl-1 pr-2 text-right tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:pl-2 sm:pr-3">
                          {bowler.economy.toFixed(2)}
                        </td>
                      </tr>
                    ) : null,
                  )}
                </tbody>
              </table>
              </div>
            )}

            {/* Compact This Over / Final Over rail */}
            <div className="mt-2.5 flex min-h-[28px] items-center gap-1.5 overflow-x-auto pt-2.5">
              <span className="mr-1 shrink-0 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                {isArchive ? "Final Over" : "This Over"}
              </span>
              {thisOverBalls.map((b) => {
                const badge = ballBadge(b);
                const isNewest = !isArchive && b.seq === latestBall?.seq;
                return (
                  <span
                    key={b.seq}
                    className={`flex h-6 min-w-[24px] shrink-0 items-center justify-center rounded-full px-1 text-[10.5px] font-bold tabular-nums transition-transform duration-200 ${badge.className} ${
                      isNewest ? "animate-ball-in" : ""
                    }`}
                  >
                    {badge.label}
                  </span>
                );
              })}
              {!isArchive &&
                Array.from({ length: remainingSlots }).map((_, idx) => (
                  <span
                    key={`slot-${idx}`}
                    aria-hidden="true"
                    className="h-4 w-4 shrink-0 rounded-full border border-[#CBD5E1] dark:border-[#64748B]/70"
                  />
                ))}
            </div>

            {/* Compact P'SHIP + Win Probability bar */}
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px]">
              <span className="font-semibold text-[#475569] dark:text-[#94A3B8]">
                P&apos;SHIP{" "}
                <strong className="tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                  {pship.runs} ({pship.balls})
                </strong>
              </span>
              <div className="flex items-center gap-1.5 tabular-nums">
                <span className="font-bold text-[#2563EB] dark:text-[#60A5FA]">
                  {teamACode} {wp.teamAPct}%
                </span>
                <div className="flex h-1.5 w-16 overflow-hidden rounded-full bg-[#E2E8F0] dark:bg-[#21262D] sm:w-20">
                  <div
                    className="h-full bg-[#2563EB] transition-all duration-300"
                    style={{ width: `${wp.teamAPct}%` }}
                  />
                  <div
                    className="h-full bg-[#DC2626] transition-all duration-300"
                    style={{ width: `${wp.teamBPct}%` }}
                  />
                </div>
                <span className="font-bold text-[#DC2626] dark:text-[#EF4444]">
                  {wp.teamBPct}% {teamBCode}
                </span>
              </div>
            </div>
          </section>
        )}

        {beforeCommentary && (
          <div>{beforeCommentary}</div>
        )}

        {/* Ball-by-Ball Commentary Card (visually separated below players/summary) */}
        <section className="editorial-card mt-3 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3">
            <div className="flex items-center gap-2">
              <MessageSquareText className="h-4 w-4 text-slate-700 dark:text-slate-300" aria-hidden="true" />
              <h2 className="text-[15px] font-bold text-slate-900 dark:text-slate-100">Ball-by-Ball Commentary</h2>
            </div>
            <span className="rounded-none bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600 dark:bg-slate-800 dark:text-slate-300">
              {isArchive && balls.length === 0 ? "Archived" : `${balls.length} balls`}
            </span>
          </div>

          {balls.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                {isArchive ? "Ball-by-ball commentary archived" : "Waiting for the first ball…"}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {isArchive
                  ? "Full match report, Player of the Match, and awards are preserved above."
                  : "The live demo simulator bowls every 2.5 seconds."}
              </p>
            </div>
          ) : (
            <ol aria-label="Ball by ball feed">
              {balls.map((ball, idx) => {
                const badge = ballBadge(ball);
                const overDisplay = ball.legal
                  ? `${ball.over - 1}.${ball.ballInOver}`
                  : `${ball.over - 1}.${ball.ballInOver}`;
                const isEndOfOver = ball.legal && ball.ballInOver === 6;
                const overSnap = isEndOfOver ? computeOverEndSnapshot(balls, ball) : null;
                const nextOverBall = isEndOfOver
                  ? balls.find(
                      (b) =>
                        b.loopCount === ball.loopCount &&
                        b.innings === ball.innings &&
                        b.over === ball.over + 1,
                    ) ?? null
                  : null;
                const nextBowlerReturned = nextOverBall
                  ? balls.some(
                      (b) =>
                        b.loopCount === ball.loopCount &&
                        b.innings === ball.innings &&
                        b.over <= ball.over &&
                        b.bowler === nextOverBall.bowler,
                    )
                  : false;
                const nextBowlerStyle = nextOverBall ? getBowlerStyle(nextOverBall.bowler) : "";

                return (
                  <li key={ball.seq} className={!isArchive && idx === 0 ? "animate-event-pop" : ""}>
                    {isEndOfOver && nextOverBall && (
                      <div className="border-b border-[#E2E8F0] bg-[#F8FAFC] px-4 py-2 text-[11.5px] text-[#334155] dark:border-[#30363D] dark:bg-[#161B22] dark:text-[#CBD5E1]">
                        <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                          {nextOverBall.bowler}
                        </span>
                        {nextBowlerStyle && nextBowlerStyle !== "BOWL" ? (
                          <span className="text-[#64748B] dark:text-[#94A3B8]">
                            , {nextBowlerStyle.toLowerCase()},
                          </span>
                        ) : (
                          ","
                        )}{" "}
                        {nextBowlerReturned ? "returns into the attack" : "comes into the attack"}
                      </div>
                    )}
                    {isEndOfOver && overSnap && (
                      <div className="bg-[#EAECEF] px-4 py-2.5 text-xs dark:bg-[#21262D]">
                        {/* Top row: Over + score on left, ball-by-ball sequence + runs on right */}
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-black text-[#111827] dark:text-[#F8FAFC]">
                              Over {ball.over}
                            </span>
                            <span className="h-3.5 w-px bg-[#CBD5E1] dark:bg-[#475569]" aria-hidden="true" />
                            <span className="font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                              {ball.score.runs}-{ball.score.wickets}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-1.5 tabular-nums">
                            <span className="inline-flex items-center gap-1 text-[11px] font-bold">
                              {overSnap.overSeqBalls.map((ob) => (
                                <span key={ob.key} className={ob.color}>
                                  {ob.label}
                                </span>
                              ))}
                            </span>
                            <span className="text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1]">
                              ({overSnap.overRuns} {overSnap.overRuns === 1 ? "run" : "runs"})
                            </span>
                          </div>
                        </div>

                        {/* Bottom row: Batters at crease & bowler figures at end of over */}
                        <div className="mt-2 grid grid-cols-1 gap-1.5 border-t border-[#D5DAE0]/80 pt-2 sm:grid-cols-2 sm:gap-4 dark:border-[#30363D]">
                          <div className="space-y-0.5">
                            {overSnap.batters.map((bt) => (
                              <div
                                key={bt.name}
                                className="flex items-center justify-between gap-2 text-[11.5px]"
                              >
                                <span className="truncate font-semibold text-[#1E293B] dark:text-[#E2E8F0]">
                                  {bt.name}
                                </span>
                                <span className="shrink-0 font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                                  {bt.runs}* <span className="font-normal text-[#64748B] dark:text-[#94A3B8]">({bt.balls})</span>
                                </span>
                              </div>
                            ))}
                          </div>

                          {overSnap.bowler && (
                            <div className="flex items-center justify-between gap-2 text-[11.5px] sm:border-l sm:border-[#D5DAE0]/80 sm:pl-4 dark:sm:border-[#30363D]">
                              <span className="truncate font-semibold text-[#1E293B] dark:text-[#E2E8F0]">
                                {overSnap.bowler.name}
                              </span>
                              <span className="shrink-0 font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                                {overSnap.bowler.overs}-{overSnap.bowler.maidens}-{overSnap.bowler.runs}-{overSnap.bowler.wickets}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    <div className="flex items-start gap-2.5 border-b border-slate-100 px-3.5 py-2.5 last:border-b-0 hover:bg-slate-50/70 dark:border-[#30363D] dark:hover:bg-slate-800/40 sm:px-4">
                      <span className="mt-1 w-6 shrink-0 text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400">
                        {ball.legal && ball.ballInOver === 6 ? `${ball.over}.0` : overDisplay}
                      </span>

                      <div
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10.5px] font-bold tabular-nums ${badge.className} ${
                          !isArchive && idx === 0 ? "animate-ball-in" : ""
                        }`}
                      >
                        {badge.label}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            {ball.commentary ? (
                              <p className="text-[11.5px] leading-snug text-slate-700 dark:text-slate-300 sm:text-[12px]">
                                <strong className="font-bold text-slate-900 dark:text-slate-100">
                                  {ball.bowler} to {ball.batter},
                                </strong>{" "}
                                <span
                                  key={`cmt-${ball.seq}-${ball.commentary.slice(0, 14)}`}
                                  className={!isArchive && idx <= 1 ? "animate-commentary-in" : ""}
                                >
                                  {cleanCommentaryLine(ball.commentary, ball)}
                                </span>
                              </p>
                            ) : (
                              <p className="text-[11.5px] leading-snug text-slate-900 dark:text-slate-100 sm:text-[12px]">
                                <strong className="font-bold">
                                  {ball.bowler} to {ball.batter}
                                </strong>
                                <span className="ml-1.5 inline-flex items-center gap-0.5 text-[11px] italic text-slate-400 dark:text-slate-500">
                                  <span className="animate-pulse">updating…</span>
                                </span>
                              </p>
                            )}
                          </div>

                          {(ball.isWicket ||
                            ball.runsOffBat === 4 ||
                            ball.runsOffBat === 6 ||
                            (ball.legal && ball.ballInOver === 6)) && (
                            <span className="shrink-0 text-[10.5px] font-semibold tabular-nums text-slate-400 dark:text-slate-500">
                              {ball.score.runs}/{ball.score.wickets}
                            </span>
                          )}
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

      {/* RIGHT COLUMN (5/12): Sticky on desktop so Chat / Predict / Ask AI / Tables stay pinned while scrolling commentary */}
      <div className="min-w-0 space-y-0 lg:sticky lg:top-[88px] lg:col-span-5 lg:max-h-[calc(100vh-96px)] lg:self-start lg:space-y-1.5 lg:overflow-y-auto">
        {rightContent ? (
          rightContent
        ) : (
          <>
        {/* Batting Table (with attached Innings Switcher when both innings exist) */}
        {activeInnings && (
          <section className="editorial-card overflow-hidden">
            {inningsList.length > 1 && (
              <div className="grid grid-cols-2 gap-1 border-b border-slate-200/80 bg-[#EBEEF2] p-1 dark:border-[#30363D] dark:bg-[#0D1117]">
                {inningsList.map((inn) => {
                  const isSelected = activeInnings.innings === inn.innings;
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
                      <td className="py-2 pl-4 pr-2">
                        <div className="flex items-center gap-2.5">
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
                              className="block text-left font-bold text-slate-900 hover:text-[#1D4ED8] hover:underline dark:text-slate-100 dark:hover:text-[#60A5FA]"
                            >
                              {b.name}
                              {!b.out && <span className="ml-0.5 text-slate-900 dark:text-slate-100">*</span>}
                            </button>
                            <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                              {b.out ? b.dismissal : "batting"}
                            </div>
                          </div>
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

            {(() => {
              const batted = new Set(activeInnings.batters.map((b) => b.name));
              const yetToBat = getTeamBattingLineup(activeInnings.battingTeam).filter(
                (name) => !batted.has(name),
              );
              if (yetToBat.length === 0) return null;
              return (
                <div className="border-t border-slate-100 px-4 py-2.5 text-[11px] leading-relaxed text-[#475569] dark:border-[#30363D] dark:text-[#94A3B8]">
                  <span className="mr-1.5 font-bold uppercase tracking-wide text-[#64748B]">
                    Yet to bat:
                  </span>
                  <span>{yetToBat.join(" · ")}</span>
                </div>
              );
            })()}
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
                      <td className="py-2 pl-4 pr-2 font-bold text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2.5">
                          <PlayerAvatar
                            team={activeInnings.bowlingTeam}
                            name={bw.name}
                            shape="circle"
                            className="h-6 w-6 sm:h-7 sm:w-7"
                          />
                          <button
                            type="button"
                            onClick={() => openPlayer?.(resolvePlayerId(activeInnings.bowlingTeam, bw.name))}
                            className="text-left hover:text-[#1D4ED8] hover:underline dark:hover:text-[#60A5FA]"
                          >
                            {bw.name}
                          </button>
                        </div>
                      </td>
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

        {/* Runs per Over Manhattan Chart — crisp broadcast style (shows all 20 overs) */}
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
              const visibleOvers = overs.slice(-20);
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
                      <div className="relative z-10 flex h-[132px] items-end gap-1">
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
                              className="group flex min-w-0 flex-1 flex-col items-center"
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
                                  className={`mb-1 text-[9.5px] font-bold leading-none tabular-nums transition ${
                                    isBest
                                      ? "text-[#1D4ED8] dark:text-[#3B82F6]"
                                      : "text-slate-500 group-hover:text-[#111827] dark:text-[#94A3B8] dark:group-hover:text-[#F8FAFC]"
                                  }`}
                                >
                                  {o.runs}
                                </span>
                                <div
                                  className={`w-full max-w-[26px] transition-all duration-300 ${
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
                                className={`flex h-5 items-end text-[9.5px] font-semibold tabular-nums ${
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
          </>
        )}
      </div>
    </div>
  );
}
