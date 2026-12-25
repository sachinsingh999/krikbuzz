import { useRef } from "react";
import { ChevronRight, Eye } from "lucide-react";
import { formatViewCount } from "../utils/formatViews";
import type {
  BallEvent,
  LeaderboardEntry,
  MatchStatsSnapshot,
  MatchSummary,
  NewsArticle,
  NewsFeedItem,
  PostMatchReport,
  UpcomingFixture,
} from "../types";
import { NewsCard } from "./NewsCard";
import { TeamFlag } from "./TeamAssets";

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "Just now";
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

export type MatchTabTarget =
  | "info"
  | "live"
  | "report"
  | "squads"
  | "overs"
  | "graphs"
  | "summary"
  | "predict"
  | "ranks"
  | "chat"
  | "ask";

interface LandingPageProps {
  liveMatch: MatchSummary | null;
  allMatches: MatchSummary[];
  upcomingFixtures: UpcomingFixture[];
  stats: MatchStatsSnapshot | null;
  balls: BallEvent[];
  leaderboard: LeaderboardEntry[];
  latestReport: PostMatchReport | null;
  newsItems: NewsFeedItem[];
  featuredArticles?: NewsArticle[];
  onOpenLiveMatch: (tab?: MatchTabTarget) => void;
  onOpenArchiveMatch: (matchId: string, tab?: MatchTabTarget) => void;
  onOpenNews?: (articleId?: string) => void;
}

