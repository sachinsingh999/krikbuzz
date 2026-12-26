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
import { resolvePlayerId } from "./playerMeta";
import { PlayerAvatar, TeamFlag } from "./TeamAssets";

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

    return (
      <div className="grid gap-3 lg:grid-cols-[1fr_320px] lg:items-start">
        <div className="space-y-3">
          <article className="editorial-card overflow-hidden">
            {/* Top Utility Bar */}
            <div className="flex items-center justify-between border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D] sm:px-5">
              <button
                type="button"
                onClick={onBackToList}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-[#475569] transition hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>All News</span>
              </button>

              {detailArticle && (
                <div className="flex items-center gap-2">
                  <span className="border border-[#DC2626]/30 bg-[#FEF2F2] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#EF4444]">
                    {CATEGORY_LABEL[detailArticle.category] ?? detailArticle.category}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSavedArticle(toggleBookmarkStorage(detailArticle.id))}
                    aria-label={savedArticle ? "Remove bookmark" : "Bookmark story"}
                    title={savedArticle ? "Saved" : "Save story"}
                    className={`inline-flex h-7 w-7 items-center justify-center border transition ${
                      savedArticle
                        ? "border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
                        : "border-[#E2E8F0] text-[#475569] hover:border-[#CBD5E1] hover:text-[#111827] dark:border-[#30363D] dark:text-[#94A3B8] dark:hover:text-white"
                    }`}
                  >
                    <Bookmark className="h-3.5 w-3.5" fill={savedArticle ? "currentColor" : "none"} />
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    aria-label="Copy article link"
                    title={copiedLink ? "Link copied" : "Copy link"}
                    className="inline-flex h-7 items-center gap-1 border border-[#E2E8F0] px-2 text-[11px] font-semibold text-[#475569] transition hover:border-[#CBD5E1] hover:text-[#111827] dark:border-[#30363D] dark:text-[#94A3B8] dark:hover:text-white"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Share2 className="h-3 w-3" />
                        <span className="hidden sm:inline">Share</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>

            {detailLoading ? (
              <div aria-busy="true">
                <div className="loading-progress-bar" aria-hidden="true" />
                <div className="space-y-3 p-5 sm:p-6">
                  <div className="skeleton-shimmer h-28 w-full" />
                  <div className="skeleton-shimmer h-7 w-3/4" />
                  <div className="skeleton-shimmer h-4 w-full" />
                  <div className="skeleton-shimmer h-20 w-full" />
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
                {/* Compact Editorial Hero Banner */}
                {(detailArticle.teamCode || detailArticle.playerName) && (
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] bg-[#0F172A] px-5 py-4 text-white dark:border-[#30363D] dark:bg-[#0D1117] sm:px-6">
                    <div className="flex items-center gap-3">
                      {detailArticle.playerName && detailArticle.teamCode ? (
                        <PlayerAvatar
                          playerId={resolvePlayerId(detailArticle.teamCode, detailArticle.playerName)}
                          team={detailArticle.teamCode}
                          name={detailArticle.playerName}
                          shape="square"
                          className="h-14 w-14 rounded-none border border-white/20 bg-slate-800"
                        />
                      ) : detailArticle.teamCode ? (
                        <div className="flex items-center gap-2">
                          <TeamFlag team={detailArticle.teamCode} size={36} />
                          {detailArticle.opponentCode && (
                            <>
                              <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                                vs
                              </span>
                              <TeamFlag team={detailArticle.opponentCode} size={36} />
                            </>
                          )}
                        </div>
                      ) : null}

                      <div className="min-w-0">
                        <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-[#F87171]">
                          {getKickerLabel(detailArticle.category)}
                          {detailArticle.loopCount > 0 ? ` · Match #${detailArticle.loopCount}` : ""}
                        </p>
                        <p className="mt-0.5 text-sm font-extrabold tracking-tight text-white">
                          {detailArticle.playerName
                            ? `${detailArticle.playerName}${detailArticle.teamCode ? ` (${detailArticle.teamCode})` : ""}`
                            : detailArticle.teamCode && detailArticle.opponentCode
                              ? `${detailArticle.teamCode} vs ${detailArticle.opponentCode}`
                              : detailArticle.teamCode ?? "Krikbuzz Match Desk"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-300">
                      <span
                        className={`inline-block h-1.5 w-1.5 ${
                          detailArticle.archiveMatchId ? "bg-slate-400" : "bg-[#EF4444]"
                        }`}
                      />
                      <span>{detailArticle.archiveMatchId ? "Completed Match" : "Live Match"}</span>
                    </div>
                  </div>
                )}

                {/* Article Content */}
                <div className="p-5 sm:p-6">
                  <h1 className="text-[22px] font-black leading-tight tracking-tight text-[#111827] dark:text-[#F8FAFC] sm:text-[26px]">
                    {detailArticle.headline}
                  </h1>

                  <div className="mt-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-[#E2E8F0] pb-3.5 text-[11.5px] font-medium text-[#64748B] dark:border-[#30363D] dark:text-[#94A3B8]">
                    <span>{formatTimeAgo(detailArticle.publishedAt)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {detailArticle.source === "ai" ? "AI-assisted recap" : "Verified Match Desk"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{estimateReadMinutes(detailArticle)} min read</span>
                    {detailArticle.teamCode && detailArticle.opponentCode && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 font-semibold text-[#334155] dark:text-[#CBD5E1]">
                          <TeamFlag team={detailArticle.teamCode} size={13} />
                          <span>{detailArticle.teamCode}</span>
                          <span className="text-[#94A3B8]">vs</span>
                          <TeamFlag team={detailArticle.opponentCode} size={13} />
                          <span>{detailArticle.opponentCode}</span>
                        </span>
                      </>
                    )}
                  </div>

                  {/* Lead Standfirst */}
                  <p className="mt-4 border-l-[3px] border-[#DC2626] bg-[#F8FAFC] px-3.5 py-2.5 text-[14px] font-semibold leading-relaxed text-[#1E293B] dark:border-[#EF4444] dark:bg-[#0D1117] dark:text-[#E2E8F0]">
                    {detailArticle.summary}
                  </p>

                  {/* Body Copy */}
                  {hasDistinctBody && (
                    <div className="mt-4 max-w-[68ch] space-y-3 whitespace-pre-line text-[14px] leading-[1.7] text-[#334155] dark:text-[#CBD5E1]">
                      {detailArticle.body}
                    </div>
                  )}

                  {/* Verified Figures Grid */}
                  {statEntries.length > 0 && (
                    <div className="mt-5">
                      <div className="mb-2 flex items-center gap-2.5">
                        <h2 className="shrink-0 text-[10.5px] font-extrabold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                          Key Figures
                        </h2>
                        <div className="h-px flex-1 border-t border-dashed border-[#CBD5E1] dark:border-[#30363D]" />
                      </div>
                      <dl className="grid grid-cols-2 gap-px border border-[#E2E8F0] bg-[#E2E8F0] dark:border-[#30363D] dark:bg-[#30363D] sm:grid-cols-3 md:grid-cols-4">
                        {statEntries.map(([k, v]) => (
                          <div
                            key={k}
                            className="bg-white px-3.5 py-2.5 dark:bg-[#161B22]"
                          >
                            <dt className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                              {k.replace(/([A-Z])/g, " $1").replace(/_/g, " ")}
                            </dt>
                            <dd className="mt-0.5 text-[18px] font-black leading-tight tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                              {String(v === "simulation_record" ? "Sim Record" : v)}
                            </dd>
                          </div>
                        ))}
                      </dl>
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
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E2E8F0] bg-[#F8FAFC] px-5 py-3 dark:border-[#30363D] dark:bg-[#0D1117] sm:px-6">
                  <div className="flex items-center gap-2 text-xs text-[#475569] dark:text-[#94A3B8]">
                    {detailArticle.teamCode && <TeamFlag team={detailArticle.teamCode} size={18} />}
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
    <aside className="editorial-card overflow-hidden">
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
