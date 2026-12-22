import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Newspaper, Trophy } from "lucide-react";
import { api } from "../api/client";
import type { HistoricalRecordsOverview, NewsArticle } from "../types";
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

  if (selectedArticleId) {
    return (
      <div className="grid gap-3 lg:grid-cols-[1fr_320px] lg:items-start">
        <article className="editorial-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] px-5 py-3 dark:border-[#30363D]">
            <button
              type="button"
              onClick={onBackToList}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#475569] hover:text-[#DC2626] dark:text-[#94A3B8] dark:hover:text-[#EF4444]"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to News</span>
            </button>
            {detailArticle && (
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
                {CATEGORY_LABEL[detailArticle.category] ?? detailArticle.category}
              </span>
            )}
          </div>

          {detailLoading ? (
            <div className="space-y-3 p-6">
              <div className="h-7 w-3/4 animate-pulse bg-slate-200 dark:bg-slate-800" />
              <div className="h-4 w-full animate-pulse bg-slate-200 dark:bg-slate-800" />
              <div className="h-24 w-full animate-pulse bg-slate-200 dark:bg-slate-800" />
            </div>
          ) : !detailArticle ? (
            <div className="p-8 text-center">
              <p className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                Article not found
              </p>
              <button
                type="button"
                onClick={onBackToList}
                className="mt-3 bg-[#DC2626] px-3 py-1.5 text-xs font-bold text-white"
              >
                Return to News
              </button>
            </div>
          ) : (
            <div className="p-5 sm:p-7">
              <div className="flex items-start gap-4">
                {detailArticle.playerName && detailArticle.teamCode ? (
                  <PlayerAvatar
                    team={detailArticle.teamCode}
                    name={detailArticle.playerName}
                    size={64}
                    shape="square"
                  />
                ) : detailArticle.teamCode ? (
                  <TeamFlag team={detailArticle.teamCode} size={52} />
                ) : null}
                <div className="min-w-0 flex-1">
                  <h1 className="text-xl font-black leading-tight tracking-tight text-[#111827] dark:text-[#F8FAFC] sm:text-2xl">
                    {detailArticle.headline}
                  </h1>
                  <p className="mt-1.5 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    {formatTimeAgo(detailArticle.publishedAt)} ·{" "}
                    {detailArticle.source === "ai" ? "AI-assisted recap" : "Verified match desk"}
                    {detailArticle.matchCycleId ? ` · ${detailArticle.matchCycleId}` : ""}
                  </p>
                </div>
              </div>

              <p className="mt-4 border-l-2 border-[#DC2626] pl-3.5 text-sm font-semibold leading-relaxed text-[#334155] dark:border-[#EF4444] dark:text-[#CBD5E1]">
                {detailArticle.summary}
              </p>

              <div className="mt-4 space-y-3 whitespace-pre-line text-[14px] leading-relaxed text-[#111827] dark:text-[#E2E8F0]">
                {detailArticle.body}
              </div>

              {Object.keys(detailArticle.stats ?? {}).length > 0 && (
                <div className="mt-6 border-t border-[#E2E8F0] pt-4 dark:border-[#30363D]">
                  <h2 className="text-[11px] font-extrabold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                    Verified Match Figures
                  </h2>
                  <dl className="mt-2.5 grid grid-cols-2 gap-x-6 gap-y-2 text-xs sm:grid-cols-3">
                    {Object.entries(detailArticle.stats)
                      .filter(([, v]) => v !== null && v !== undefined && v !== "")
                      .map(([k, v]) => (
                        <div key={k} className="border-b border-[#E2E8F0]/70 pb-1.5 dark:border-[#30363D]/70">
                          <dt className="text-[10.5px] capitalize text-[#64748B] dark:text-[#94A3B8]">
                            {k.replace(/([A-Z])/g, " $1").replace(/_/g, " ")}
                          </dt>
                          <dd className="font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                            {String(v === "simulation_record" ? "Krikbuzz Live sim record" : v)}
                          </dd>
                        </div>
                      ))}
                  </dl>
                </div>
              )}

              {detailArticle.category === "record" && (
                <p className="mt-4 text-[11px] italic text-[#64748B] dark:text-[#94A3B8]">
                  Note: Records shown here are Krikbuzz Live simulation records verified against
                  stored demo matches, not real-world international cricket records.
                </p>
              )}

              <div className="mt-6 flex flex-wrap gap-2.5 border-t border-[#E2E8F0] pt-4 dark:border-[#30363D]">
                {detailArticle.archiveMatchId ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenMatch(detailArticle.archiveMatchId!, "report")}
                      className="bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                    >
                      View Post-Match Report & Awards
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenMatch(detailArticle.archiveMatchId!, "live")}
                      className="border border-[#CBD5E1] px-4 py-2 text-xs font-bold text-[#111827] hover:border-[#DC2626] dark:border-[#30363D] dark:text-[#F8FAFC]"
                    >
                      View Full Scorecard
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => onOpenMatch(detailArticle.matchId, "live")}
                    className="bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                  >
                    Open Live Match Centre
                  </button>
                )}
              </div>
            </div>
          )}
        </article>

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
          <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="flex gap-3.5 p-4">
                <div className="h-14 w-14 shrink-0 animate-pulse bg-slate-200 dark:bg-slate-800" />
                <div className="flex-1 space-y-2">
                  <div className="h-4 w-3/4 animate-pulse bg-slate-200 dark:bg-slate-800" />
                  <div className="h-3 w-full animate-pulse bg-slate-200 dark:bg-slate-800" />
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
          <ul className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
            {articles.map((article) => (
              <li key={article.id}>
                <button
                  type="button"
                  onClick={() => onOpenArticle(article.id)}
                  className="flex w-full items-start gap-3.5 p-4 text-left transition hover:bg-[#EBEDF0] dark:hover:bg-[#21262D]"
                >
                  {article.playerName && article.teamCode ? (
                    <PlayerAvatar
                      team={article.teamCode}
                      name={article.playerName}
                      size={52}
                      shape="square"
                    />
                  ) : article.teamCode ? (
                    <div className="flex h-[52px] w-[52px] shrink-0 items-center justify-center border border-[#D5DAE0] bg-white dark:border-[#30363D] dark:bg-[#0D1117]">
                      <TeamFlag team={article.teamCode} size={32} />
                    </div>
                  ) : null}

                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-[10.5px] font-bold uppercase tracking-wide">
                      <span
                        className={
                          article.category === "record" || article.priority >= 4
                            ? "text-[#DC2626] dark:text-[#EF4444]"
                            : article.category === "report"
                              ? "text-[#15803D] dark:text-[#10B981]"
                              : "text-[#475569] dark:text-[#94A3B8]"
                        }
                      >
                        {CATEGORY_LABEL[article.category] ?? article.category}
                      </span>
                      {article.priority >= 4 && (
                        <span className="text-[#DC2626] dark:text-[#EF4444]">· Major</span>
                      )}
                      <span className="font-normal normal-case text-[#64748B] dark:text-[#94A3B8]">
                        {formatTimeAgo(article.publishedAt)}
                      </span>
                    </div>

                    <h2 className="mt-1 text-[14.5px] font-bold leading-snug text-[#111827] dark:text-[#F8FAFC]">
                      {article.headline}
                    </h2>
                    <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[#475569] dark:text-[#CBD5E1]">
                      {article.summary}
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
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
