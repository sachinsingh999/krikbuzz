import { Award, History, Trophy } from "lucide-react";
import type { PostMatchReport } from "../types";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

interface PostMatchSummaryProps {
  report: PostMatchReport | null;
  loading: boolean;
  error?: string | null;
  isLiveMatch?: boolean;
  hideMatchResult?: boolean;
  /** Uses a balanced 2-column dashboard layout on desktop (for full-width pruned archive views). */
  wideLayout?: boolean;
}

export function PostMatchSummary({
  report,
  loading,
  error,
  isLiveMatch = false,
  hideMatchResult = false,
  wideLayout = false,
}: PostMatchSummaryProps) {
  if (loading && !report) {
    if (hideMatchResult) {
      return (
        <div className="editorial-card overflow-hidden" aria-busy="true">
          <div className="loading-progress-bar" aria-hidden="true" />
          <div className="flex items-center gap-3 p-4">
            <div className="skeleton-shimmer h-10 w-10 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="skeleton-shimmer h-3.5 w-1/3" />
              <div className="skeleton-shimmer h-3 w-4/5" />
            </div>
          </div>
        </div>
      );
    }
    const leftSkeleton = (
      <div className="space-y-2">
        <div className="editorial-card overflow-hidden">
          <div className="loading-progress-bar" aria-hidden="true" />
          <div className="space-y-3 p-4 sm:p-5">
            <div className="skeleton-shimmer h-4 w-1/4" />
            <div className="skeleton-shimmer h-7 w-2/3" />
            <div className="grid grid-cols-2 gap-3 pt-2">
              <div className="skeleton-shimmer h-14" />
              <div className="skeleton-shimmer h-14" />
            </div>
          </div>
        </div>
        <div className="editorial-card space-y-2.5 p-4 sm:p-5">
          <div className="skeleton-shimmer h-4 w-1/3" />
          <div className="skeleton-shimmer h-3 w-full" />
          <div className="skeleton-shimmer h-3 w-5/6" />
          <div className="skeleton-shimmer h-3 w-3/4" />
        </div>
      </div>
    );
    const rightSkeleton = (
      <div className="space-y-2">
        <div className="editorial-card space-y-3 p-4 sm:p-5">
          <div className="flex items-center gap-3">
            <div className="skeleton-shimmer h-12 w-12 shrink-0 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="skeleton-shimmer h-4 w-1/2" />
              <div className="skeleton-shimmer h-3 w-1/4" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2.5 pt-2">
            <div className="skeleton-shimmer h-12" />
            <div className="skeleton-shimmer h-12" />
          </div>
        </div>
        <div className="editorial-card grid grid-cols-2 gap-2 p-4">
          <div className="skeleton-shimmer h-14" />
          <div className="skeleton-shimmer h-14" />
        </div>
      </div>
    );
    return wideLayout ? (
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-12" aria-busy="true">
        <div className="lg:col-span-7">{leftSkeleton}</div>
        <div className="lg:col-span-5">{rightSkeleton}</div>
      </div>
    ) : (
      <div className="space-y-2" aria-busy="true">
        {leftSkeleton}
        {rightSkeleton}
      </div>
    );
  }

  if (error) {
    return (
      <section className="editorial-card p-6 text-center">
        <p className="text-sm font-semibold text-[#B91C1C] dark:text-[#EF4444]">{error}</p>
      </section>
    );
  }

  if (!report) {
    return (
      <section className="editorial-card p-8 text-center">
        <Trophy
          className="mx-auto h-7 w-7 text-[#64748B] dark:text-[#94A3B8]"
          aria-hidden="true"
        />
        <p className="mt-2.5 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
          {isLiveMatch ? "Match in progress" : "Post-match report unavailable"}
        </p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-[#64748B] dark:text-[#94A3B8]">
          {isLiveMatch
            ? "Player of the Match, awards, match records, and final summary are calculated automatically as soon as the final ball is bowled."
            : "No completed match report has been stored for this match yet."}
        </p>
      </section>
    );
  }

  const { result, playerOfTheMatch: potm, awards, records, historicalRecords, summary } = report;

  // Avoid repeating the Player of the Match line inside the Match Summary bullets
  const compactHighlights = summary.highlights.filter(
    (item) => !potm || !item.toLowerCase().startsWith("player of the match"),
  );

  // Minimal inline strip shown directly above Ball-by-Ball Commentary on completed matches
  if (hideMatchResult) {
    const potmBat =
      potm?.batting && (potm.batting.runs > 0 || potm.batting.ballsFaced > 0)
        ? `${potm.batting.runs}${potm.batting.out ? "" : "*"} (${potm.batting.ballsFaced})`
        : null;
    const potmBowl =
      potm?.bowling && potm.bowling.legalBalls > 0
        ? `${potm.bowling.wickets}/${potm.bowling.runsConceded} (${potm.bowling.overs})`
        : null;

    const topStand = records.find((r) => /partnership/i.test(r.label));
    const bestOver = records.find((r) => /highest-scoring over/i.test(r.label));
    const bestPowerplay = records.find((r) => /powerplay/i.test(r.label));
    const topBatter = awards.find((a) => a.id === "highest_run_scorer")?.winners[0];
    const topBowlerAward = awards.find((a) => a.id === "highest_wicket_taker");

    // Compose a clean, factual journalist-style wrap-up paragraph (strictly from verified data)
    const sentences: string[] = [];
    if (result.winner) {
      sentences.push(
        `${result.summary} after ${result.teamA.team} posted ${result.teamA.runs}/${result.teamA.wickets} (${result.teamA.overs} ov) and ${result.teamB.team} replied with ${result.teamB.runs}/${result.teamB.wickets} (${result.teamB.overs} ov).`,
      );
    } else {
      sentences.push(
        `${result.summary} — ${result.teamA.team} scored ${result.teamA.runs}/${result.teamA.wickets} (${result.teamA.overs} ov) and ${result.teamB.team} finished on ${result.teamB.runs}/${result.teamB.wickets} (${result.teamB.overs} ov).`,
      );
    }
    if (bestOver) {
      sentences.push(
        `Momentum swung sharply during the biggest over of the contest (${bestOver.value}${bestOver.detail ? ` — ${bestOver.detail}` : ""}).`,
      );
    }
    if (bestPowerplay) {
      sentences.push(
        `The standout powerplay phase produced ${bestPowerplay.value}${bestPowerplay.detail ? ` (${bestPowerplay.detail})` : ""}.`,
      );
    }
    if (topStand) {
      sentences.push(
        `The decisive stand was a ${topStand.value} partnership${topStand.detail ? ` (${topStand.detail})` : ""}.`,
      );
    }
    if (topBatter) {
      sentences.push(
        `With the bat, ${topBatter.name} (${topBatter.team}) led the scoring with ${topBatter.valueLabel}.`,
      );
    }
    if (topBowlerAward && topBowlerAward.winners.length > 0) {
      const names =
        topBowlerAward.winners.length === 1
          ? `${topBowlerAward.winners[0].name} (${topBowlerAward.winners[0].valueLabel})`
          : topBowlerAward.winners.map((w) => `${w.name} (${w.valueLabel})`).join(", ");
      sentences.push(`With the ball, top wicket-taking honors went to ${names}.`);
    }
    sentences.push(
      `In total, the match produced ${result.totals.fours} fours, ${result.totals.sixes} sixes, ${result.totals.wickets} wickets and ${result.totals.extras} extras.`,
    );
    if (potm) {
      const potmLine = [potmBat, potmBowl].filter(Boolean).join(" and ");
      sentences.push(
        `${potm.name} (${potm.team}) claimed Player of the Match${potmLine ? ` for ${potmLine}` : ""}.`,
      );
    }

    const wrapLabel = (() => {
      const ts = report.completedAt ? new Date(report.completedAt) : null;
      if (ts && !Number.isNaN(ts.getTime())) {
        const lh = String(ts.getHours()).padStart(2, "0");
        const lm = String(ts.getMinutes()).padStart(2, "0");
        const gh = String(ts.getUTCHours()).padStart(2, "0");
        const gm = String(ts.getUTCMinutes()).padStart(2, "0");
        return `${lh}:${lm} Local Time, ${gh}:${gm} GMT:`;
      }
      return "Match Wrap:";
    })();

    return (
      <section className="editorial-card overflow-hidden">
        {potm && (
          <div className="flex items-center gap-3 border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5">
            <PlayerAvatar
              team={potm.team}
              name={potm.name}
              shape="circle"
              className="h-10 w-10 sm:h-11 sm:w-11"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                Player of the Match
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
                <p className="truncate text-[14px] font-extrabold leading-tight text-[#111827] dark:text-[#F8FAFC]">
                  {potm.name}
                  <span className="ml-1.5 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                    {potm.team}
                  </span>
                </p>
                {(potmBat || potmBowl) && (
                  <p className="shrink-0 text-[12px] font-bold tabular-nums text-[#111827] dark:text-[#E2E8F0]">
                    {potmBat}
                    {potmBat && potmBowl && (
                      <span className="mx-1.5 font-normal text-[#94A3B8] dark:text-[#475569]">·</span>
                    )}
                    {potmBowl}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        <div className="px-3.5 py-3.5 sm:px-5 sm:py-4">
          <p className="text-[13px] leading-[1.6] text-[#1E293B] dark:text-[#E2E8F0] sm:text-[13.5px]">
            <strong className="mr-1.5 font-extrabold text-[#111827] dark:text-white">
              {wrapLabel}
            </strong>
            {sentences.join(" ")}
          </p>
        </div>
      </section>
    );
  }

  const matchResultCard = (
    <section className="editorial-card hidden overflow-hidden sm:block">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D] sm:px-5">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <h2 className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
            Match Result
          </h2>
        </div>
        <span className="text-[11.5px] font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
          {report.oversLimit}-over T20 · Match #{report.loopCount}
        </span>
      </div>

      <div className="px-4 py-4 sm:px-5 sm:py-5">
        <p className="text-xl font-black leading-tight tracking-tight text-[#111827] dark:text-[#F8FAFC] sm:text-2xl">
          {result.summary}
        </p>

        <div className="mt-4 grid grid-cols-1 gap-3.5 border-t border-[#E2E8F0] pt-4 dark:border-[#30363D] sm:grid-cols-2 sm:gap-0 sm:divide-x sm:divide-[#E2E8F0] dark:sm:divide-[#30363D]">
          {[result.teamA, result.teamB].map((side, idx) => {
            const isWinner = result.winner === side.team;
            return (
              <div
                key={side.team}
                className={`flex items-center justify-between gap-3 ${
                  idx === 0 ? "sm:pr-5" : "sm:pl-5"
                }`}
              >
                <div className="flex items-center gap-3">
                  <TeamFlag team={side.team} size={30} />
                  <div>
                    <p className="flex items-center gap-2 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      <span>{side.team}</span>
                      {isWinner && (
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#15803D] dark:text-[#10B981]">
                          Winner
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 text-[11.5px] tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      RR {side.runRate.toFixed(2)}
                    </p>
                  </div>
                </div>
                <div className="text-right tabular-nums">
                  <p className="text-xl font-black leading-none text-[#111827] dark:text-[#F8FAFC]">
                    {side.runs}/{side.wickets}
                  </p>
                  <p className="mt-1 text-[11.5px] text-[#64748B] dark:text-[#94A3B8]">
                    ({side.overs} ov)
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Runs share bar */}
        {result.teamA.runs + result.teamB.runs > 0 && (
          <div className="mt-4">
            <div className="flex h-1.5 w-full overflow-hidden bg-[#E2E8F0] dark:bg-[#21262D]">
              <div
                className={`h-full ${result.winner === result.teamA.team ? "bg-[#15803D] dark:bg-[#10B981]" : "bg-[#64748B] dark:bg-[#475569]"}`}
                style={{
                  width: `${(result.teamA.runs / (result.teamA.runs + result.teamB.runs)) * 100}%`,
                }}
              />
              <div
                className={`h-full ${result.winner === result.teamB.team ? "bg-[#15803D] dark:bg-[#10B981]" : "bg-[#CBD5E1] dark:bg-[#334155]"}`}
                style={{
                  width: `${(result.teamB.runs / (result.teamA.runs + result.teamB.runs)) * 100}%`,
                }}
              />
            </div>
          </div>
        )}

        <dl className="mt-4 grid grid-cols-4 gap-3 border-t border-[#E2E8F0] pt-3.5 text-center dark:border-[#30363D]">
          {[
            { label: "Fours", value: String(result.totals.fours) },
            { label: "Sixes", value: String(result.totals.sixes) },
            { label: "Wickets", value: String(result.totals.wickets) },
            { label: "Extras", value: String(result.totals.extras) },
          ].map((item) => (
            <div key={item.label}>
              <dt className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                {item.label}
              </dt>
              <dd className="mt-1 text-[15px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );

  const potmCard = potm ? (
    <section className="editorial-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5 sm:py-3">
        <div className="flex items-center gap-2">
          <Award className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC] sm:text-[11.5px]">
            Player of the Match
          </h3>
        </div>
        <span className="bg-[#EBEEF2] px-2 py-0.5 text-[10.5px] font-bold tabular-nums text-[#475569] dark:bg-[#21262D] dark:text-[#CBD5E1]">
          Impact {potm.impactScore.toFixed(1)}
        </span>
      </div>

      <div className="px-3.5 py-3.5 sm:px-5 sm:py-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <PlayerAvatar
            team={potm.team}
            name={potm.name}
            shape="circle"
            className="h-12 w-12 sm:h-[60px] sm:w-[60px]"
          />
          <div className="min-w-0 flex-1">
            <h4 className="truncate text-[16px] font-black leading-tight text-[#111827] dark:text-[#F8FAFC] sm:text-lg">
              {potm.name}
            </h4>
            <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
              <TeamFlag team={potm.team} size={14} />
              <span>{potm.team}</span>
            </div>
          </div>
        </div>

        {((potm.batting && (potm.batting.runs > 0 || potm.batting.ballsFaced > 0)) ||
          (potm.bowling && potm.bowling.legalBalls > 0)) && (
          <div className="mt-3.5 grid grid-cols-2 gap-px border-t border-[#E2E8F0] bg-[#E2E8F0] text-xs tabular-nums dark:border-[#30363D] dark:bg-[#30363D]">
            {potm.batting && (potm.batting.runs > 0 || potm.batting.ballsFaced > 0) && (
              <div className="min-w-0 bg-[#F4F5F7] pt-3 pr-3 dark:bg-[#161B22]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Batting
                </p>
                <p className="mt-0.5 text-[15px] font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
                  {potm.batting.runs}
                  {potm.batting.out ? "" : "*"}
                  <span className="ml-1 text-[11.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    ({potm.batting.ballsFaced})
                  </span>
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                  SR {potm.batting.strikeRate.toFixed(1)} · {potm.batting.fours}×4 {potm.batting.sixes}×6
                </p>
              </div>
            )}

            {potm.bowling && potm.bowling.legalBalls > 0 && (
              <div className="min-w-0 bg-[#F4F5F7] pt-3 pl-3 dark:bg-[#161B22]">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  Bowling
                </p>
                <p className="mt-0.5 text-[15px] font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
                  {potm.bowling.wickets}/{potm.bowling.runsConceded}
                  <span className="ml-1 text-[11.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    ({potm.bowling.overs})
                  </span>
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                  Econ {potm.bowling.economy.toFixed(2)}
                  {potm.bowling.maidens > 0 ? ` · ${potm.bowling.maidens}M` : ""}
                </p>
              </div>
            )}
          </div>
        )}

        {potm.reason && (
          <p className="mt-3 border-t border-[#E2E8F0] pt-2.5 text-[11.5px] leading-relaxed text-[#475569] dark:border-[#30363D] dark:text-[#94A3B8]">
            {potm.reason}
          </p>
        )}
      </div>
    </section>
  ) : null;

  const summaryCard = (
    <section className="editorial-card overflow-hidden">
      <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5 sm:py-3">
        <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC] sm:text-[11.5px]">
          Match Summary
        </h3>
        <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
          {summary.source === "ai" ? "AI" : "Recap"}
        </span>
      </div>
      <div className="px-3.5 py-3 sm:px-5 sm:py-4">
        <p className="text-[12.5px] leading-relaxed text-[#334155] dark:text-[#E2E8F0] sm:text-[13.5px]">
          {summary.text}
        </p>
        {compactHighlights.length > 0 && (
          <ul className="mt-3 space-y-1.5 border-t border-[#E2E8F0] pt-3 text-[11.5px] leading-snug text-[#475569] dark:border-[#30363D] dark:text-[#CBD5E1] sm:text-[12.5px]">
            {compactHighlights.map((item, idx) => (
              <li key={idx} className="flex gap-2">
                <span
                  className="mt-1.5 h-1.5 w-1.5 shrink-0 bg-[#DC2626] dark:bg-[#EF4444]"
                  aria-hidden="true"
                />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );

  const awardsCard =
    awards.length > 0 ? (
      <section className="editorial-card overflow-hidden">
        <div className="border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5 sm:py-3">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC] sm:text-[11.5px]">
            Match Awards
          </h3>
        </div>
        <div className="grid grid-cols-1 gap-px bg-[#E2E8F0] dark:bg-[#30363D] sm:grid-cols-2">
          {awards.map((award) => {
            const isMulti = award.winners.length > 1;
            return (
              <div
                key={award.id}
                className={`bg-[#F4F5F7] px-3.5 py-3 dark:bg-[#161B22] sm:px-4 sm:py-3.5 ${
                  isMulti ? "sm:col-span-2" : ""
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8] sm:text-[10.5px]">
                    {award.title}
                    {award.tied && (
                      <span className="ml-1.5 font-semibold text-[#94A3B8] dark:text-[#64748B]">
                        · Tied
                      </span>
                    )}
                  </p>
                  {award.subtitle && (
                    <span className="shrink-0 text-[10px] text-[#94A3B8] dark:text-[#64748B]">
                      {award.subtitle}
                    </span>
                  )}
                </div>

                <div
                  className={`mt-2 grid gap-2 ${
                    isMulti ? "grid-cols-1 sm:grid-cols-2 sm:gap-x-6" : "grid-cols-1"
                  }`}
                >
                  {award.winners.map((w) => (
                    <div
                      key={`${w.team}-${w.name}`}
                      className="flex items-center justify-between gap-2.5"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <PlayerAvatar
                          team={w.team}
                          name={w.name}
                          shape="circle"
                          className="h-7 w-7 sm:h-8 sm:w-8"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[12.5px] font-bold leading-tight text-[#111827] dark:text-[#F8FAFC] sm:text-[13px]">
                            {w.name}
                            <span className="ml-1 text-[10.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                              {w.team}
                            </span>
                          </p>
                          <p className="mt-0.5 truncate text-[10.5px] tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                            {w.detail}
                          </p>
                        </div>
                      </div>

                      <span className="shrink-0 text-[13px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:text-[13.5px]">
                        {w.valueLabel}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    ) : null;

  const recordsCard =
    records.length > 0 ? (
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5 sm:py-3">
          <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC] sm:text-[11.5px]">
            Key Figures
          </h3>
          <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
            This Match
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-[#E2E8F0] dark:bg-[#30363D]">
          {records.map((rec) => (
            <div
              key={rec.id}
              className="min-w-0 bg-[#F4F5F7] px-3 py-2.5 dark:bg-[#161B22] sm:px-4 sm:py-3"
            >
              <dt className="truncate text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                {rec.label}
              </dt>
              <dd className="mt-0.5">
                <p className="truncate text-[13.5px] font-extrabold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:text-[14px]">
                  {rec.value}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                  {rec.detail}
                </p>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null;

  const historyCard =
    historicalRecords.length > 0 ? (
      <section className="editorial-card overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3.5 py-2.5 dark:border-[#30363D] sm:px-5 sm:py-3">
          <div className="flex items-center gap-1.5">
            <History className="h-3.5 w-3.5 text-[#475569] dark:text-[#94A3B8]" aria-hidden="true" />
            <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC] sm:text-[11.5px]">
              History
            </h3>
          </div>
          <span className="text-[10.5px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {report.historicalBaselineCount} prior
          </span>
        </div>
        <dl className="grid grid-cols-2 gap-px bg-[#E2E8F0] dark:bg-[#30363D]">
          {historicalRecords.map((rec) => (
            <div
              key={rec.id}
              className="min-w-0 bg-[#F4F5F7] px-3 py-2.5 dark:bg-[#161B22] sm:px-4 sm:py-3"
            >
              <dt className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                <span className="truncate">{rec.label}</span>
                {rec.isNewRecord && (
                  <span className="shrink-0 text-[9px] font-extrabold text-[#15803D] dark:text-[#10B981]">
                    New
                  </span>
                )}
              </dt>
              <dd className="mt-0.5">
                <p className="truncate text-[13.5px] font-extrabold tabular-nums text-[#111827] dark:text-[#F8FAFC] sm:text-[14px]">
                  {rec.value}
                </p>
                <p className="mt-0.5 truncate text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
                  {rec.detail}
                </p>
              </dd>
            </div>
          ))}
        </dl>
      </section>
    ) : null;

  if (wideLayout) {
    return (
      <div className="grid grid-cols-1 gap-2 sm:gap-2.5 lg:grid-cols-12 lg:items-start">
        <div className="space-y-2 sm:space-y-2.5 lg:col-span-7">
          {matchResultCard}
          {summaryCard}
          {awardsCard}
        </div>
        <div className="space-y-2 sm:space-y-2.5 lg:sticky lg:top-[88px] lg:col-span-5 lg:self-start">
          {potmCard}
          {recordsCard}
          {historyCard}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2 sm:space-y-3">
      {matchResultCard}
      {potmCard}
      {summaryCard}
      {awardsCard}
      {recordsCard}
      {historyCard}
    </div>
  );
}
