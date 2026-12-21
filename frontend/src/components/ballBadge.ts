import type { BallEvent } from "../types";

// White & Crimson (light) + Graphite & Crimson (dark) semantic cricket colors:
// Wicket: #B91C1C / #EF4444 | Four: #1D4ED8 / #3B82F6 | Six: #6D28D9 / #8B5CF6
// Normal: #334155 / #71717A | Extras: #92400E / #F59E0B
export function ballBadge(ball: BallEvent): { label: string; className: string } {
  if (ball.isWicket) {
    return {
      label: "W",
      className: "bg-[#B91C1C] text-white dark:bg-[#EF4444]",
    };
  }
  if (ball.extraType === "wide") {
    return {
      label: `${ball.totalRuns}wd`,
      className: "bg-[#92400E] text-white dark:bg-[#F59E0B] dark:text-slate-950",
    };
  }
  if (ball.extraType === "noball") {
    return {
      label: `${ball.totalRuns}nb`,
      className: "bg-[#92400E] text-white dark:bg-[#F59E0B] dark:text-slate-950",
    };
  }
  if (ball.extraType === "bye") {
    return {
      label: `${ball.extras}b`,
      className:
        "bg-[#FEF3C7] text-[#92400E] border border-[#92400E]/25 dark:bg-[#F59E0B]/15 dark:text-[#FBBF24] dark:border-[#F59E0B]/40",
    };
  }
  if (ball.extraType === "legbye") {
    return {
      label: `${ball.extras}lb`,
      className:
        "bg-[#FEF3C7] text-[#92400E] border border-[#92400E]/25 dark:bg-[#F59E0B]/15 dark:text-[#FBBF24] dark:border-[#F59E0B]/40",
    };
  }
  if (ball.runsOffBat === 6) {
    return {
      label: "6",
      className: "bg-[#6D28D9] text-white dark:bg-[#8B5CF6]",
    };
  }
  if (ball.runsOffBat === 4) {
    return {
      label: "4",
      className: "bg-[#1D4ED8] text-white dark:bg-[#3B82F6]",
    };
  }
  if (ball.runsOffBat === 0) {
    return {
      label: "0",
      className:
        "bg-[#F1F5F9] text-[#475569] border border-[#E2E8F0] dark:bg-[#21262D] dark:text-[#94A3B8] dark:border-[#30363D]",
    };
  }
  return {
    label: String(ball.runsOffBat),
    className: "bg-[#334155] text-white dark:bg-[#71717A]",
  };
}
