import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Bookmark, Check, ExternalLink, Newspaper, Share2, Trophy } from "lucide-react";
import { api } from "../api/client";
import type { HistoricalRecordsOverview, NewsArticle } from "../types";
import {
  estimateReadMinutes,
  getKickerLabel,
  loadBookmarks,
  NewsCard,
  toggleBookmarkStorage,
} from "./NewsCard";
import { resolvePlayerId, getPlayerImageUrlById } from "./playerMeta";
import { useOpenPlayer } from "./PlayerNavContext";
import { TeamFlag } from "./TeamAssets";

type NewsFilter = "latest" | "top" | "batting" | "bowling" | "record" | "report";

const FILTERS: Array<{ id: NewsFilter; label: string }> = [
  { id: "latest", label: "Latest News" },
  { id: "top", label: "Top Stories" },
  { id: "batting", label: "Batting Milestones" },
  { id: "bowling", label: "Bowling Milestones" },
  { id: "record", label: "Records & Achievements" },
  { id: "report", label: "Match Reports" },
];

const CATEGORY_LABEL: Record<string, string> = {
  batting: "Batting",
  bowling: "Bowling",
  team: "Team",
  record: "Record",
  report: "Match Report",
};

function formatPublishedDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const dayPart = date.toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const timePart = date.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return `${dayPart} • ${timePart}`;
}

function formatTimeAgo(iso: string): string {
  const diffMs = Math.max(0, Date.now() - new Date(iso).getTime());
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(iso).toLocaleDateString([], { month: "short", day: "numeric" });
}

interface NewsPageProps {
  selectedArticleId: string | null;
  liveIncoming: NewsArticle[];
  onOpenArticle: (id: string) => void;
  onBackToList: () => void;
  onOpenMatch: (matchId: string, tab?: "live" | "report") => void;
}

