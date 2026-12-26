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

  return (
    <article className="overflow-hidden rounded-lg border border-[#E2E8F0] bg-white transition hover:border-[#CBD5E1] dark:border-[#30363D] dark:bg-[#161B22] dark:hover:border-[#475569]">
      <div className="flex items-start gap-3 p-2.5 sm:gap-3.5 sm:p-3">
        <button
          type="button"
          onClick={() => onOpen(article.id)}
          className="group flex min-w-0 flex-1 items-start gap-3 text-left sm:gap-3.5"
        >
          {/* Left Landscape Thumbnail */}
          <div className="relative h-[76px] w-[104px] shrink-0 overflow-hidden rounded-md bg-[#0F172A] sm:h-[88px] sm:w-[132px]">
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
                  alt={article.playerName ?? article.headline}
                  loading="lazy"
                  decoding="async"
                  referrerPolicy="no-referrer"
                  onLoad={() => setImgLoaded(true)}
                  onError={() => setImgFailed(true)}
                  className={`relative h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.03] ${
                    imgLoaded ? "opacity-100" : "opacity-0"
                  }`}
                />
              </>
            ) : (
              <div className="flex h-full w-full items-center justify-center gap-1.5 bg-[#111827] px-2">
                {article.teamCode && <TeamFlag team={article.teamCode} size={28} />}
                {article.teamCode && article.opponentCode && (
                  <span className="text-[9.5px] font-bold uppercase text-slate-400">vs</span>
                )}
                {article.opponentCode && <TeamFlag team={article.opponentCode} size={28} />}
              </div>
            )}
          </div>

          {/* Right Editorial Text */}
          <div className="min-w-0 flex-1 py-0.5">
            <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#DC2626] dark:text-[#EF4444]">
              {kicker}
            </p>
            <h3 className="mt-0.5 line-clamp-2 text-[13.5px] font-extrabold leading-snug tracking-tight text-[#111827] group-hover:text-[#DC2626] dark:text-[#F8FAFC] dark:group-hover:text-[#EF4444] sm:text-[15px]">
              {article.headline}
            </h3>
            <p className="mt-1.5 text-[11px] font-medium text-[#64748B] dark:text-[#94A3B8]">
              {timeLabel} · {readMins} min read
            </p>
          </div>
        </button>

        {/* Minimal Bookmark Toggle */}
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setSaved(toggleBookmarkStorage(article.id));
          }}
          aria-label={saved ? "Remove bookmark" : "Bookmark story"}
          aria-pressed={saved}
          title={saved ? "Saved" : "Save story"}
          className={`shrink-0 p-1 transition ${
            saved
              ? "text-[#DC2626] dark:text-[#EF4444]"
              : "text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
          }`}
        >
          <Bookmark className="h-4 w-4" fill={saved ? "currentColor" : "none"} />
        </button>
      </div>
    </article>
  );
}
