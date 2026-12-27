import { Bookmark } from "lucide-react";
import { useState } from "react";
import type { NewsArticle } from "../types";
import { getPlayerImageUrlById, resolvePlayerId } from "./playerMeta";
import { TeamFlag } from "./TeamAssets";

const BOOKMARKS_KEY = "krikbuzz_saved_news";

export function loadBookmarks(): Set<string> {
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    return raw ? new Set(JSON.parse(raw) as string[]) : new Set();
  } catch {
    return new Set();
  }
}

export function toggleBookmarkStorage(id: string): boolean {
  const set = loadBookmarks();
  const next = !set.has(id);
  if (next) set.add(id);
  else set.delete(id);
  try {
    localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage errors
  }
  return next;
}

export function estimateReadMinutes(article: NewsArticle): number {
  const text = `${article.headline} ${article.summary} ${article.body ?? ""}`;
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.round(words / 180));
}

export function getKickerLabel(category: NewsArticle["category"]): string {
  switch (category) {
    case "report":
      return "MATCH REPORT";
    case "record":
      return "SIM RECORD";
    case "batting":
      return "BATTING MILESTONE";
    case "bowling":
      return "BOWLING MILESTONE";
    default:
      return "TEAM UPDATE";
  }
}

function extractStatBadge(article: NewsArticle): string | null {
  const s = article.stats ?? {};
  if (article.category === "batting") {
    const runs = s.runs;
    const balls = s.balls;
    if (runs !== undefined && runs !== null && balls !== undefined && balls !== null) {
      return `${runs} (${balls})`;
    }
    if (runs !== undefined && runs !== null) return `${runs} runs`;
  }
  if (article.category === "bowling") {
    const wickets = s.wickets;
    const runs = s.runs ?? s.runsConceded;
    if (wickets !== undefined && wickets !== null && runs !== undefined && runs !== null) {
      return `${wickets}/${runs}`;
    }
    if (wickets !== undefined && wickets !== null) return `${wickets} wkts`;
  }
  if (article.category === "report" && typeof s.margin === "string" && s.margin.trim()) {
    return s.margin.trim();
  }
  return null;
}