export function NewsPage({
  selectedArticleId,
  liveIncoming,
  onOpenArticle,
  onBackToList,
  onOpenMatch,
}: NewsPageProps) {
  const [filter, setFilter] = useState<NewsFilter>("latest");
  const [articles, setArticles] = useState<NewsArticle[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [records, setRecords] = useState<HistoricalRecordsOverview | null>(null);

  const [detailArticle, setDetailArticle] = useState<NewsArticle | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [savedArticle, setSavedArticle] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const openPlayer = useOpenPlayer();

  const fetchArticles = useCallback(async (nextFilter: NewsFilter, nextPage: number, append: boolean) => {
    if (append) setLoadingMore(true);
    else setLoading(true);
    try {
      const res = await api.getNews({
        category: nextFilter === "latest" || nextFilter === "top" ? undefined : nextFilter,
        top: nextFilter === "top",
        page: nextPage,
        limit: 15,
      });
      setTotal(res.total);
      setPage(res.page);
      setHasMore(res.hasMore);
      setArticles((prev) => {
        if (!append) return res.articles;
        const seen = new Set(prev.map((a) => a.id));
        return [...prev, ...res.articles.filter((a) => !seen.has(a.id))];
      });
    } catch {
      // Keep current list on transient error
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, []);

  useEffect(() => {
    void fetchArticles(filter, 1, false);
  }, [filter, fetchArticles]);

  useEffect(() => {
    api
      .getSimulationRecords()
      .then((r) => setRecords(r.records))
      .catch(() => {});
  }, [liveIncoming.length]);

  // Prepend new live WS articles matching current filter immediately (zero refresh!)
  useEffect(() => {
    if (liveIncoming.length === 0) return;
    setArticles((prev) => {
      const seen = new Set(prev.map((a) => a.id));
      const matching = liveIncoming.filter((a) => {
        if (seen.has(a.id)) return false;
        if (filter === "latest") return true;
        if (filter === "top") return a.priority >= 3;
        return a.category === filter;
      });
      if (matching.length === 0) return prev;
      setTotal((t) => t + matching.length);
      return [...matching, ...prev];
    });
  }, [liveIncoming, filter]);

  // Load article detail when URL is /news/<id>
  useEffect(() => {
    if (!selectedArticleId) {
      setDetailArticle(null);
      return;
    }
    setSavedArticle(loadBookmarks().has(selectedArticleId));
    setHeroImgFailed(false);
    setCopiedLink(false);
    const local = [...liveIncoming, ...articles].find((a) => a.id === selectedArticleId);
    if (local) {
      setDetailArticle(local);
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    api
      .getNewsArticle(selectedArticleId)
      .then((res) => setDetailArticle(res.article))
      .catch(() => setDetailArticle(null))
      .finally(() => setDetailLoading(false));
  }, [selectedArticleId, articles, liveIncoming]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  if (selectedArticleId) {
    const statEntries = detailArticle
      ? Object.entries(detailArticle.stats ?? {}).filter(
          ([, v]) => v !== null && v !== undefined && v !== "",
        )
      : [];

    const statGridCols =
      statEntries.length === 1
        ? "grid-cols-1"
        : statEntries.length === 2
          ? "grid-cols-2"
          : statEntries.length === 4 || statEntries.length === 8
            ? "grid-cols-2 sm:grid-cols-4"
            : "grid-cols-2 sm:grid-cols-3";

    const rawRuns = Number(detailArticle?.stats?.runs);
    const rawFours = Number(detailArticle?.stats?.fours);
    const rawSixes = Number(detailArticle?.stats?.sixes);
    const boundaryBreakdown =
      detailArticle?.category === "batting" &&
      Number.isFinite(rawRuns) &&
      rawRuns > 0 &&
      Number.isFinite(rawFours) &&
      Number.isFinite(rawSixes) &&
      rawFours >= 0 &&
      rawSixes >= 0 &&
      rawFours * 4 + rawSixes * 6 <= rawRuns
        ? {
            total: rawRuns,
            fourRuns: rawFours * 4,
            sixRuns: rawSixes * 6,
            otherRuns: Math.max(0, rawRuns - rawFours * 4 - rawSixes * 6),
            fours: rawFours,
            sixes: rawSixes,
          }
        : null;

    const relatedPool = [...liveIncoming, ...articles].filter(
      (a, idx, arr) =>
        a.id !== selectedArticleId && arr.findIndex((x) => x.id === a.id) === idx,
    );
    const relatedArticles = detailArticle
      ? [
          ...relatedPool.filter(
            (a) =>
              a.category === detailArticle.category ||
              (detailArticle.teamCode &&
                (a.teamCode === detailArticle.teamCode ||
                  a.opponentCode === detailArticle.teamCode)),
          ),
          ...relatedPool.filter(
            (a) =>
              a.category !== detailArticle.category &&
              (!detailArticle.teamCode ||
                (a.teamCode !== detailArticle.teamCode &&
                  a.opponentCode !== detailArticle.teamCode)),
          ),
        ].slice(0, 5)
      : relatedPool.slice(0, 5);

    const hasDistinctBody =
      detailArticle &&
      detailArticle.body.trim().length > 0 &&
      detailArticle.body.trim() !== detailArticle.summary.trim();

    const heroPlayerId =
      detailArticle?.playerName && detailArticle?.teamCode
        ? resolvePlayerId(detailArticle.teamCode, detailArticle.playerName)
        : null;
    const heroPhotoUrl =
      heroPlayerId && !heroImgFailed ? getPlayerImageUrlById(heroPlayerId) : null;

    const handleShareX = () => {
      if (!detailArticle) return;
      const text = encodeURIComponent(detailArticle.headline);
      const url = encodeURIComponent(window.location.href);
      window.open(`https://x.com/intent/tweet?text=${text}&url=${url}`, "_blank", "noopener,noreferrer");
    };

    return (
      <div className="grid gap-3 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-3">
          <article className="rounded-none border border-[#E2E8F0] bg-white dark:border-[#30363D] dark:bg-[#161B22]">
            {/* Minimal Breadcrumb Bar */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-2.5 dark:border-[#30363D] sm:px-8">
              <button
                type="button"
                onClick={onBackToList}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#475569] transition hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All News</span>
              </button>
              {detailArticle && (
                <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                  {estimateReadMinutes(detailArticle)} min read · {CATEGORY_LABEL[detailArticle.category] ?? detailArticle.category}
                </span>
              )}
            </div>

            {detailLoading ? (
              <div aria-busy="true">
                <div className="loading-progress-bar" aria-hidden="true" />
                <div className="space-y-4 px-5 py-6 sm:px-8 sm:py-7">
                  <div className="skeleton-shimmer h-3.5 w-48" />
                  <div className="skeleton-shimmer h-9 w-5/6" />
                  <div className="skeleton-shimmer h-4 w-64" />
                  <div className="flex gap-2">
                    <div className="skeleton-shimmer h-8 w-20" />
                    <div className="skeleton-shimmer h-8 w-20" />
                  </div>
                  <div className="skeleton-shimmer aspect-[16/9] w-full" />
                  <div className="space-y-2 pt-2">
                    <div className="skeleton-shimmer h-4 w-full" />
                    <div className="skeleton-shimmer h-4 w-5/6" />
                  </div>
                </div>
              </div>
            ) : !detailArticle ? (
              <div className="p-8 text-center">
                <p className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                  Article not found
                </p>
                <button
                  type="button"
                  onClick={onBackToList}
                  className="mt-3 bg-[#DC2626] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
                >
                  Return to News
                </button>
              </div>
            ) : (
              <div>
                <div className="px-5 py-6 sm:px-8 sm:py-7">
                  {/* Series / Milestone Kicker */}
                  <p className="text-[11px] font-bold uppercase tracking-[0.06em] text-[#475569] dark:text-[#94A3B8]">
                    {getKickerLabel(detailArticle.category)}
                    {detailArticle.teamCode && detailArticle.opponentCode
                      ? ` • ${detailArticle.teamCode} vs ${detailArticle.opponentCode}`
                      : ""}
                    {detailArticle.loopCount > 0 ? `, MATCH #${detailArticle.loopCount}` : ""}
                  </p>

                  {/* Large Bold Headline */}
                  <h1 className="mt-2 text-[26px] font-black leading-[1.12] tracking-[-0.02em] text-[#111827] dark:text-[#F8FAFC] sm:text-[36px]">
                    {detailArticle.headline}
                  </h1>

                  {/* Byline */}
                  <p className="mt-3 text-[12.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                    by{" "}
                    <span className="font-semibold text-[#1D4ED8] dark:text-[#60A5FA]">
                      {detailArticle.source === "ai" ? "Krikbuzz AI Desk" : "Krikbuzz Desk"}
                    </span>
                    <span className="mx-1.5" aria-hidden="true">•</span>
                    <span>Published on {formatPublishedDate(detailArticle.publishedAt)}</span>
                  </p>

                  {/* Crisp Action Buttons Row (matching reference style) */}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleCopyLink()}
                      className="inline-flex h-8 items-center gap-1.5 rounded-none bg-[#3B5998] px-3 text-[12px] font-bold text-white transition hover:bg-[#2F477A]"
                    >
                      {copiedLink ? (
                        <>
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Share</span>
                        </>
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={handleShareX}
                      className="inline-flex h-8 items-center gap-1.5 rounded-none bg-[#0F1419] px-3 text-[12px] font-bold text-white transition hover:bg-[#272C30] dark:border dark:border-[#30363D]"
                    >
                      <span className="text-[13px] font-black leading-none" aria-hidden="true">
                        𝕏
                      </span>
                      <span>Post</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSavedArticle(toggleBookmarkStorage(detailArticle.id))}
                      aria-label={savedArticle ? "Remove bookmark" : "Bookmark story"}
                      className={`inline-flex h-8 items-center gap-1.5 rounded-none border px-3 text-[12px] font-bold transition ${
                        savedArticle
                          ? "border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
                          : "border-[#CBD5E1] bg-white text-[#334155] hover:border-[#111827] hover:text-[#111827] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#CBD5E1] dark:hover:text-white"
                      }`}
                    >
                      <Bookmark
                        className="h-3.5 w-3.5"
                        fill={savedArticle ? "currentColor" : "none"}
                        aria-hidden="true"
                      />
                      <span>{savedArticle ? "Saved" : "Save"}</span>
                    </button>
                  </div>

                  {/* Full-Width Featured Visual Frame + Caption */}
                  <figure className="mt-5">
                    <div
                      onClick={
                        heroPlayerId && openPlayer
                          ? () => openPlayer(heroPlayerId)
                          : undefined
                      }
                      className={`relative aspect-[16/9] w-full overflow-hidden rounded-none bg-[#0F172A] sm:aspect-[16/8] ${
                        heroPlayerId && openPlayer ? "cursor-pointer" : ""
                      }`}
                    >
                      {heroPhotoUrl ? (
                        <>
                          {/* Ambient blurred backdrop from the same real portrait */}
                          <img
                            src={heroPhotoUrl}
                            alt=""
                            aria-hidden="true"
                            className="absolute inset-0 h-full w-full scale-110 object-cover object-top opacity-30 blur-2xl"
                          />
                          <div className="relative flex h-full w-full flex-col items-center justify-end sm:flex-row sm:items-end sm:justify-between sm:px-10">
                            <div className="hidden pb-8 sm:block">
                              <span className="inline-flex items-center gap-1.5 border border-white/20 bg-black/40 px-2.5 py-1 text-[10.5px] font-extrabold uppercase tracking-wider text-white">
                                <span
                                  className={`h-1.5 w-1.5 ${
                                    detailArticle.archiveMatchId ? "bg-slate-400" : "bg-[#EF4444]"
                                  }`}
                                />
                                {detailArticle.archiveMatchId ? "Final Result" : "Live Match"}
                              </span>
                              <p className="mt-3 text-2xl font-black tracking-tight text-white lg:text-3xl">
                                {detailArticle.playerName}
                              </p>
                              <div className="mt-1.5 flex items-center gap-2 text-xs font-bold text-slate-200">
                                {detailArticle.teamCode && (
                                  <TeamFlag team={detailArticle.teamCode} size={18} />
                                )}
                                <span>{detailArticle.teamCode}</span>
                                {detailArticle.opponentCode && (
                                  <>
                                    <span className="text-slate-400">vs</span>
                                    <TeamFlag team={detailArticle.opponentCode} size={18} />
                                    <span>{detailArticle.opponentCode}</span>
                                  </>
                                )}
                              </div>
                            </div>
                            <img
                              src={heroPhotoUrl}
                              alt={detailArticle.playerName ?? detailArticle.headline}
                              onError={() => setHeroImgFailed(true)}
                              className="h-[92%] w-auto max-w-[85%] object-contain object-bottom drop-shadow-2xl"
                            />
                          </div>
                        </>
                      ) : (
                        <div className="flex h-full w-full flex-col items-center justify-center gap-4 bg-[#111827] px-6 text-center">
                          <div className="flex items-center gap-5 sm:gap-7">
                            {detailArticle.teamCode && (
                              <div className="flex flex-col items-center gap-2">
                                <TeamFlag team={detailArticle.teamCode} size={56} />
                                <span className="text-xs font-black tracking-widest text-white">
                                  {detailArticle.teamCode}
                                </span>
                              </div>
                            )}
                            {detailArticle.teamCode && detailArticle.opponentCode && (
                              <span className="text-sm font-black uppercase tracking-[0.2em] text-slate-400">
                                vs
                              </span>
                            )}
                            {detailArticle.opponentCode && (
                              <div className="flex flex-col items-center gap-2">
                                <TeamFlag team={detailArticle.opponentCode} size={56} />
                                <span className="text-xs font-black tracking-widest text-white">
                                  {detailArticle.opponentCode}
                                </span>
                              </div>
                            )}
                          </div>
                          {detailArticle.playerName && (
                            <p className="text-lg font-black tracking-tight text-white">
                              {detailArticle.playerName}
                            </p>
                          )}
                        </div>
                      )}
                    </div>
                    <figcaption className="mt-2 text-[12.5px] leading-snug text-[#64748B] dark:text-[#94A3B8]">
                      {detailArticle.summary} © Krikbuzz Live
                    </figcaption>
                  </figure>

                  {/* Body Copy */}
                  <div className="mt-5 max-w-[68ch] space-y-4 text-[15.5px] leading-[1.78] text-[#1F2937] dark:text-[#CBD5E1]">
                    {hasDistinctBody ? (
                      <div className="whitespace-pre-line">{detailArticle.body}</div>
                    ) : (
                      <p>{detailArticle.summary}</p>
                    )}
                  </div>

                  {/* Verified Figures Grid (adaptive columns — zero orphan squares) */}
                  {statEntries.length > 0 && (
                    <div className="mt-7">
                      <div className="mb-2.5 flex items-center gap-2.5">
                        <h2 className="shrink-0 text-[10.5px] font-extrabold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Key Figures
                        </h2>
                        <div className="h-px flex-1 border-t border-[#E2E8F0] dark:border-[#30363D]" />
                      </div>
                      <dl
                        className={`grid ${statGridCols} gap-px border border-[#E2E8F0] bg-[#E2E8F0] dark:border-[#30363D] dark:bg-[#30363D]`}
                      >
                        {statEntries.map(([k, v]) => (
                          <div
                            key={k}
                            className="bg-[#F8FAFC] px-4 py-3 transition hover:bg-[#F1F5F9] dark:bg-[#0D1117] dark:hover:bg-[#1C222B]"
                          >
                            <dt className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              {k.replace(/([A-Z])/g, " $1").replace(/_/g, " ")}
                            </dt>
                            <dd className="mt-1 text-[20px] font-black leading-tight tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                              {String(v === "simulation_record" ? "Sim Record" : v)}
                            </dd>
                          </div>
                        ))}
                      </dl>

                      {/* Runs Breakdown Bar (derived strictly from verified runs, 4s, 6s) */}
                      {boundaryBreakdown && (
                        <div className="mt-2.5 border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 dark:border-[#30363D] dark:bg-[#0D1117]">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                            <span className="font-extrabold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              Scoring Breakdown
                            </span>
                            <span className="font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                              {boundaryBreakdown.fourRuns + boundaryBreakdown.sixRuns} of{" "}
                              {boundaryBreakdown.total} in boundaries (
                              {Math.round(
                                ((boundaryBreakdown.fourRuns + boundaryBreakdown.sixRuns) /
                                  boundaryBreakdown.total) *
                                  100,
                              )}
                              %)
                            </span>
                          </div>
                          <div className="mt-2 flex h-2 w-full overflow-hidden bg-[#E2E8F0] dark:bg-[#21262D]">
                            {boundaryBreakdown.fourRuns > 0 && (
                              <div
                                className="h-full bg-[#1D4ED8] dark:bg-[#3B82F6]"
                                style={{
                                  width: `${(boundaryBreakdown.fourRuns / boundaryBreakdown.total) * 100}%`,
                                }}
                                title={`Fours: ${boundaryBreakdown.fourRuns} runs`}
                              />
                            )}
                            {boundaryBreakdown.sixRuns > 0 && (
                              <div
                                className="h-full bg-[#6D28D9] dark:bg-[#8B5CF6]"
                                style={{
                                  width: `${(boundaryBreakdown.sixRuns / boundaryBreakdown.total) * 100}%`,
                                }}
                                title={`Sixes: ${boundaryBreakdown.sixRuns} runs`}
                              />
                            )}
                            {boundaryBreakdown.otherRuns > 0 && (
                              <div
                                className="h-full bg-[#94A3B8] dark:bg-[#475569]"
                                style={{
                                  width: `${(boundaryBreakdown.otherRuns / boundaryBreakdown.total) * 100}%`,
                                }}
                                title={`Running: ${boundaryBreakdown.otherRuns} runs`}
                              />
                            )}
                          </div>
                          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] font-medium tabular-nums text-[#475569] dark:text-[#94A3B8]">
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 bg-[#1D4ED8] dark:bg-[#3B82F6]" />
                              {boundaryBreakdown.fours}×4 ({boundaryBreakdown.fourRuns})
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 bg-[#6D28D9] dark:bg-[#8B5CF6]" />
                              {boundaryBreakdown.sixes}×6 ({boundaryBreakdown.sixRuns})
                            </span>
                            <span className="inline-flex items-center gap-1.5">
                              <span className="h-2 w-2 bg-[#94A3B8] dark:bg-[#475569]" />
                              Running ({boundaryBreakdown.otherRuns})
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {detailArticle.category === "record" && (
                    <p className="mt-4 border-l-2 border-[#94A3B8] pl-3 text-[11px] italic text-[#64748B] dark:text-[#94A3B8]">
                      Note: Records shown here are Krikbuzz Live simulation records verified against
                      stored demo matches, not real-world international cricket records.
                    </p>
                  )}
                </div>

                {/* Integrated Match Action Footer */}
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3.5 dark:border-[#30363D] dark:bg-[#0D1117] sm:px-8">
                  <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                    {detailArticle.teamCode && <TeamFlag team={detailArticle.teamCode} size={18} />}
                    {detailArticle.opponentCode && (
                      <TeamFlag team={detailArticle.opponentCode} size={18} />
                    )}
                    <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {detailArticle.teamCode && detailArticle.opponentCode
                        ? `${detailArticle.teamCode} vs ${detailArticle.opponentCode}`
                        : "Match Centre"}
                    </span>
                    {detailArticle.loopCount > 0 && <span>· Match #{detailArticle.loopCount}</span>}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {detailArticle.archiveMatchId ? (
                      <>
                        <button
                          type="button"
                          onClick={() => onOpenMatch(detailArticle.archiveMatchId!, "report")}
                          className="inline-flex items-center gap-1.5 bg-[#DC2626] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                        >
                          <span>Post-Match Report</span>
                          <ExternalLink className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenMatch(detailArticle.archiveMatchId!, "live")}
                          className="border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#111827] transition hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#30363D] dark:bg-[#161B22] dark:text-[#F8FAFC]"
                        >
                          Full Scorecard
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onOpenMatch(detailArticle.matchId, "live")}
                        className="inline-flex items-center gap-1.5 bg-[#DC2626] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                      >
                        <span>Open Live Match Centre</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}
          </article>

          {/* More Stories */}
          {relatedArticles.length > 0 && (
            <section className="editorial-card overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
                  More Cricket Stories
                </h2>
                <button
                  type="button"
                  onClick={onBackToList}
                  className="text-[11px] font-bold text-[#DC2626] hover:underline dark:text-[#EF4444]"
                >
                  View all
                </button>
              </div>
              <div className="space-y-2.5 bg-[#E5E8EC] p-2.5 dark:bg-[#0D1117] sm:p-3">
                {relatedArticles.map((article) => (
                  <NewsCard
                    key={article.id}
                    article={article}
                    timeLabel={formatTimeAgo(article.publishedAt)}
                    onOpen={(id) => onOpenArticle(id)}
                  />
                ))}
              </div>
            </section>
          )}
        </div>

        <SimulationRecordsCard records={records} onOpenMatch={onOpenMatch} />
      </div>
    );
  }

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_320px] lg:items-start">
      <section className="editorial-card overflow-hidden">
        {/* Header & Category Tabs */}
        <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
          <div className="flex items-center gap-2">
            <Newspaper className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
            <h1 className="text-[15px] font-black tracking-tight text-[#111827] dark:text-[#F8FAFC]">
              Cricket News & Milestones
            </h1>
          </div>
          <span className="text-[11px] font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
            {total} {total === 1 ? "article" : "articles"}
          </span>
        </div>

        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#E2E8F0] px-3 dark:border-[#30363D]">
          {FILTERS.map((f) => {
            const active = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={`shrink-0 whitespace-nowrap border-b-[3px] px-3 py-2.5 text-xs font-bold transition ${
                  active
                    ? "border-[#DC2626] text-[#DC2626] dark:border-[#EF4444] dark:text-[#EF4444]"
                    : "border-transparent text-[#475569] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                }`}
              >
                {f.label}
              </button>
            );
          })}
        </div>

        {/* Articles List */}
        {loading ? (
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]" aria-busy="true">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-3.5 p-4">
                <div className="skeleton-shimmer h-[76px] w-[104px] shrink-0 sm:h-[88px] sm:w-[132px]" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="skeleton-shimmer h-3 w-24" />
                  <div className="skeleton-shimmer h-4 w-4/5" />
                  <div className="skeleton-shimmer h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
        ) : articles.length === 0 ? (
          <div className="p-10 text-center">
            <Newspaper className="mx-auto h-7 w-7 text-[#94A3B8]" aria-hidden="true" />
            <p className="mt-2 text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
              No stories in this category yet
            </p>
            <p className="mt-1 text-xs text-[#64748B] dark:text-[#94A3B8]">
              New articles publish automatically as batters hit 50s/100s, bowlers claim hauls, and
              matches finish.
            </p>
          </div>
        ) : (
          <div className="space-y-2.5 bg-[#E5E8EC] p-2.5 dark:bg-[#0D1117] sm:p-3">
            {articles.map((article) => (
              <NewsCard
                key={article.id}
                article={article}
                timeLabel={formatTimeAgo(article.publishedAt)}
                onOpen={(id) => onOpenArticle(id)}
              />
            ))}
          </div>
        )}

        {hasMore && (
          <div className="border-t border-[#E2E8F0] p-3 text-center dark:border-[#30363D]">
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void fetchArticles(filter, page + 1, true)}
              className="border border-[#CBD5E1] bg-white px-4 py-1.5 text-xs font-bold text-[#111827] transition hover:border-[#DC2626] hover:text-[#DC2626] disabled:opacity-60 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#F8FAFC]"
            >
              {loadingMore ? "Loading…" : "Load more stories"}
            </button>
          </div>
        )}
      </section>

      <SimulationRecordsCard records={records} onOpenMatch={onOpenMatch} />
    </div>
  );
}

function SimulationRecordsCard({
  records,
  onOpenMatch,
}: {
  records: HistoricalRecordsOverview | null;
  onOpenMatch: (matchId: string, tab?: "live" | "report") => void;
}) {
  if (!records || records.completedMatchesCount === 0) return null;

  const rows: Array<{ label: string; value: string; sub: string; matchId?: string }> = [];
  if (records.topRunScorer) {
    rows.push({
      label: "Most Runs",
      value: `${records.topRunScorer.runs}`,
      sub: `${records.topRunScorer.name} (${records.topRunScorer.team})`,
    });
  }
  if (records.topWicketTaker) {
    rows.push({
      label: "Most Wickets",
      value: `${records.topWicketTaker.wickets}`,
      sub: `${records.topWicketTaker.name} (${records.topWicketTaker.team})`,
    });
  }
  if (records.mostCenturies) {
    rows.push({
      label: "Most Centuries",
      value: `${records.mostCenturies.count}`,
      sub: `${records.mostCenturies.name} (${records.mostCenturies.team})`,
    });
  }
  if (records.mostSixes) {
    rows.push({
      label: "Most Sixes",
      value: `${records.mostSixes.count}`,
      sub: `${records.mostSixes.name} (${records.mostSixes.team})`,
    });
  }
  if (records.bestBowlingFigures) {
    rows.push({
      label: "Best Bowling",
      value: `${records.bestBowlingFigures.wickets}/${records.bestBowlingFigures.runs}`,
      sub: `${records.bestBowlingFigures.name} (${records.bestBowlingFigures.team})`,
    });
  }
  if (records.highestTeamTotal) {
    rows.push({
      label: "Highest Team Total",
      value: `${records.highestTeamTotal.runs}/${records.highestTeamTotal.wickets}`,
      sub: records.highestTeamTotal.team,
      matchId: records.highestTeamTotal.matchId,
    });
  }
  if (records.highestSuccessfulChase) {
    rows.push({
      label: "Highest Chase",
      value: `${records.highestSuccessfulChase.runs}`,
      sub: `${records.highestSuccessfulChase.team} (target ${records.highestSuccessfulChase.target})`,
      matchId: records.highestSuccessfulChase.matchId,
    });
  }
  if (records.longestWinningStreak) {
    rows.push({
      label: "Longest Win Streak",
      value: `${records.longestWinningStreak.streak} wins`,
      sub: records.longestWinningStreak.team,
    });
  }
  if (records.mostPotm) {
    rows.push({
      label: "Most POTM Awards",
      value: `${records.mostPotm.count}`,
      sub: `${records.mostPotm.name} (${records.mostPotm.team})`,
    });
  }

  return (
    <aside className="editorial-card overflow-hidden lg:sticky lg:top-[88px] lg:self-start">
      <div className="border-b border-[#E2E8F0] px-4 py-3 dark:border-[#30363D]">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-[#DC2626] dark:text-[#EF4444]" aria-hidden="true" />
          <h2 className="text-[12px] font-extrabold uppercase tracking-wider text-[#111827] dark:text-[#F8FAFC]">
            Simulation Records
          </h2>
        </div>
        <p className="mt-0.5 text-[10.5px] text-[#64748B] dark:text-[#94A3B8]">
          Across {records.completedMatchesCount} stored Krikbuzz Live matches
        </p>
      </div>

      <dl className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
        {rows.map((r) => (
          <div key={r.label} className="px-4 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <dt className="font-medium text-[#64748B] dark:text-[#94A3B8]">{r.label}</dt>
              <dd className="font-black tabular-nums text-[#DC2626] dark:text-[#EF4444]">
                {r.value}
              </dd>
            </div>
            <div className="mt-0.5 flex items-center justify-between gap-2">
              <span className="truncate font-semibold text-[#111827] dark:text-[#F8FAFC]">
                {r.sub}
              </span>
              {r.matchId && (
                <button
                  type="button"
                  onClick={() => onOpenMatch(r.matchId!, "report")}
                  className="shrink-0 text-[10.5px] font-bold text-[#1D4ED8] hover:underline dark:text-[#60A5FA]"
                >
                  Report
                </button>
              )}
            </div>
          </div>
        ))}
      </dl>
    </aside>
  );
}