export function LandingPage({
  liveMatch,
  allMatches,
  upcomingFixtures,
  stats,
  balls,
  leaderboard,
  latestReport,
  newsItems,
  featuredArticles = [],
  onOpenLiveMatch,
  onOpenArchiveMatch,
  onOpenNews,
}: LandingPageProps) {
  const carouselRef = useRef<HTMLDivElement | null>(null);

  const completedMatches = allMatches.filter((m) => m.status === "completed");
  const latestCompleted = completedMatches[0] ?? null;

  const teamA = liveMatch?.teamA ?? stats?.teamA ?? "IND";
  const teamB = liveMatch?.teamB ?? stats?.teamB ?? "AUS";
  const oversLimit = stats?.oversLimit ?? liveMatch?.oversLimit ?? 20;

  const inn1 = stats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = stats?.innings.find((i) => i.innings === 2) ?? null;
  const latestBall = balls[0] ?? null;

  const teamAScore = inn1
    ? `${inn1.runs}/${inn1.wickets}`
    : `${liveMatch?.runs ?? 0}/${liveMatch?.wickets ?? 0}`;
  const teamAOvers = inn1 ? `(${inn1.overs})` : `(${liveMatch?.overs ?? "0.0"})`;
  const teamBScore = inn2 ? `${inn2.runs}/${inn2.wickets}` : null;
  const teamBOvers = inn2 ? `(${inn2.overs})` : "";

  const target = inn1 && inn2 ? inn1.runs + 1 : null;
  const runsNeeded = target !== null && inn2 ? Math.max(0, target - inn2.runs) : null;
  const ballsLeft = inn2 ? Math.max(0, oversLimit * 6 - inn2.legalBalls) : null;
  const liveStatusText =
    runsNeeded !== null && ballsLeft !== null
      ? `${teamB} need ${runsNeeded} runs in ${ballsLeft} balls`
      : inn1
        ? `${teamA} ${inn1.runs}/${inn1.wickets} (${inn1.overs} ov) · CRR ${inn1.runRate.toFixed(2)}`
        : "Live T20 ball-by-ball stream";

  // Active batters / bowler for the center spotlight card
  const activeInnings = inn2 ?? inn1;
  const notOutBatters = (activeInnings?.batters ?? []).filter((b) => !b.out);
  const striker =
    (latestBall && notOutBatters.find((b) => b.name === latestBall.batter)) ??
    notOutBatters[0] ??
    null;
  const currentBowler =
    (latestBall && activeInnings?.bowlers.find((bw) => bw.name === latestBall.bowler)) ??
    null;

  const scrollCarouselRight = () => {
    carouselRef.current?.scrollBy({ left: 320, behavior: "smooth" });
  };

  return (
    <div className="space-y-3">
      {/* Row 1: Horizontal Live & Completed Match Cards Carousel */}
      <div className="relative">
        <div
          ref={carouselRef}
          className="flex gap-2.5 overflow-x-auto pb-1 pr-10 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {/* Live Match Card */}
          <article className="editorial-card flex w-[285px] shrink-0 flex-col justify-between overflow-hidden sm:w-[300px]">
            <button
              type="button"
              onClick={() => onOpenLiveMatch("live")}
              className="flex-1 p-3.5 text-left transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="truncate text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  Live Demo · T{oversLimit} Match Centre
                </span>
                <span className="inline-flex shrink-0 items-center gap-1 rounded-none bg-[#DC2626] px-1.5 py-0.5 text-[9.5px] font-extrabold uppercase tracking-wider text-white dark:bg-[#EF4444]">
                  <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                  Live
                </span>
              </div>

              <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TeamFlag team={teamA} size={22} />
                    <span className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {teamA}
                    </span>
                  </div>
                  <span className="text-[13.5px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                    {teamAScore}{" "}
                    <span className="text-[11.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                      {teamAOvers}
                    </span>
                  </span>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <TeamFlag team={teamB} size={22} />
                    <span className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {teamB}
                    </span>
                  </div>
                  {teamBScore ? (
                    <span className="text-[13.5px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                      {teamBScore}{" "}
                      <span className="text-[11.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                        {teamBOvers}
                      </span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#64748B] dark:text-[#94A3B8]">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>

              <p className="mt-2.5 truncate text-[11.5px] font-semibold text-[#DC2626] dark:text-[#EF4444]">
                {liveStatusText}
              </p>
            </button>

            <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#ECEFF3] px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[#475569] dark:border-[#30363D] dark:bg-[#0D1117]/60 dark:text-[#94A3B8]">
              <span
                className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]"
                title={`${(liveMatch?.viewCount ?? 0).toLocaleString()} views`}
              >
                <Eye className="h-3 w-3" aria-hidden="true" />
                {formatViewCount(liveMatch?.viewCount)}
              </span>
              <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => onOpenLiveMatch("live")}
                className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
              >
                Scorecard
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("predict")}
                className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
              >
                Predict
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("chat")}
                className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
              >
                Chat
              </button>
              </div>
            </div>
          </article>

          {/* Completed Match Archive Cards (all completed matches) */}
          {completedMatches.map((m) => {
            const s1 = m.inningsScores?.find((s) => s.innings === 1);
            const s2 = m.inningsScores?.find((s) => s.innings === 2);
            const shortId = m.id.replace("demo-match-", "Match #");
            return (
              <article
                key={m.id}
                className="editorial-card flex w-[285px] shrink-0 flex-col justify-between overflow-hidden sm:w-[300px]"
              >
                <button
                  type="button"
                  onClick={() => onOpenArchiveMatch(m.id, "report")}
                  className="flex-1 p-3.5 text-left transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                      {shortId} · T{m.oversLimit ?? 20}
                    </span>
                    <span className="shrink-0 rounded-none bg-[#1E293B] px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider text-white dark:bg-[#30363D] dark:text-slate-200">
                      Result
                    </span>
                  </div>

                  <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TeamFlag team={m.teamA} size={22} />
                        <span className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                          {m.teamA}
                        </span>
                      </div>
                      <span className="text-[13.5px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {s1 ? `${s1.runs}/${s1.wickets}` : "—"}{" "}
                        {s1 && (
                          <span className="text-[11.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                            ({s1.overs})
                          </span>
                        )}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <TeamFlag team={m.teamB} size={22} />
                        <span className="text-[13px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                          {m.teamB}
                        </span>
                      </div>
                      <span className="text-[13.5px] font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                        {s2 ? `${s2.runs}/${s2.wickets}` : "—"}{" "}
                        {s2 && (
                          <span className="text-[11.5px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                            ({s2.overs})
                          </span>
                        )}
                      </span>
                    </div>
                  </div>

                  <p className="mt-2.5 truncate text-[11.5px] font-semibold text-[#15803D] dark:text-[#10B981]">
                    {m.result ?? "Completed"}
                  </p>
                </button>

                <div className="flex items-center justify-between gap-2 border-t border-[#E2E8F0] bg-[#ECEFF3] px-3.5 py-2 text-[10px] font-bold uppercase tracking-wider text-[#475569] dark:border-[#30363D] dark:bg-[#0D1117]/60 dark:text-[#94A3B8]">
                  <span
                    className="inline-flex items-center gap-1 font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]"
                    title={`${(m.viewCount ?? 0).toLocaleString()} views`}
                  >
                    <Eye className="h-3 w-3" aria-hidden="true" />
                    {formatViewCount(m.viewCount)}
                  </span>
                  <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onOpenArchiveMatch(m.id, "report")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Report
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenArchiveMatch(m.id, "live")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Scorecard
                  </button>
                  <button
                    type="button"
                    onClick={() => onOpenArchiveMatch(m.id, "graphs")}
                    className="hover:text-[#DC2626] dark:hover:text-[#EF4444]"
                  >
                    Graphs
                  </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        {/* Carousel Next Arrow */}
        {completedMatches.length > 2 && (
          <button
            type="button"
            onClick={scrollCarouselRight}
            aria-label="Scroll matches right"
            className="absolute right-0 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-[#DC2626] text-white shadow-md transition hover:bg-[#B91C1C] dark:bg-[#EF4444] dark:hover:bg-[#DC2626]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}
      </div>

      {/* Row 2: 3-Column Editorial Grid (Latest News desktop only | Match Spotlight | Results & Leaders) */}
      <div className="grid gap-2 lg:grid-cols-[270px_1fr_320px] lg:items-start lg:gap-3">
        {/* LEFT: Latest News text feed (hidden on mobile — mobile uses only image news cards) */}
        <section className="editorial-card hidden overflow-hidden lg:block">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
            <h2 className="text-[12.5px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
              Latest News
            </h2>
            <button
              type="button"
              onClick={() => onOpenNews?.()}
              className="text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
            >
              All news
            </button>
          </div>

          {newsItems.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              Match stories will appear as play gets underway.
            </p>
          ) : (
            <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
              {newsItems.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() =>
                      item.articleId && onOpenNews
                        ? onOpenNews(item.articleId)
                        : item.isArchive
                          ? onOpenArchiveMatch(item.matchId, "report")
                          : onOpenLiveMatch(item.category === "Innings" ? "summary" : "live")
                    }
                    className="block w-full px-4 py-3.5 text-left transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                  >
                    <p className="text-[13px] font-medium leading-[1.38] text-[#111827] hover:text-[#DC2626] dark:text-[#F8FAFC] dark:hover:text-[#EF4444]">
                      {item.headline}
                    </p>
                    <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      <span
                        className={`font-semibold ${
                          item.category === "Wicket" || item.category === "Live"
                            ? "text-[#DC2626] dark:text-[#EF4444]"
                            : item.category === "Final"
                              ? "text-[#15803D] dark:text-[#10B981]"
                              : "text-[#475569] dark:text-[#CBD5E1]"
                        }`}
                      >
                        {item.category}
                      </span>
                      <span>·</span>
                      <span>{formatRelativeTime(item.createdAt)}</span>
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* CENTER: Featured Live Match Spotlight + Top Stories Feed */}
        <div className="space-y-3">
        <section className="editorial-card overflow-hidden">
          <div className="border-b border-[#E2E8F0] px-5 py-2.5 text-[11px] font-bold uppercase tracking-wider text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
            Featured Live Match · {teamA} vs {teamB} T{oversLimit}
          </div>

          {/* Crisp Dark Stadium Spotlight Graphic (no external broken photos) */}
          <button
            type="button"
            onClick={() => onOpenLiveMatch("live")}
            className="group relative block w-full overflow-hidden bg-[#0F172A] px-6 py-8 text-left text-white sm:px-8 sm:py-10"
          >
            <svg
              viewBox="0 0 800 320"
              preserveAspectRatio="xMidYMid slice"
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full opacity-90"
            >
              <rect width="800" height="320" fill="#0B131E" />
              <circle cx="640" cy="40" r="240" fill="#1E293B" opacity="0.55" />
              <circle cx="140" cy="290" r="260" fill="#991B1B" opacity="0.18" />
              <path
                d="M0 245 Q400 185 800 245 L800 320 L0 320 Z"
                fill="#111C2D"
              />
              <path
                d="M0 280 Q400 248 800 280 L800 320 L0 320 Z"
                fill="#14532D"
                opacity="0.4"
              />
            </svg>

            <div className="relative z-10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                {liveMatch?.status === "paused" ? (
                  <span className="inline-flex items-center gap-1.5 bg-[#92400E] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Match temporarily paused
                  </span>
                ) : liveMatch?.status === "innings_break" ? (
                  <span className="inline-flex items-center gap-1.5 bg-[#1D4ED8] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Innings Break
                  </span>
                ) : liveMatch?.status === "abandoned" ? (
                  <span className="inline-flex items-center gap-1.5 bg-[#475569] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    Abandoned
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 bg-[#DC2626] px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-white">
                    <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                    Live Now
                  </span>
                )}
                <span className="text-xs font-semibold tabular-nums text-slate-300">
                  {activeInnings ? `CRR ${activeInnings.runRate.toFixed(2)}` : "T20 Demo"}
                </span>
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-6 sm:gap-10">
                <div className="flex items-center gap-3.5">
                  <TeamFlag team={teamA} size={46} />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {teamA}
                    </p>
                    <p className="text-3xl font-black leading-none tabular-nums sm:text-4xl">
                      {teamAScore}
                    </p>
                    <p className="mt-1 text-xs tabular-nums text-slate-400">{teamAOvers}</p>
                  </div>
                </div>

                <div className="hidden h-12 w-px bg-white/15 sm:block" />

                <div className="flex items-center gap-3.5">
                  <TeamFlag team={teamB} size={46} />
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                      {teamB}
                    </p>
                    {teamBScore ? (
                      <>
                        <p className="text-3xl font-black leading-none tabular-nums sm:text-4xl">
                          {teamBScore}
                        </p>
                        <p className="mt-1 text-xs tabular-nums text-slate-400">{teamBOvers}</p>
                      </>
                    ) : (
                      <p className="text-sm font-semibold text-slate-400">Yet to bat</p>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
                <p className="text-sm font-bold text-slate-100">{liveStatusText}</p>
                <span className="inline-flex items-center gap-1.5 bg-white px-3.5 py-1.5 text-xs font-bold text-[#111827] transition group-hover:bg-[#EF4444] group-hover:text-white">
                  Open Match Centre
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
            </div>
          </button>

          {/* Editorial Headline & Live Battle Summary */}
          <div className="space-y-3 p-5">
            <h1 className="text-xl font-black leading-snug tracking-tight text-[#111827] dark:text-[#F8FAFC] sm:text-2xl">
              {liveMatch?.title ?? "India vs Australia — Live Demo"}
            </h1>

            <p className="text-[13.5px] leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
              {striker && currentBowler
                ? `${striker.name} (${striker.runs}* off ${striker.ballsFaced}) is at the crease facing ${currentBowler.name} (${currentBowler.wickets}/${currentBowler.runsConceded} in ${currentBowler.overs} ov). Every ball updates live over WebSocket in under a second.`
                : "Real-time T20 match centre powered by WebSockets, replay buffering, over predictions, moderated fan chat, and grounded match AI."}
            </p>

            {/* Quick inline match-section links (matching reference style) */}
            <div className="flex flex-wrap gap-x-5 gap-y-2 border-t border-[#E2E8F0] pt-3 text-xs font-bold text-[#1D4ED8] dark:border-[#30363D] dark:text-[#60A5FA]">
              <button
                type="button"
                onClick={() => onOpenLiveMatch("live")}
                className="hover:underline"
              >
                Full Scorecard & Commentary
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("overs")}
                className="hover:underline"
              >
                Over-by-Over Breakdown
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("graphs")}
                className="hover:underline"
              >
                Worm Chart & Graphs
              </button>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("squads")}
                className="hover:underline"
              >
                Playing XI Squads
              </button>
            </div>
          </div>

          {/* Latest Post-Match Result Spotlight inside center column */}
          {latestCompleted && (
            <div className="border-t border-[#E2E8F0] bg-[#ECEFF3]/60 px-5 py-4 dark:border-[#30363D] dark:bg-[#0D1117]/40">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Previous Match Final · {latestCompleted.id.replace("demo-match-", "Match #")}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                    {latestCompleted.result}
                    {latestReport?.playerOfTheMatch &&
                    latestReport.archiveMatchId === latestCompleted.id
                      ? ` — POTM: ${latestReport.playerOfTheMatch.name}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onOpenArchiveMatch(latestCompleted.id, "report")}
                  className="bg-[#111827] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#DC2626] dark:bg-[#21262D] dark:hover:bg-[#EF4444]"
                >
                  View Awards & Report
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Horizontal Editorial News Cards (clean thumbnail + kicker + headline + bookmark) */}
        <div className="space-y-2.5 px-2 sm:px-0">
          <div className="flex items-center justify-between px-0.5 pt-1">
            <h2 className="text-[11.5px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
              Top Stories
            </h2>
            <button
              type="button"
              onClick={() => onOpenNews?.()}
              className="text-[10.5px] font-bold uppercase tracking-wide text-[#64748B] hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
            >
              All news →
            </button>
          </div>

          {featuredArticles.length === 0 ? (
            <div className="editorial-card px-5 py-8 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
              Headline stories publish automatically when batters hit milestones, bowlers claim
              hauls, or matches finish.
            </div>
          ) : (
            featuredArticles.slice(0, 10).map((article) => (
              <NewsCard
                key={article.id}
                article={article}
                timeLabel={formatRelativeTime(article.publishedAt)}
                onOpen={(id) => onOpenNews?.(id)}
              />
            ))
          )}
        </div>
        </div>

        {/* RIGHT: Upcoming Matches + Completed Match Archive + Top Predictors */}
        <div className="space-y-3">
          <section className="editorial-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
              <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
                Upcoming Matches
              </h2>
              <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                {upcomingFixtures.length > 0 ? `Next ${Math.min(upcomingFixtures.length, 5)}` : "Queue"}
              </span>
            </div>
            {upcomingFixtures.length === 0 ? (
              <p className="px-4 py-5 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                Upcoming fixtures are being scheduled…
              </p>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {upcomingFixtures.slice(0, 5).map((fix) => (
                  <li key={`${fix.id ?? fix.position}-${fix.teamA}-${fix.teamB}`} className="px-4 py-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-[#111827] dark:text-[#F8FAFC]">
                        <TeamFlag team={fix.teamA} size={18} />
                        <span>{fix.teamA}</span>
                        <span className="text-[10px] font-medium text-[#64748B]">vs</span>
                        <TeamFlag team={fix.teamB} size={18} />
                        <span>{fix.teamB}</span>
                      </div>
                      <span className="text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8]">
                        Up next #{fix.position}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                      {fix.format ?? "T20"} · {fix.venue}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="editorial-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
              <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
                Match Archives
              </h2>
              <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                {completedMatches.length} saved
              </span>
            </div>

            {completedMatches.length === 0 ? (
              <p className="px-4 py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                Completed matches will appear here automatically.
              </p>
            ) : (
              <ul className="max-h-[520px] divide-y divide-[#E2E8F0] overflow-y-auto dark:divide-[#30363D]">
                {completedMatches.map((m) => {
                  const s1 = m.inningsScores?.find((s) => s.innings === 1);
                  const s2 = m.inningsScores?.find((s) => s.innings === 2);
                  return (
                    <li key={m.id}>
                      <button
                        type="button"
                        onClick={() => onOpenArchiveMatch(m.id, "report")}
                        className="block w-full px-4 py-3 text-left transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                      >
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                            {m.teamA} vs {m.teamB} {m.id.replace("demo-match-", "#")}
                          </span>
                          <span className="tabular-nums text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                            {s1 ? `${s1.runs}/${s1.wickets}` : "—"} ·{" "}
                            {s2 ? `${s2.runs}/${s2.wickets}` : "—"}
                          </span>
                        </div>
                        <p className="mt-0.5 text-[11.5px] font-semibold text-[#15803D] dark:text-[#10B981]">
                          {m.result ?? "Completed"}
                        </p>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="editorial-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
              <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
                Top Predictors
              </h2>
              <button
                type="button"
                onClick={() => onOpenLiveMatch("ranks")}
                className="text-[10.5px] font-bold uppercase tracking-wide text-[#DC2626] hover:underline dark:text-[#EF4444]"
              >
                Full table
              </button>
            </div>

            {leaderboard.length === 0 ? (
              <div className="px-4 py-5 text-center">
                <p className="text-xs text-[#64748B] dark:text-[#94A3B8]">
                  No scores yet. Predict the next over to top the board!
                </p>
                <button
                  type="button"
                  onClick={() => onOpenLiveMatch("predict")}
                  className="mt-2.5 bg-[#DC2626] px-3 py-1.5 text-[11px] font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                >
                  Make a Prediction
                </button>
              </div>
            ) : (
              <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {leaderboard.slice(0, 4).map((entry) => (
                  <li
                    key={entry.userId}
                    className="flex items-center justify-between px-4 py-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className="w-5 font-black tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                        {entry.rank}.
                      </span>
                      <span className="font-semibold text-[#111827] dark:text-[#F8FAFC]">
                        {entry.name}
                      </span>
                    </div>
                    <span className="font-black tabular-nums text-[#DC2626] dark:text-[#EF4444]">
                      {entry.totalPoints} pts
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