export function NewsCard({
  article,
  timeLabel,
  onOpen,
}: {
  article: NewsArticle;
  timeLabel: string;
  onOpen: (articleId: string) => void;
}) {
  const [saved, setSaved] = useState<boolean>(() => loadBookmarks().has(article.id));
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  const playerPhotoUrl =
    article.playerName && article.teamCode
      ? getPlayerImageUrlById(resolvePlayerId(article.teamCode, article.playerName))
      : null;
  const showPlayerPhoto = Boolean(playerPhotoUrl) && !imgFailed;

  const readMins = estimateReadMinutes(article);
  const kicker = getKickerLabel(article.category);
  const statBadge = extractStatBadge(article);
  const isLive = !article.archiveMatchId;

  return (
    <article className="group relative overflow-hidden rounded-none border border-[#E2E8F0] bg-white transition hover:border-[#CBD5E1] hover:bg-[#F8FAFC] dark:border-[#30363D] dark:bg-[#161B22] dark:hover:border-[#475569] dark:hover:bg-[#1C222B]">
      {/* Subtle left accent bar on hover */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-transparent transition group-hover:bg-[#DC2626] dark:group-hover:bg-[#EF4444]"
      />

      <div className="flex items-stretch gap-3 p-3 sm:gap-4 sm:p-3.5">
        <button
          type="button"
          onClick={() => onOpen(article.id)}
          className="flex min-w-0 flex-1 items-start gap-3 text-left sm:gap-4"
        >
          {/* Left Sharp Landscape Thumbnail */}
          <div className="relative h-[80px] w-[112px] shrink-0 overflow-hidden rounded-none bg-[#0F172A] sm:h-[104px] sm:w-[164px]">
            {showPlayerPhoto ? (
              <>
                {!imgLoaded && (
                  <span
                    className="skeleton-shimmer absolute inset-0"
                    aria-hidden="true"
                  />
                )}
                <img
                  src={playerPhotoUrl!}
                  alt=""
                  aria-hidden="true"
                  className="absolute inset-0 h-full w-full scale-110 object-cover object-top opacity-30 blur-lg"
                />
                <img
                  src={playerPhotoUrl!}
                  alt={article.playerName ?? article.headline}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className={`relative h-full w-full object-contain object-bottom transition duration-300 group-hover:scale-[1.04] ${
                    imgLoaded ? "opacity-100" : "opacity-0"
                  }`}
                />
              </>
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-[#111827] px-2">
                <div className="flex items-center gap-1.5 sm:gap-2">
                  {article.teamCode && <TeamFlag team={article.teamCode} size={28} />}
                  {article.teamCode && article.opponentCode && (
                    <span className="text-[9px] font-bold uppercase tracking-wider text-slate-400">
                      vs
                    </span>
                  )}
                  {article.opponentCode && <TeamFlag team={article.opponentCode} size={28} />}
                </div>
                {article.teamCode && article.opponentCode && (
                  <span className="text-[9.5px] font-extrabold tracking-widest text-slate-300">
                    {article.teamCode} · {article.opponentCode}
                  </span>
                )}
              </div>
            )}

            {/* Corner status / stat chip */}
            {statBadge ? (
              <span className="absolute bottom-0 left-0 bg-[#111827]/90 px-1.5 py-0.5 text-[9.5px] font-black tabular-nums tracking-wide text-white">
                {statBadge}
              </span>
            ) : (
              isLive && (
                <span className="absolute left-0 top-0 inline-flex items-center gap-1 bg-[#DC2626] px-1.5 py-0.5 text-[8.5px] font-extrabold uppercase tracking-wider text-white">
                  Live
                </span>
              )
            )}
          </div>

          {/* Right Editorial Text */}
          <div className="flex min-w-0 flex-1 flex-col justify-between self-stretch py-0.5">
            <div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span
                  className={`text-[10px] font-extrabold uppercase tracking-[0.06em] ${
                    article.category === "report"
                      ? "text-[#15803D] dark:text-[#10B981]"
                      : article.category === "record"
                        ? "text-[#92400E] dark:text-[#F59E0B]"
                        : "text-[#DC2626] dark:text-[#EF4444]"
                  }`}
                >
                  {kicker}
                </span>
                {article.teamCode && article.opponentCode && (
                  <span className="hidden items-center gap-1 text-[10px] font-semibold text-[#64748B] dark:text-[#94A3B8] sm:inline-flex">
                    <span aria-hidden="true">·</span>
                    <TeamFlag team={article.teamCode} size={12} />
                    <span>{article.teamCode}</span>
                    <span className="text-[#94A3B8]">vs</span>
                    <TeamFlag team={article.opponentCode} size={12} />
                    <span>{article.opponentCode}</span>
                  </span>
                )}
              </div>

              <h3 className="mt-1 line-clamp-2 text-[14px] font-black leading-[1.24] tracking-tight text-[#111827] transition group-hover:text-[#DC2626] dark:text-[#F8FAFC] dark:group-hover:text-[#EF4444] sm:text-[16.5px]">
                {article.headline}
              </h3>

              {article.summary && (
                <p className="mt-1 hidden line-clamp-1 text-[12.5px] leading-snug text-[#475569] dark:text-[#94A3B8] sm:block">
                  {article.summary}
                </p>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between gap-2 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              <span className="truncate tabular-nums">
                {timeLabel} · {readMins} min read
                {article.loopCount > 0 ? ` · Match #${article.loopCount}` : ""}
              </span>
            </div>
          </div>
        </button>

        {/* Bookmark Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSaved(toggleBookmarkStorage(article.id));
          }}
          aria-label={saved ? "Remove bookmark" : "Bookmark story"}
          aria-pressed={saved}
          title={saved ? "Saved" : "Save story"}
          className={`flex h-7 w-7 shrink-0 items-center justify-center self-start border transition ${
            saved
              ? "border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
              : "border-transparent text-[#64748B] hover:border-[#E2E8F0] hover:bg-white hover:text-[#111827] dark:text-[#94A3B8] dark:hover:border-[#30363D] dark:hover:bg-[#0D1117] dark:hover:text-white"
          }`}
        >
          <Bookmark className="h-3.5 w-3.5" fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
    </article>
  );
}
