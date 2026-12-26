import { lazy, Suspense, useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  Archive,
  Bell,
  BellOff,
  Download,
  Eye,
  Home,
  Lock,
  LogOut,
  Menu,
  Moon,
  Newspaper,
  Radio,
  Sparkles,
  Sun,
  Trophy,
  UserRound,
  WifiOff,
  X,
  Zap,
} from "lucide-react";
import { api, ApiError, invalidateApiCache } from "./api/client";
import type { AdminSection } from "./components/AdminDashboard";
import { AuthModal } from "./components/AuthModal";
import { LandingPage } from "./components/LandingPage";
import { LiveCardView } from "./components/LiveCardView";
import { InfoTab, OversTab, SquadsTab } from "./components/MatchTabsExtras";
import { registerTeamsCatalog } from "./components/playerMeta";
import { PlayerNavProvider } from "./components/PlayerNavContext";
import { TeamFlag } from "./components/TeamAssets";
import { useMatchSocket } from "./hooks/useMatchSocket";
import { formatViewCount } from "./utils/formatViews";

// Route- & tab-level code splitting so initial load stays fast and small.
const AdminDashboard = lazy(() =>
  import("./components/AdminDashboard").then((m) => ({ default: m.AdminDashboard })),
);
const ArchivesPage = lazy(() =>
  import("./components/ArchivesPage").then((m) => ({ default: m.ArchivesPage })),
);
const AskTab = lazy(() =>
  import("./components/AskTab").then((m) => ({ default: m.AskTab })),
);
const ChatTab = lazy(() =>
  import("./components/ChatTab").then((m) => ({ default: m.ChatTab })),
);
const GraphsTab = lazy(() =>
  import("./components/GraphsTab").then((m) => ({ default: m.GraphsTab })),
);
const LeaderboardTab = lazy(() =>
  import("./components/LeaderboardTab").then((m) => ({ default: m.LeaderboardTab })),
);
const NewsPage = lazy(() =>
  import("./components/NewsPage").then((m) => ({ default: m.NewsPage })),
);
const PlayerProfilePage = lazy(() =>
  import("./components/PlayerProfilePage").then((m) => ({ default: m.PlayerProfilePage })),
);
const PostMatchSummary = lazy(() =>
  import("./components/PostMatchSummary").then((m) => ({ default: m.PostMatchSummary })),
);
const PredictTab = lazy(() =>
  import("./components/PredictTab").then((m) => ({ default: m.PredictTab })),
);
const ScorecardTab = lazy(() =>
  import("./components/ScorecardTab").then((m) => ({ default: m.ScorecardTab })),
);
const StandingsPage = lazy(() =>
  import("./components/StandingsPage").then((m) => ({ default: m.StandingsPage })),
);
const SummaryTab = lazy(() =>
  import("./components/SummaryTab").then((m) => ({ default: m.SummaryTab })),
);

function SectionSkeleton({ compact = false }: { compact?: boolean }) {
  return (
    <div
      aria-busy="true"
      aria-label="Loading section"
      className="editorial-card overflow-hidden"
    >
      <div className="loading-progress-bar" aria-hidden="true" />
      <div className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <div className="skeleton-shimmer h-4 w-1/3" />
          <div className="skeleton-shimmer h-3 w-16" />
        </div>
        <div className={`skeleton-shimmer w-full ${compact ? "h-24" : "h-44"}`} />
        {!compact && (
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="skeleton-shimmer h-24" />
            <div className="skeleton-shimmer h-24" />
          </div>
        )}
        <div className="space-y-2 pt-1">
          <div className="skeleton-shimmer h-3 w-5/6" />
          <div className="skeleton-shimmer h-3 w-2/3" />
        </div>
      </div>
    </div>
  );
}
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchCompletedPayload,
  MatchStatsSnapshot,
  MatchSummary,
  NewsArticle,
  NewsFeedItem,
  PostMatchReport,
  PredictionRecord,
  TeamStandingRow,
  UpcomingFixture,
  User,
} from "./types";

type TabId =
  | "info"
  | "live"
  | "scorecard"
  | "report"
  | "squads"
  | "overs"
  | "graphs"
  | "summary"
  | "predict"
  | "ranks"
  | "chat"
  | "ask";

const TABS: Array<{ id: TabId; label: string }> = [
  { id: "info", label: "Info" },
  { id: "live", label: "Live" },
  { id: "scorecard", label: "Scorecard" },
  { id: "report", label: "Report" },
  { id: "squads", label: "Squads" },
  { id: "overs", label: "Overs" },
  { id: "graphs", label: "Graphs" },
  { id: "summary", label: "Highlights" },
  { id: "predict", label: "Predict" },
  { id: "ranks", label: "Fan Ranks" },
  { id: "chat", label: "Chat" },
  { id: "ask", label: "Ask AI" },
];

const MATCH_ID = "demo";
const TOKEN_KEY = "krikbuzz:token";
const OFFLINE_CACHE_KEY = "krikbuzz:offlineScorecard";
const WICKET_ALERTS_KEY = "krikbuzz:wicketAlerts";
const NEWS_FEED_KEY = "krikbuzz:newsFeed";

function articleToFeedItem(article: NewsArticle): NewsFeedItem {
  const feedCat: NewsFeedItem["category"] =
    article.category === "report"
      ? "Final"
      : article.category === "record" ||
          article.category === "batting" ||
          article.category === "bowling"
        ? "Milestone"
        : "Live";
  return {
    id: `article-${article.id}`,
    articleId: article.id,
    headline: article.headline,
    category: feedCat,
    matchId: article.archiveMatchId ?? article.matchId,
    isArchive: Boolean(article.archiveMatchId),
    createdAt: article.publishedAt,
  };
}

function mergeNewsItems(existing: NewsFeedItem[], incoming: NewsFeedItem[]): NewsFeedItem[] {
  const byId = new Map<string, NewsFeedItem>();
  for (const item of existing) byId.set(item.id, item);
  for (const item of incoming) {
    if (!byId.has(item.id)) byId.set(item.id, item);
  }
  return Array.from(byId.values())
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
    .slice(0, 300);
}

const VALID_TAB_IDS = new Set<TabId>(TABS.map((t) => t.id));
const VALID_ADMIN_SECTIONS = new Set<AdminSection>([
  "overview",
  "control",
  "fixtures",
  "teams",
  "players",
  "users",
  "news",
  "moderation",
  "health",
  "settings",
]);

function parseRouteFromPathname(pathname: string): {
  view: "home" | "match" | "news" | "archives" | "admin" | "rankings" | "player";
  matchId: string;
  tab: TabId;
  articleId: string | null;
  playerId: string | null;
  adminSection: AdminSection;
} {
  const cleaned = pathname.replace(/\/+$/, "") || "/";
  if (cleaned === "/" || cleaned === "/home") {
    return { view: "home", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
  }
  const playerRoute = cleaned.match(/^\/players\/([^/]+)$/);
  if (playerRoute) {
    return {
      view: "player",
      matchId: MATCH_ID,
      tab: "live",
      articleId: null,
      playerId: decodeURIComponent(playerRoute[1]),
      adminSection: "overview",
    };
  }
  if (cleaned === "/rankings" || cleaned === "/standings") {
    return { view: "rankings", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
  }
  if (cleaned === "/admin") {
    return { view: "admin", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
  }
  const adminRoute = cleaned.match(/^\/admin\/([^/]+)$/);
  if (adminRoute) {
    const raw = adminRoute[1] as AdminSection;
    return {
      view: "admin",
      matchId: MATCH_ID,
      tab: "live",
      articleId: null,
      playerId: null,
      adminSection: VALID_ADMIN_SECTIONS.has(raw) ? raw : "overview",
    };
  }
  if (cleaned === "/archives") {
    return { view: "archives", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
  }
  if (cleaned === "/news") {
    return { view: "news", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
  }
  const newsRoute = cleaned.match(/^\/news\/([^/]+)$/);
  if (newsRoute) {
    return {
      view: "news",
      matchId: MATCH_ID,
      tab: "live",
      articleId: decodeURIComponent(newsRoute[1]),
      playerId: null,
      adminSection: "overview",
    };
  }
  const matchRoute = cleaned.match(/^\/matches\/([^/]+)(?:\/([^/]+))?$/);
  if (matchRoute) {
    const matchId = decodeURIComponent(matchRoute[1]);
    const rawTab = matchRoute[2] as TabId | undefined;
    const defaultTab: TabId = matchId === MATCH_ID ? "live" : "report";
    const tab = rawTab && VALID_TAB_IDS.has(rawTab) ? rawTab : defaultTab;
    return { view: "match", matchId, tab, articleId: null, playerId: null, adminSection: "overview" };
  }
  return { view: "home", matchId: MATCH_ID, tab: "live", articleId: null, playerId: null, adminSection: "overview" };
}

function buildRouteUrl(
  view: "home" | "match" | "news" | "archives" | "admin" | "rankings" | "player",
  matchId: string,
  tab: TabId,
  articleId?: string | null,
  adminSection?: AdminSection,
  playerId?: string | null,
): string {
  if (view === "home") return "/";
  if (view === "player") return playerId ? `/players/${encodeURIComponent(playerId)}` : "/";
  if (view === "rankings") return "/rankings";
  if (view === "admin") {
    return adminSection && adminSection !== "overview" ? `/admin/${adminSection}` : "/admin";
  }
  if (view === "archives") return "/archives";
  if (view === "news") return articleId ? `/news/${encodeURIComponent(articleId)}` : "/news";
  return `/matches/${encodeURIComponent(matchId)}/${tab}`;
}

export default function App() {
  const initialRoute = useRef(
    typeof window !== "undefined"
      ? parseRouteFromPathname(window.location.pathname)
      : {
          view: "home" as const,
          matchId: MATCH_ID,
          tab: "live" as TabId,
          articleId: null,
          playerId: null,
          adminSection: "overview" as AdminSection,
        },
  ).current;

  const [view, setView] = useState<"home" | "match" | "news" | "archives" | "admin" | "rankings" | "player">(initialRoute.view);
  const [selectedPlayerId, setSelectedPlayerId] = useState<string | null>(initialRoute.playerId);
  const [adminSection, setAdminSection] = useState<AdminSection>(initialRoute.adminSection);
  const [liveStandings, setLiveStandings] = useState<TeamStandingRow[] | null>(null);
  const [liveSeasonId, setLiveSeasonId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>(initialRoute.tab);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(initialRoute.matchId);
  const [selectedArticleId, setSelectedArticleId] = useState<string | null>(initialRoute.articleId);
  const [liveNewsArticles, setLiveNewsArticles] = useState<NewsArticle[]>([]);
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [allMatches, setAllMatches] = useState<MatchSummary[]>([]);
  const [upcomingFixtures, setUpcomingFixtures] = useState<UpcomingFixture[]>([]);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [stats, setStats] = useState<MatchStatsSnapshot | null>(null);
  const [summaries, setSummaries] = useState<InningsSummaryRecord[]>([]);
  const [archiveStats, setArchiveStats] = useState<MatchStatsSnapshot | null>(null);
  const [archiveBalls, setArchiveBalls] = useState<BallEvent[]>([]);
  const [archiveSummaries, setArchiveSummaries] = useState<InningsSummaryRecord[]>([]);
  const [archiveReport, setArchiveReport] = useState<PostMatchReport | null>(null);
  const [latestCompleted, setLatestCompleted] = useState<MatchCompletedPayload | null>(null);
  const [dismissedCompletedLoop, setDismissedCompletedLoop] = useState<number | null>(null);
  const [newsFeed, setNewsFeed] = useState<NewsFeedItem[]>(() => {
    try {
      const raw = localStorage.getItem(NEWS_FEED_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as NewsFeedItem[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore corrupt storage
    }
    return [];
  });
  const appendNews = useCallback((incoming: NewsFeedItem[]) => {
    if (incoming.length === 0) return;
    setNewsFeed((prev) => {
      const next = mergeNewsItems(prev, incoming);
      if (next.length === prev.length && next.every((n, i) => n.id === prev[i]?.id)) {
        return prev;
      }
      try {
        localStorage.setItem(NEWS_FEED_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);
  const [archiveLoading, setArchiveLoading] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const archiveReqRef = useRef(0);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [dynamicPredTick, setDynamicPredTick] = useState(0);
  const [lastScored, setLastScored] = useState<{
    over: number;
    innings: number;
    actualRuns: number;
    actualBucket: string;
  } | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [darkMode, setDarkMode] = useState<boolean>(() =>
    document.documentElement.classList.contains("dark"),
  );

  useEffect(() => {
    document.documentElement.classList.toggle("dark", darkMode);
    document.documentElement.setAttribute("data-theme", darkMode ? "dark" : "light");
    localStorage.setItem("krikbuzz:theme", darkMode ? "dark" : "light");
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", darkMode ? "#0D1117" : "#F8FAFC");
  }, [darkMode]);

  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<User | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [matchesDrawerOpen, setMatchesDrawerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const [offlineSavedAt, setOfflineSavedAt] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(OFFLINE_CACHE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { savedAt?: number };
      return typeof parsed.savedAt === "number" ? parsed.savedAt : null;
    } catch {
      return null;
    }
  });
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
  } | null>(null);
  const [wicketToast, setWicketToast] = useState<{
    seq: number;
    title: string;
    body: string;
  } | null>(null);
  const wicketToastTimer = useRef<number | null>(null);
  const [wicketAlerts, setWicketAlerts] = useState<boolean>(() => {
    try {
      return (
        typeof Notification !== "undefined" &&
        Notification.permission === "granted" &&
        localStorage.getItem(WICKET_ALERTS_KEY) === "true"
      );
    } catch {
      return false;
    }
  });
  const wicketAlertsRef = useRef(wicketAlerts);
  wicketAlertsRef.current = wicketAlerts;

  const pushSystemNotification = useCallback(
    async (title: string, body: string, tag: string, url = "/matches/demo/live") => {
      if (typeof Notification === "undefined" || Notification.permission !== "granted") {
        return;
      }
      try {
        if ("serviceWorker" in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg?.showNotification) {
            await reg.showNotification(title, {
              body,
              icon: "/favicon.png",
              badge: "/favicon.png",
              tag,
              data: { url },
            });
            return;
          }
        }
        const n = new Notification(title, { body, icon: "/favicon.png", tag });
        n.onclick = () => window.focus();
      } catch {
        // Ignore environments blocking Notification constructor
      }
    },
    [],
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(
        e as unknown as {
          prompt: () => Promise<void>;
          userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
        },
      );
    };
    const onAppInstalled = () => setInstallPrompt(null);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("beforeinstallprompt", onBeforeInstall);
    window.addEventListener("appinstalled", onAppInstalled);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("beforeinstallprompt", onBeforeInstall);
      window.removeEventListener("appinstalled", onAppInstalled);
    };
  }, []);

  const handleInstallApp = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice.catch(() => ({ outcome: "dismissed" as const }));
    if (choice.outcome === "accepted") setInstallPrompt(null);
  };

  const toggleWicketAlerts = async () => {
    if (typeof Notification === "undefined") return;
    if (wicketAlerts) {
      setWicketAlerts(false);
      localStorage.setItem(WICKET_ALERTS_KEY, "false");
      return;
    }
    const perm =
      Notification.permission === "granted"
        ? "granted"
        : await Notification.requestPermission();
    const enabled = perm === "granted";
    setWicketAlerts(enabled);
    localStorage.setItem(WICKET_ALERTS_KEY, enabled ? "true" : "false");
    if (enabled) {
      void pushSystemNotification(
        "Wicket Alerts Enabled",
        "You'll receive live notifications whenever a wicket falls.",
        "krikbuzz-alerts-on",
      );
    }
  };

  const statsRefreshTimer = useRef<number | null>(null);
  const appliedStatsSeqRef = useRef<number>(0);
  const ballsRefMaxSeq = useRef<number>(0);
  const recordedViewsRef = useRef<Set<string>>(new Set());
  const matchesDrawerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!matchesDrawerOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (matchesDrawerRef.current && !matchesDrawerRef.current.contains(e.target as Node)) {
        setMatchesDrawerOpen(false);
      }
    };
    const handleEsc = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") setMatchesDrawerOpen(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, [matchesDrawerOpen]);

  const refreshStats = useCallback(() => {
    if (statsRefreshTimer.current) window.clearTimeout(statsRefreshTimer.current);
    statsRefreshTimer.current = window.setTimeout(() => {
      api
        .getStats(MATCH_ID, { force: true })
        .then((fresh) => {
          setStats((prev) => {
            if (!prev || prev.loopCount !== fresh.loopCount) return fresh;
            const prevInn = prev.innings.find((i) => i.innings === prev.currentInnings);
            const freshInn = fresh.innings.find((i) => i.innings === fresh.currentInnings);
            if (
              prev.currentInnings === fresh.currentInnings &&
              prevInn &&
              freshInn &&
              freshInn.legalBalls < prevInn.legalBalls
            ) {
              return prev;
            }
            return fresh;
          });
        })
        .catch(() => {});
      api
        .getMatches({ force: true })
        .then((mRes) => {
          setAllMatches(mRes.matches);
          const found = mRes.matches.find((m) => m.id === MATCH_ID) ?? mRes.matches[0] ?? null;
          setMatch((prev) => {
            if (!prev || !found) return found;
            if ((found.lastSeq ?? 0) < (prev.lastSeq ?? 0) && found.loopCount === prev.loopCount) {
              return prev;
            }
            return found;
          });
        })
        .catch(() => {});
    }, 100);
  }, []);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setPredictions([]);
      return;
    }
    api
      .me(token)
      .then((res) => setUser(res.user))
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      });
  }, [token]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(null);

    // Phase 1 (critical path): load only what's needed to paint the live scoreboard fast.
    Promise.all([
      api.getMatches(),
      api.getStats(MATCH_ID),
      api.getCurrentMatchBalls(MATCH_ID),
      api.getTeams().catch(() => ({ teams: [] })),
    ])
      .then(([mRes, stRes, bRes, teamsRes]) => {
        if (!active) return;
        if (teamsRes.teams.length > 0) registerTeamsCatalog(teamsRes.teams);
        setAllMatches(mRes.matches);
        const found = mRes.matches.find((m) => m.id === MATCH_ID) ?? mRes.matches[0] ?? null;
        setMatch(found);
        setStats(stRes);
        try {
          const savedAt = Date.now();
          localStorage.setItem(
            OFFLINE_CACHE_KEY,
            JSON.stringify({ match: found, stats: stRes, savedAt }),
          );
          setOfflineSavedAt(savedAt);
        } catch {
          // Ignore storage quota errors
        }
        if (bRes.balls.length > 0) {
          const sorted = [...bRes.balls].sort((a, b) => b.seq - a.seq);
          ballsRefMaxSeq.current = Math.max(ballsRefMaxSeq.current, sorted[0].seq);
          setBalls((prev) => {
            const seen = new Set(prev.map((p) => p.seq));
            const merged = [...prev];
            for (const b of sorted) {
              if (!seen.has(b.seq)) merged.push(b);
            }
            merged.sort((a, b) => b.seq - a.seq);
            return merged.slice(0, 320);
          });
          localStorage.setItem(`krikbuzz:lastSeq:${MATCH_ID}`, String(sorted[0].seq));
          appliedStatsSeqRef.current = Math.max(appliedStatsSeqRef.current, sorted[0].seq);
        }
      })
      .catch((err) => {
        if (!active) return;
        try {
          const cached = localStorage.getItem(OFFLINE_CACHE_KEY);
          if (cached) {
            const parsed = JSON.parse(cached) as {
              match?: MatchSummary | null;
              stats?: MatchStatsSnapshot | null;
            };
            if (parsed.match) setMatch(parsed.match);
            if (parsed.stats) setStats(parsed.stats);
            return;
          }
        } catch {
          // Fall through to error message
        }
        setLoadError(err instanceof Error ? err.message : "Could not load match data");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    // Phase 2 (non-blocking background hydration): secondary feeds don't delay first paint.
    const hydrateTimer = window.setTimeout(() => {
      if (!active) return;
      api
        .getUpcomingFixtures(MATCH_ID)
        .then((upRes) => {
          if (!active) return;
          setUpcomingFixtures(upRes.fixtures);
          if (upRes.fixtures.length === 0) {
            window.setTimeout(() => {
              api
                .getUpcomingFixtures(MATCH_ID)
                .then((r) => active && setUpcomingFixtures(r.fixtures))
                .catch(() => {});
            }, 1500);
          }
        })
        .catch(() => {});
      api
        .getNews({ page: 1, limit: 30 })
        .then((newsRes) => {
          if (!active || newsRes.articles.length === 0) return;
          setLiveNewsArticles((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...newsRes.articles.filter((a) => !seen.has(a.id))].slice(0, 100);
          });
          appendNews(newsRes.articles.map(articleToFeedItem));
        })
        .catch(() => {});
      api
        .getLeaderboard(MATCH_ID)
        .then((r) => active && setLeaderboard(r.leaderboard))
        .catch(() => {});
      api
        .getChatHistory(MATCH_ID)
        .then((r) => active && setMessages(r.messages))
        .catch(() => {});
      api
        .getSummaries(MATCH_ID)
        .then((r) => active && setSummaries(r.summaries))
        .catch(() => {});
    }, 120);

    return () => {
      active = false;
      window.clearTimeout(hydrateTimer);
    };
  }, [appendNews]);

  useEffect(() => {
    if (!token || !user) return;
    api
      .getMyPredictions(MATCH_ID, token)
      .then((res) => setPredictions(res.predictions))
      .catch(() => {});
  }, [token, user]);

  // Keep ALL completed matches permanently in the persistent news feed (newest first)
  useEffect(() => {
    const items: NewsFeedItem[] = allMatches
      .filter((m) => m.status === "completed")
      .map((m) => {
        const s1 = m.inningsScores?.find((s) => s.innings === 1);
        const s2 = m.inningsScores?.find((s) => s.innings === 2);
        const num = m.id.replace("demo-match-", "Match #");
        const scores =
          s1 && s2 ? ` (${s1.runs}/${s1.wickets} vs ${s2.runs}/${s2.wickets})` : "";
        return {
          id: `final-${m.id}`,
          headline: `${m.result ?? `${m.teamA} vs ${m.teamB} complete`} in ${num}${scores}`,
          category: "Final",
          matchId: m.id,
          isArchive: true,
          createdAt: m.completedAt ?? new Date(0).toISOString(),
        };
      });
    appendNews(items);
  }, [allMatches, appendNews]);

  // Record one persisted view per match visit (scoped by matchId + loopCount so refreshes/new matches count accurately).
  useEffect(() => {
    if (view !== "match" || !selectedMatchId) return;
    const activeLoop =
      selectedMatchId === MATCH_ID
        ? (stats?.loopCount ?? match?.loopCount ?? null)
        : (allMatches.find((m) => m.id === selectedMatchId)?.loopCount ?? 1);
    if (selectedMatchId === MATCH_ID && activeLoop === null) return;
    const key = `${selectedMatchId}:${activeLoop}`;
    if (recordedViewsRef.current.has(key)) return;
    recordedViewsRef.current.add(key);

    api
      .recordMatchView(selectedMatchId)
      .then(({ viewCount }) => {
        setAllMatches((prev) =>
          prev.map((m) => (m.id === selectedMatchId ? { ...m, viewCount } : m)),
        );
        if (selectedMatchId === MATCH_ID) {
          setMatch((prev) => (prev ? { ...prev, viewCount } : prev));
        }
      })
      .catch(() => {
        recordedViewsRef.current.delete(key);
      });
  }, [view, selectedMatchId, stats?.loopCount, match?.loopCount, allMatches]);

  // Capture live batting milestones (50 / 100) into persistent news feed
  useEffect(() => {
    if (!stats) return;
    const milestones: NewsFeedItem[] = [];
    for (const inn of stats.innings) {
      for (const b of inn.batters) {
        if (b.runs >= 100) {
          milestones.push({
            id: `century-${stats.loopCount}-${inn.innings}-${b.name}`,
            headline: `CENTURY! ${b.name} powers to ${b.runs}${b.out ? "" : "*"} (${b.ballsFaced}) for ${inn.battingTeam}`,
            category: "Milestone",
            matchId: MATCH_ID,
            isArchive: false,
            createdAt: new Date().toISOString(),
          });
        } else if (b.runs >= 50) {
          milestones.push({
            id: `fifty-${stats.loopCount}-${inn.innings}-${b.name}`,
            headline: `FIFTY! ${b.name} reaches ${b.runs}${b.out ? "" : "*"} (${b.ballsFaced}) for ${inn.battingTeam}`,
            category: "Milestone",
            matchId: MATCH_ID,
            isArchive: false,
            createdAt: new Date().toISOString(),
          });
        }
      }
    }
    if (milestones.length > 0) appendNews(milestones);
  }, [stats, appendNews]);

  const { status: wsStatus, caughtUpCount } = useMatchSocket({
    matchId: MATCH_ID,
    onBall: (ball, isCatchUp) => {
      if (ball.isWicket) {
        appendNews([
          {
            id: `wkt-${ball.seq}`,
            headline: `WICKET! ${ball.bowler} gets ${ball.batter} (${ball.wicketType ?? "out"}) — ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`,
            category: "Wicket",
            matchId: MATCH_ID,
            isArchive: false,
            createdAt: ball.timestamp ?? new Date().toISOString(),
          },
        ]);
      }
      if (!isCatchUp && ball.isWicket) {
        const title = `WICKET! ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`;
        const body = `${ball.bowler} gets ${ball.batter} (${ball.wicketType ?? "out"})`;
        if (wicketAlertsRef.current) {
          setWicketToast({ seq: ball.seq, title, body });
          if (wicketToastTimer.current) window.clearTimeout(wicketToastTimer.current);
          wicketToastTimer.current = window.setTimeout(() => setWicketToast(null), 5000);
          void pushSystemNotification(title, body, `wicket-${ball.seq}`, `/matches/${MATCH_ID}/live`);
        }
      }
      const prevTopSeq = ballsRefMaxSeq.current;
      if (ball.seq > prevTopSeq) ballsRefMaxSeq.current = ball.seq;
      if (!isCatchUp && prevTopSeq > 0 && ball.seq > prevTopSeq + 1) {
        // Fill any sequence gap silently (e.g. if another instance wrote a delivery between frames).
        api
          .getBallsSince(MATCH_ID, prevTopSeq)
          .then((res) => {
            if (res.balls.length === 0) return;
            setBalls((prev) => {
              const seen = new Set(prev.map((p) => p.seq));
              const additions = res.balls.filter(
                (b) => !seen.has(b.seq) && b.loopCount === ball.loopCount,
              );
              if (additions.length === 0) return prev;
              const merged = [...prev, ...additions];
              merged.sort((a, b) => b.seq - a.seq);
              return merged.slice(0, 320);
            });
          })
          .catch(() => {});
      }

      setBalls((prev) => {
        const existingIdx = prev.findIndex((b) => b.seq === ball.seq);
        if (existingIdx !== -1) {
          // Never wipe already-loaded commentary with null if a duplicate ball arrives.
          const existing = prev[existingIdx];
          if (!existing.commentary && ball.commentary) {
            const copy = [...prev];
            copy[existingIdx] = ball;
            return copy;
          }
          return prev;
        }
        const next = [ball, ...prev];
        next.sort((a, b) => b.seq - a.seq);
        return next.slice(0, 320);
      });

      // Sync top scoreboard & batter/bowler rows on the EXACT same frame as commentary/This Over.
      if (!isCatchUp && ball.seq > appliedStatsSeqRef.current) {
        appliedStatsSeqRef.current = ball.seq;
        const [ovStr, bStr] = (ball.score.overs ?? "0.0").split(".");
        const ballLegalTotal = Math.max(0, (Number(ovStr) || 0) * 6 + (Number(bStr) || 0));

        setMatch((prev) => {
          if (!prev) return prev;
          if (prev.loopCount && ball.loopCount && ball.loopCount < prev.loopCount) return prev;
          if ((prev.lastSeq ?? 0) >= ball.seq && prev.loopCount === ball.loopCount) return prev;
          return {
            ...prev,
            innings: ball.innings,
            runs: ball.score.runs,
            wickets: ball.score.wickets,
            overs: ball.score.overs,
            runRate: ball.score.runRate,
            lastSeq: ball.seq,
            loopCount: ball.loopCount ?? prev.loopCount,
          };
        });

        setStats((prev) => {
          if (!prev || (ball.loopCount && prev.loopCount !== ball.loopCount)) return prev;
          const idx = prev.innings.findIndex((i) => i.innings === ball.innings);
          if (idx === -1) return prev;
          const inn = prev.innings[idx];
          if (ballLegalTotal < inn.legalBalls) return prev;

          const batBallInc = ball.extraType === "wide" ? 0 : 1;
          const isBowlerWicket =
            ball.isWicket &&
            !["run out", "obstructing the field", "hit the ball twice", "timed out", "retired out"].includes(
              (ball.wicketType ?? "").toLowerCase(),
            );
          const bowlerRunsInc =
            ball.extraType === "bye" || ball.extraType === "legbye" ? 0 : ball.totalRuns;

          const batters = inn.batters.map((b) => {
            if (b.name !== ball.batter) return b;
            const runs = b.runs + ball.runsOffBat;
            const ballsFaced = b.ballsFaced + batBallInc;
            return {
              ...b,
              runs,
              ballsFaced,
              fours: b.fours + (ball.runsOffBat === 4 ? 1 : 0),
              sixes: b.sixes + (ball.runsOffBat === 6 ? 1 : 0),
              strikeRate: ballsFaced > 0 ? Number(((runs / ballsFaced) * 100).toFixed(1)) : 0,
              out: b.out || ball.isWicket,
              dismissal: ball.isWicket ? (ball.wicketType ?? "out") : b.dismissal,
            };
          });
          if (!batters.some((b) => b.name === ball.batter)) {
            batters.push({
              name: ball.batter,
              runs: ball.runsOffBat,
              ballsFaced: batBallInc,
              fours: ball.runsOffBat === 4 ? 1 : 0,
              sixes: ball.runsOffBat === 6 ? 1 : 0,
              strikeRate: batBallInc > 0 ? Number(((ball.runsOffBat / batBallInc) * 100).toFixed(1)) : 0,
              out: ball.isWicket,
              dismissal: ball.isWicket ? (ball.wicketType ?? "out") : null,
            });
          }

          const bowlers = inn.bowlers.map((bw) => {
            if (bw.name !== ball.bowler) return bw;
            const legalBalls = bw.legalBalls + (ball.legal ? 1 : 0);
            const runsConceded = bw.runsConceded + bowlerRunsInc;
            const wickets = bw.wickets + (isBowlerWicket ? 1 : 0);
            const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
            return {
              ...bw,
              legalBalls,
              overs,
              runsConceded,
              wickets,
              economy: legalBalls > 0 ? Number((runsConceded / (legalBalls / 6)).toFixed(2)) : 0,
              wides: bw.wides + (ball.extraType === "wide" ? 1 : 0),
              noballs: bw.noballs + (ball.extraType === "noball" ? 1 : 0),
            };
          });
          if (!bowlers.some((bw) => bw.name === ball.bowler)) {
            const legalBalls = ball.legal ? 1 : 0;
            bowlers.push({
              name: ball.bowler,
              legalBalls,
              overs: `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`,
              runsConceded: bowlerRunsInc,
              wickets: isBowlerWicket ? 1 : 0,
              economy: legalBalls > 0 ? Number((bowlerRunsInc / (legalBalls / 6)).toFixed(2)) : 0,
              wides: ball.extraType === "wide" ? 1 : 0,
              noballs: ball.extraType === "noball" ? 1 : 0,
            });
          }

          const updatedInn = {
            ...inn,
            runs: ball.score.runs,
            wickets: ball.score.wickets,
            legalBalls: ballLegalTotal,
            overs: ball.score.overs,
            runRate: ball.score.runRate,
            batters,
            bowlers,
          };
          const inningsCopy = [...prev.innings];
          inningsCopy[idx] = updatedInn;
          return {
            ...prev,
            currentInnings: Math.max(prev.currentInnings, ball.innings),
            totalBallsRecorded: prev.totalBallsRecorded + 1,
            innings: inningsCopy,
          };
        });
      }

      refreshStats();
    },
    onCommentary: (seq, commentary) => {
      setBalls((prev) => prev.map((b) => (b.seq === seq ? { ...b, commentary } : b)));
    },
    onChat: (message) => {
      setMessages((prev) => (prev.some((m) => m.id === message.id) ? prev : [...prev, message]));
    },
    onLeaderboard: (payload) => {
      setLeaderboard(payload.leaderboard);
      setLastScored({
        innings: payload.innings,
        over: payload.over,
        actualRuns: payload.actualRuns,
        actualBucket: payload.actualBucket,
      });
      if (token) {
        api
          .getMyPredictions(MATCH_ID, token)
          .then((res) => setPredictions(res.predictions))
          .catch(() => {});
      }
    },
    onInningsSummary: (summary) => {
      setSummaries((prev) => [
        summary,
        ...prev.filter((s) => !(s.loopCount === summary.loopCount && s.innings === summary.innings)),
      ]);
      appendNews([
        {
          id: `inn-sum-${summary.loopCount}-${summary.innings}`,
          headline: summary.summary,
          category: "Innings",
          matchId: MATCH_ID,
          isArchive: false,
          createdAt: summary.createdAt ?? new Date().toISOString(),
        },
      ]);
    },
    onMatchCompleted: (payload) => {
      setLatestCompleted(payload);
      const potmText = payload.report?.playerOfTheMatch
        ? ` — POTM: ${payload.report.playerOfTheMatch.name}`
        : "";
      appendNews([
        {
          id: `final-potm-${payload.loopCount}`,
          headline: `${payload.result} in Match #${payload.loopCount}${potmText}`,
          category: "Final",
          matchId: payload.archiveMatchId ?? MATCH_ID,
          isArchive: Boolean(payload.archiveMatchId),
          createdAt: payload.timestamp ?? new Date().toISOString(),
        },
      ]);
      refreshStats();
    },
    onMatchStarted: (payload) => {
      // Seamlessly transition live UI to the newly rotated international fixture (zero refresh!)
      appliedStatsSeqRef.current = payload.seq;
      ballsRefMaxSeq.current = payload.seq;
      setStats(null);
      setBalls([]);
      setSummaries([]);
      setMessages([]);
      setLeaderboard([]);
      setPredictions([]);
      setLastScored(null);
      setDynamicPredTick((n) => n + 1);
      setMatch((prev) => ({
        id: MATCH_ID,
        title: payload.title,
        teamA: payload.teamA,
        teamB: payload.teamB,
        status: "live",
        innings: 1,
        runs: 0,
        wickets: 0,
        overs: "0.0",
        runRate: 0,
        lastSeq: payload.seq,
        oversLimit: prev?.oversLimit ?? 20,
        loopCount: payload.loopCount,
        matchCycleId: payload.matchCycleId,
        venue: payload.venue,
        viewCount: 0,
        toss: payload.toss,
        inningsScores: [],
      }));
      appendNews([
        {
          id: `started-${payload.matchCycleId}`,
          headline: `NEW MATCH: ${payload.title} at ${payload.venue} — ${payload.toss.summary}`,
          category: "Live",
          matchId: MATCH_ID,
          isArchive: false,
          createdAt: payload.timestamp,
        },
      ]);
      invalidateApiCache(`/api/matches/${MATCH_ID}`);
      invalidateApiCache("/api/matches");
      api
        .getUpcomingFixtures(MATCH_ID)
        .then((r) => setUpcomingFixtures(r.fixtures))
        .catch(() => {});
      refreshStats();
    },
    onMatchStatus: (payload) => {
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              status: payload.status,
              statusReason: payload.reason ?? null,
              simulationMode: payload.simulationMode,
              simulationIntervalMs: payload.simulationIntervalMs,
            }
          : prev,
      );
      refreshStats();
    },
    onChatModerated: ({ messageId, hidden, deleted }) => {
      if (hidden || deleted) {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } else {
        api.getChatHistory(MATCH_ID).then((r) => setMessages(r.messages)).catch(() => {});
      }
    },
    onStandingsUpdated: ({ seasonId, standings }) => {
      invalidateApiCache("/api/standings");
      setLiveSeasonId(seasonId);
      setLiveStandings(standings);
    },
    onNewsCreated: (article) => {
      invalidateApiCache("/api/news");
      setLiveNewsArticles((prev) =>
        prev.some((a) => a.id === article.id) ? prev : [article, ...prev].slice(0, 100),
      );
      appendNews([articleToFeedItem(article)]);
    },
    onDynamicPredictionsUpdated: () => {
      setDynamicPredTick((n) => n + 1);
    },
    onMatchViews: (viewCount) => {
      setMatch((prev) => (prev ? { ...prev, viewCount } : prev));
      setAllMatches((prev) =>
        prev.map((m) => (m.id === MATCH_ID ? { ...m, viewCount } : m)),
      );
    },
    onMatchReset: () => {
      appliedStatsSeqRef.current = 0;
      invalidateApiCache(`/api/matches/${MATCH_ID}`);
      setStats(null);
      setMatch((prev) =>
        prev
          ? {
              ...prev,
              innings: 1,
              runs: 0,
              wickets: 0,
              overs: "0.0",
              runRate: 0,
              inningsScores: [],
            }
          : prev,
      );
      refreshStats();
    },
  });

  const loadArchiveData = useCallback((id: string) => {
    const reqId = ++archiveReqRef.current;
    setArchiveLoading(true);
    setArchiveError(null);
    setArchiveStats(null);
    setArchiveBalls([]);
    setArchiveSummaries([]);
    setArchiveReport(null);
    Promise.all([
      api.getStats(id),
      api.getCurrentMatchBalls(id),
      api.getSummaries(id),
      api.getMatchReport(id),
    ])
      .then(([stRes, bRes, sumRes, repRes]) => {
        if (archiveReqRef.current !== reqId) return;
        setArchiveStats(stRes);
        setArchiveBalls([...bRes.balls].sort((a, b) => b.seq - a.seq));
        setArchiveSummaries(sumRes.summaries);
        setArchiveReport(repRes.report);
      })
      .catch((err) => {
        if (archiveReqRef.current !== reqId) return;
        setArchiveError(err instanceof Error ? err.message : "Could not load match report");
      })
      .finally(() => {
        if (archiveReqRef.current !== reqId) return;
        setArchiveLoading(false);
      });
  }, []);

  const pushUrl = useCallback((url: string) => {
    if (typeof window !== "undefined" && window.location.pathname !== url) {
      window.history.pushState({}, "", url);
    }
  }, []);

  const goHome = useCallback(() => {
    setMatchesDrawerOpen(false);
    setSelectedArticleId(null);
    setView("home");
    pushUrl(buildRouteUrl("home", MATCH_ID, "live"));
  }, [pushUrl]);

  const openNews = useCallback(
    (articleId?: string | null) => {
      setMatchesDrawerOpen(false);
      setView("news");
      setSelectedArticleId(articleId ?? null);
      pushUrl(buildRouteUrl("news", MATCH_ID, "live", articleId ?? null));
    },
    [pushUrl],
  );

  const openRankings = useCallback(() => {
    setMatchesDrawerOpen(false);
    setView("rankings");
    pushUrl(buildRouteUrl("rankings", MATCH_ID, "live"));
  }, [pushUrl]);

  const openArchives = useCallback(() => {
    setMatchesDrawerOpen(false);
    setView("archives");
    pushUrl(buildRouteUrl("archives", MATCH_ID, "live"));
  }, [pushUrl]);

  const openPlayer = useCallback(
    (playerId: string) => {
      setMatchesDrawerOpen(false);
      setMobileMenuOpen(false);
      setSelectedPlayerId(playerId);
      setView("player");
      pushUrl(buildRouteUrl("player", MATCH_ID, "live", null, undefined, playerId));
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [pushUrl],
  );

  const openAdmin = useCallback(
    (section: AdminSection = "overview") => {
      setMatchesDrawerOpen(false);
      setView("admin");
      setAdminSection(section);
      pushUrl(buildRouteUrl("admin", MATCH_ID, "live", null, section));
    },
    [pushUrl],
  );

  const navigateTab = useCallback(
    (tab: TabId, matchIdOverride?: string) => {
      const targetMatch = matchIdOverride ?? selectedMatchId;
      setMatchesDrawerOpen(false);
      setView("match");
      setActiveTab(tab);
      pushUrl(buildRouteUrl("match", targetMatch, tab));
    },
    [pushUrl, selectedMatchId],
  );

  const selectMatch = useCallback(
    (id: string, targetTab?: TabId, options?: { push?: boolean }) => {
      const nextTab = targetTab ?? (id === MATCH_ID ? "live" : "report");
      setMatchesDrawerOpen(false);
      setView("match");
      setSelectedMatchId(id);
      setActiveTab(nextTab);
      if (options?.push !== false) {
        pushUrl(buildRouteUrl("match", id, nextTab));
      }
      if (id === MATCH_ID) {
        archiveReqRef.current += 1;
        setArchiveError(null);
        setArchiveLoading(false);
        return;
      }
      loadArchiveData(id);
    },
    [loadArchiveData, pushUrl],
  );

  // Hydrate archived match report when loading a deep link directly (e.g. /matches/demo-match-014/report)
  useEffect(() => {
    if (initialRoute.view === "match" && initialRoute.matchId !== MATCH_ID) {
      loadArchiveData(initialRoute.matchId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Support browser Back / Forward buttons cleanly
  useEffect(() => {
    const onPopState = () => {
      const route = parseRouteFromPathname(window.location.pathname);
      setMatchesDrawerOpen(false);
      setView(route.view);
      setSelectedMatchId(route.matchId);
      setActiveTab(route.tab);
      setSelectedArticleId(route.articleId);
      setSelectedPlayerId(route.playerId);
      setAdminSection(route.adminSection);
      if (route.view === "match" && route.matchId !== MATCH_ID) {
        loadArchiveData(route.matchId);
      } else {
        archiveReqRef.current += 1;
        setArchiveError(null);
        setArchiveLoading(false);
      }
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [loadArchiveData]);

  const isArchiveView = selectedMatchId !== MATCH_ID;
  const activeMatch = isArchiveView
    ? (allMatches.find((m) => m.id === selectedMatchId) ?? null)
    : match;
  const activeStats = isArchiveView ? archiveStats : stats;
  const activeBalls = isArchiveView ? archiveBalls : balls;
  const activeSummaries = isArchiveView ? archiveSummaries : summaries;
  const activeLoading = isArchiveView ? archiveLoading : loading;
  const activeError = isArchiveView ? archiveError : loadError;
  const isPrunedArchive =
    isArchiveView &&
    !activeLoading &&
    activeStats !== null &&
    activeStats.innings.length === 0 &&
    activeBalls.length === 0;
  const visibleTabs = isPrunedArchive
    ? TABS.filter((t) => t.id === "info" || t.id === "report")
    : TABS;
  const effectiveTab: TabId =
    isPrunedArchive && activeTab !== "info" && activeTab !== "report" ? "report" : activeTab;

  useEffect(() => {
    if (view === "match" && isPrunedArchive && activeTab !== "info" && activeTab !== "report") {
      setActiveTab("report");
      window.history.replaceState(null, "", buildRouteUrl("match", selectedMatchId, "report"));
    }
  }, [view, isPrunedArchive, activeTab, selectedMatchId]);

  const teamA = activeMatch?.teamA ?? activeStats?.teamA ?? "IND";
  const teamB = activeMatch?.teamB ?? activeStats?.teamB ?? "AUS";
  const oversLimit = activeStats?.oversLimit ?? 20;
  const maxBalls = oversLimit * 6;
  const completedMatches = allMatches.filter((m) => m.status === "completed");

  const inn1 = activeStats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = activeStats?.innings.find((i) => i.innings === 2) ?? null;
  // Archived matches beyond the retention window have their raw balls pruned,
  // so `activeStats.innings` is empty. Fall back to the persisted report / match scores
  // for archive views, while never falling back to stale `match.inningsScores` on live loops.
  const archiveRes = isArchiveView ? archiveReport?.result ?? null : null;
  const reportInn1 = archiveRes
    ? (archiveRes.teamA.innings === 1
        ? archiveRes.teamA
        : archiveRes.teamB.innings === 1
          ? archiveRes.teamB
          : archiveRes.teamA)
    : null;
  const reportInn2 = archiveRes
    ? (archiveRes.teamB.innings === 2
        ? archiveRes.teamB
        : archiveRes.teamA.innings === 2
          ? archiveRes.teamA
          : archiveRes.teamB)
    : null;
  const useStoredFallback =
    activeStats === null || (isArchiveView && activeStats.innings.length === 0);
  const storedInn1 = useStoredFallback
    ? (activeMatch?.inningsScores?.find((s) => s.innings === 1) ?? null)
    : null;
  const storedInn2 = useStoredFallback
    ? (activeMatch?.inningsScores?.find((s) => s.innings === 2) ?? null)
    : null;
  const latestBall = activeBalls[0] ?? null;
  const currentInnings =
    inn2 || reportInn2
      ? 2
      : activeStats && activeStats.innings.length > 0
        ? activeStats.currentInnings
        : (latestBall?.innings ?? activeMatch?.innings ?? 1);

  // Derived scores & chase metrics strictly from one consistent loop snapshot
  const teamAScore =
    inn1
      ? `${inn1.runs}/${inn1.wickets}`
      : reportInn1
        ? `${reportInn1.runs}/${reportInn1.wickets}`
        : storedInn1?.hasStarted
          ? `${storedInn1.runs}/${storedInn1.wickets}`
          : currentInnings === 1 && !activeStats
            ? `${latestBall?.score.runs ?? activeMatch?.runs ?? 0}/${latestBall?.score.wickets ?? activeMatch?.wickets ?? 0}`
            : "0/0";
  const teamAOvers =
    inn1
      ? `(${inn1.overs})`
      : reportInn1
        ? `(${reportInn1.overs})`
        : storedInn1?.hasStarted
          ? `(${storedInn1.overs})`
          : currentInnings === 1 && !activeStats
            ? `(${latestBall?.score.overs ?? activeMatch?.overs ?? "0.0"})`
            : "(0.0)";

  const teamBScore = inn2
    ? `${inn2.runs}/${inn2.wickets}`
    : reportInn2
      ? `${reportInn2.runs}/${reportInn2.wickets}`
      : storedInn2?.hasStarted
        ? `${storedInn2.runs}/${storedInn2.wickets}`
        : null;
  const teamBOvers = inn2
    ? `(${inn2.overs}/${oversLimit})`
    : reportInn2
      ? `(${reportInn2.overs}/${oversLimit})`
      : storedInn2?.hasStarted
        ? `(${storedInn2.overs}/${oversLimit})`
        : "";

  const activeCrr =
    currentInnings === 2 && (inn2 || reportInn2 || storedInn2?.hasStarted)
      ? (inn2?.runRate ?? reportInn2?.runRate ?? storedInn2?.runRate ?? 0)
      : (inn1?.runRate ?? reportInn1?.runRate ?? storedInn1?.runRate ?? activeMatch?.runRate ?? 0);

  const inn1Runs =
    inn1?.runs ?? reportInn1?.runs ?? (storedInn1?.hasStarted ? storedInn1.runs : null);
  const inn2Runs =
    inn2?.runs ?? reportInn2?.runs ?? (storedInn2?.hasStarted ? storedInn2.runs : null);
  const inn2LegalBalls =
    inn2?.legalBalls ??
    reportInn2?.legalBalls ??
    (storedInn2?.hasStarted ? storedInn2.legalBalls : null);
  const chaseTarget = inn1Runs !== null && inn2Runs !== null ? inn1Runs + 1 : null;
  const runsNeeded =
    !isArchiveView && chaseTarget !== null && inn2Runs !== null
      ? Math.max(0, chaseTarget - inn2Runs)
      : null;
  const ballsLeft =
    !isArchiveView && inn2LegalBalls !== null ? Math.max(0, maxBalls - inn2LegalBalls) : null;
  const requiredRate =
    runsNeeded !== null && ballsLeft !== null && ballsLeft > 0
      ? runsNeeded / (ballsLeft / 6)
      : null;

  // Live scores & over pointers for the ticker bar and live Predict tab
  const liveInn1 = stats?.innings.find((i) => i.innings === 1) ?? null;
  const liveInn2 = stats?.innings.find((i) => i.innings === 2) ?? null;
  const liveLatestBall = balls[0] ?? null;
  const liveCurrentInnings =
    liveInn2 ? 2 : stats ? stats.currentInnings : (liveLatestBall?.innings ?? match?.innings ?? 1);
  const liveCurrentOverNumber =
    liveLatestBall && (!stats || liveLatestBall.loopCount === stats.loopCount)
      ? liveLatestBall.over
      : liveInn2
        ? Math.floor(liveInn2.legalBalls / 6) + 1
        : liveInn1
          ? Math.floor(liveInn1.legalBalls / 6) + 1
          : 1;
  const liveTickerScore = liveInn2
    ? `${liveInn2.runs}/${liveInn2.wickets}`
    : liveInn1
      ? `${liveInn1.runs}/${liveInn1.wickets}`
      : `${match?.runs ?? 0}/${match?.wickets ?? 0}`;

  const handleAuthSuccess = (newToken: string, newUser: User) => {
    localStorage.setItem(TOKEN_KEY, newToken);
    setToken(newToken);
    setUser(newUser);
  };

  const handleLogout = () => {
    localStorage.removeItem(TOKEN_KEY);
    setToken(null);
    setUser(null);
    setPredictions([]);
  };

  const handleTabKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const idx = visibleTabs.findIndex((t) => t.id === effectiveTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      navigateTab(visibleTabs[(idx + 1) % visibleTabs.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      navigateTab(visibleTabs[(idx - 1 + visibleTabs.length) % visibleTabs.length].id);
    }
  };

  const triggerAdminSim = async (payload: Record<string, unknown>) => {
    if (!token) return;
    await api.simulateBall(MATCH_ID, payload, token).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-[#E5E8EC] text-[#111827] dark:bg-[#0D1117] dark:text-[#F8FAFC]">
      {/* 2-Tier Krikbuzz Navbar (White & Crimson / Graphite & Crimson) */}
      <header className="sticky top-0 z-30">
        {/* Tier 1: Charcoal / Graphite Brand & Navigation Bar */}
        <div className="border-b border-[#30363D]/60 bg-[#111827] text-white dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="mx-auto flex h-12 max-w-[1600px] items-center justify-between gap-3 px-2 sm:px-3">
            {/* Left: krikbuzz wordmark + essential top-level links */}
            <div className="flex h-full min-w-0 items-center gap-6">
              <button
                type="button"
                onClick={goHome}
                title="Krikbuzz Home"
                className="flex shrink-0 items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <img
                  src="/krikbuzz-logo-dark.png"
                  alt="Krikbuzz"
                  className="h-7 w-auto select-none sm:h-8"
                  draggable={false}
                />
              </button>

              <nav aria-label="Top navigation" className="hidden h-full items-stretch gap-5 lg:flex">
                <button
                  type="button"
                  onClick={() => navigateTab("live")}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "match" && activeTab === "live"
                      ? "border-[#EF4444] text-white"
                      : "border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  Live Scores
                </button>
                <button
                  type="button"
                  onClick={() => openNews(null)}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "news"
                      ? "border-[#EF4444] text-white"
                      : "border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  News
                </button>
                <button
                  type="button"
                  onClick={() => selectMatch(MATCH_ID, "predict")}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "match" && !isArchiveView && activeTab === "predict"
                      ? "border-[#EF4444] text-white"
                      : "border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  Predict
                </button>
                <button
                  type="button"
                  onClick={openRankings}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "rankings"
                      ? "border-[#EF4444] text-white"
                      : "border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  Rankings
                </button>
                <button
                  type="button"
                  onClick={openArchives}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "archives"
                      ? "border-[#EF4444] text-white"
                      : "border-transparent text-slate-300 hover:text-white"
                  }`}
                >
                  Archives
                </button>
                {user?.role === "admin" && (
                  <button
                    type="button"
                    onClick={() => openAdmin("overview")}
                    className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-semibold transition ${
                      view === "admin"
                        ? "border-[#EF4444] text-[#FCA5A5]"
                        : "border-transparent text-[#FCA5A5] hover:text-white"
                    }`}
                  >
                    Admin
                  </button>
                )}
              </nav>
            </div>

            {/* Right: Minimal controls */}
            <div className="flex shrink-0 items-center gap-1.5">
              {wsStatus !== "live" && (
                <span
                  className="hidden items-center gap-1.5 px-2 text-[10px] font-bold uppercase tracking-wide text-slate-200 sm:inline-flex"
                  title={`WebSocket status: ${wsStatus}`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      wsStatus === "offline" ? "bg-[#EF4444]" : "bg-[#F59E0B]"
                    }`}
                  />
                  <span>{wsStatus}</span>
                </span>
              )}

              {/* Compact Utility Icon Group */}
              <div className="flex items-center gap-0.5">
                {installPrompt && (
                  <button
                    type="button"
                    onClick={() => void handleInstallApp()}
                    aria-label="Install Krikbuzz app"
                    title="Install Krikbuzz app (works offline)"
                    className="hidden h-8 w-8 items-center justify-center rounded-none text-slate-300 transition hover:bg-white/10 hover:text-white sm:inline-flex"
                  >
                    <Download className="h-[15px] w-[15px]" aria-hidden="true" />
                  </button>
                )}

                {typeof Notification !== "undefined" && (
                  <button
                    type="button"
                    onClick={() => void toggleWicketAlerts()}
                    aria-label={wicketAlerts ? "Disable wicket alerts" : "Enable wicket alerts"}
                    aria-pressed={wicketAlerts}
                    title={wicketAlerts ? "Wicket alerts ON" : "Enable wicket notifications"}
                    className={`flex h-8 w-8 items-center justify-center rounded-none transition ${
                      wicketAlerts
                        ? "bg-[#DC2626]/20 text-[#FCA5A5] hover:bg-[#DC2626]/30"
                        : "text-slate-300 hover:bg-white/10 hover:text-white"
                    }`}
                  >
                    {wicketAlerts ? (
                      <Bell className="h-[15px] w-[15px]" aria-hidden="true" />
                    ) : (
                      <BellOff className="h-[15px] w-[15px]" aria-hidden="true" />
                    )}
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setDarkMode((d) => !d)}
                  aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                  title={darkMode ? "Light mode" : "Dark mode"}
                  className="flex h-8 w-8 items-center justify-center rounded-none text-slate-300 transition hover:bg-white/10 hover:text-white"
                >
                  {darkMode ? (
                    <Sun className="h-[15px] w-[15px]" aria-hidden="true" />
                  ) : (
                    <Moon className="h-[15px] w-[15px]" aria-hidden="true" />
                  )}
                </button>
              </div>

              <span className="mx-1.5 hidden h-4 w-px bg-white/15 sm:block" aria-hidden="true" />

              {/* Ask AI Trigger */}
              <button
                type="button"
                onClick={() => navigateTab("ask")}
                className="hidden h-8 items-center gap-1.5 rounded-none bg-white/[0.08] px-3 text-[12px] font-semibold tracking-tight text-slate-100 transition hover:bg-white/[0.15] hover:text-white sm:inline-flex"
              >
                <Sparkles className="h-3.5 w-3.5 text-[#F87171]" aria-hidden="true" />
                <span>Ask AI</span>
              </button>

              {/* Account Control */}
              {user ? (
                <div className="ml-1 inline-flex h-8 items-center rounded-none bg-white/[0.08] text-[12px] font-semibold text-white">
                  <span
                    className="inline-flex h-full items-center gap-2 pl-2.5 pr-2"
                    title={`Signed in as ${user.name}`}
                  >
                    <span className="inline-flex h-5 w-5 items-center justify-center bg-[#DC2626] text-[10px] font-bold uppercase text-white">
                      {user.name.trim().charAt(0) || "U"}
                    </span>
                    <span className="max-w-[84px] truncate text-slate-100">{user.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={handleLogout}
                    aria-label="Sign out"
                    title="Sign out"
                    className="inline-flex h-full items-center border-l border-white/10 px-2 text-slate-400 transition hover:bg-white/10 hover:text-[#FCA5A5]"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  aria-label="Sign in"
                  title="Sign in"
                  className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-none bg-[#DC2626] px-3 text-[12px] font-semibold text-white transition hover:bg-[#B91C1C]"
                >
                  <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
                aria-expanded={mobileMenuOpen}
                className="ml-0.5 flex h-8 w-8 items-center justify-center rounded-none text-slate-200 transition hover:bg-white/10 hover:text-white lg:hidden"
              >
                {mobileMenuOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
              </button>
            </div>
          </div>

          {/* Mobile / Tablet Navigation Drawer */}
          {mobileMenuOpen && (
            <nav
              aria-label="Mobile navigation"
              className="border-t border-[#30363D] bg-[#161B22] px-4 py-2 lg:hidden"
            >
              <div className="grid grid-cols-2 gap-1 text-xs font-semibold sm:grid-cols-3">
                {[
                  { label: "Live Scores", active: view === "match" && activeTab === "live", onClick: () => navigateTab("live") },
                  { label: "News", active: view === "news", onClick: () => openNews(null) },
                  { label: "Predict", active: view === "match" && !isArchiveView && activeTab === "predict", onClick: () => selectMatch(MATCH_ID, "predict") },
                  { label: "Rankings", active: view === "rankings", onClick: () => openRankings() },
                  { label: "Archives", active: view === "archives", onClick: () => openArchives() },
                  { label: "Ask AI", active: view === "match" && activeTab === "ask", onClick: () => navigateTab("ask") },
                  ...(user?.role === "admin"
                    ? [{ label: "Admin", active: view === "admin", onClick: () => openAdmin("overview") }]
                    : []),
                ].map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      item.onClick();
                    }}
                    className={`rounded-sm px-3 py-2 text-left transition ${
                      item.active
                        ? "bg-[#DC2626] text-white"
                        : "text-slate-200 hover:bg-white/10"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </nav>
          )}
        </div>

        {/* Tier 2: MATCHES Live Ticker Bar (hidden on mobile) */}
        <div
          ref={matchesDrawerRef}
          className="relative hidden border-b border-[#30363D]/50 bg-[#1B2430] text-white dark:border-[#30363D] dark:bg-[#0D1117] sm:block"
        >
          <div className="mx-auto flex h-9 max-w-[1600px] items-stretch justify-between px-2.5 sm:px-3">
            <button
              type="button"
              onClick={openArchives}
              className="my-1.5 mr-2 shrink-0 bg-[#DC2626] px-2.5 text-[10px] font-extrabold uppercase tracking-wider text-white transition hover:bg-[#B91C1C]"
            >
              Matches
            </button>

            <div className="relative flex min-w-0 flex-1 items-stretch">
              <div className="flex min-w-0 flex-1 items-stretch gap-0.5 overflow-x-auto pr-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                <button
                  type="button"
                  onClick={() => selectMatch(MATCH_ID)}
                  className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[11.5px] transition hover:bg-white/5 ${
                    !isArchiveView
                      ? "border-[#EF4444] font-semibold text-white"
                      : "border-transparent text-slate-200"
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      match?.status === "paused" ? "bg-[#F59E0B]" : "bg-[#EF4444]"
                    }`}
                    aria-hidden="true"
                  />
                  <span>{match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}</span>
                  <strong className="ml-0.5 font-extrabold tabular-nums text-white">
                    {liveTickerScore}
                  </strong>
                </button>

                {completedMatches.map((m) => {
                  const isSelected = selectedMatchId === m.id;
                  const shortResult = (() => {
                    const r = m.result ?? "";
                    const hit = r.match(/^([A-Z]{2,4})\s+won\s+by\s+(\d+)\s+(wicket|run)/i);
                    if (hit) return `${hit[1]} ${hit[2]}${hit[3].toLowerCase().startsWith("w") ? "w" : "r"}`;
                    if (/tie/i.test(r)) return "Tied";
                    return "FT";
                  })();
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => selectMatch(m.id)}
                      title={`${m.teamA} vs ${m.teamB} — ${m.result ?? "Completed"}`}
                      className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-b-2 px-2.5 text-[11px] transition hover:bg-white/5 hover:text-white ${
                        isSelected
                          ? "border-[#EF4444] font-semibold text-white"
                          : "border-transparent text-slate-400"
                      }`}
                    >
                      <span className="font-semibold text-slate-200">
                        {m.teamA}–{m.teamB}
                      </span>
                      <span className="tabular-nums text-slate-400">{shortResult}</span>
                    </button>
                  );
                })}
              </div>

              {/* Subtle right fade so scrolling text never cuts off harshly */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#1B2430] to-transparent dark:from-[#0D1117]"
              />
            </div>

            <button
              type="button"
              onClick={() => setMatchesDrawerOpen((open) => !open)}
              aria-expanded={matchesDrawerOpen}
              aria-controls="all-matches-dropdown"
              className="flex shrink-0 items-center gap-1 pl-2.5 pr-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-300 transition hover:text-white"
            >
              <span>All{completedMatches.length > 0 ? ` (${completedMatches.length})` : ""}</span>
              <span
                aria-hidden="true"
                className={`inline-block transition-transform ${matchesDrawerOpen ? "rotate-180" : ""}`}
              >
                ▾
              </span>
            </button>
          </div>

          {/* All Previous Matches Dropdown */}
          {matchesDrawerOpen && (
            <div
              id="all-matches-dropdown"
              className="absolute inset-x-0 top-full z-40 border-b border-[#30363D] bg-[#161B22] shadow-lg"
            >
              <div className="mx-auto max-w-[1600px] px-2 py-3 sm:px-3">
                <div className="mb-2.5 flex items-center justify-between gap-2 border-b border-[#30363D] pb-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                    All Previous Matches ({completedMatches.length})
                  </span>
                  <button
                    type="button"
                    onClick={() => setMatchesDrawerOpen(false)}
                    className="text-[11px] font-semibold text-slate-400 hover:text-white"
                  >
                    Close
                  </button>
                </div>

                {completedMatches.length === 0 ? (
                  <p className="py-4 text-center text-xs text-slate-400">
                    No completed matches archived yet.
                  </p>
                ) : (
                  <div className="grid max-h-[60vh] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-4">
                    {completedMatches.map((m) => {
                      const shortId = m.id.replace("demo-match-", "#");
                      const s1 = m.inningsScores?.find((s) => s.innings === 1);
                      const s2 = m.inningsScores?.find((s) => s.innings === 2);
                      const isSelected = selectedMatchId === m.id;
                      return (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => selectMatch(m.id)}
                          className={`border px-3 py-2.5 text-left transition ${
                            isSelected
                              ? "border-[#EF4444] bg-[#21262D]"
                              : "border-[#30363D] bg-[#0D1117] hover:border-[#EF4444]/70 hover:bg-[#21262D]"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-white">
                              {m.teamA} vs {m.teamB} {shortId}
                            </span>
                            <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">
                              Done
                            </span>
                          </div>
                          <div className="mt-1 flex items-center justify-between gap-2 text-[11px] tabular-nums text-slate-300">
                            <span>
                              {m.teamA} {s1 ? `${s1.runs}/${s1.wickets} (${s1.overs})` : "—"}
                            </span>
                            <span>
                              {m.teamB} {s2 ? `${s2.runs}/${s2.wickets} (${s2.overs})` : "—"}
                            </span>
                          </div>
                          {m.result && (
                            <p className="mt-1 truncate text-[11px] font-semibold text-[#10B981]">
                              {m.result}
                            </p>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </header>

      <PlayerNavProvider value={openPlayer}>
      <main className="mx-auto w-full max-w-[1600px] space-y-0 px-0 py-0 pb-20 sm:space-y-1.5 sm:px-2 sm:py-1.5 lg:px-2.5 lg:pb-6">
        {view === "player" && selectedPlayerId ? (
          <Suspense fallback={<SectionSkeleton />}>
            <PlayerProfilePage
              playerId={selectedPlayerId}
              onBack={() =>
                window.history.length > 1 ? window.history.back() : selectMatch(selectedMatchId, activeTab)
              }
              onOpenPlayer={openPlayer}
              onOpenMatch={(id, tab) => selectMatch(id, tab ?? "report")}
              onOpenNews={(articleId) => openNews(articleId)}
            />
          </Suspense>
        ) : view === "home" ? (
          <LandingPage
            liveMatch={match}
            allMatches={allMatches}
            upcomingFixtures={upcomingFixtures}
            stats={stats}
            balls={balls}
            leaderboard={leaderboard}
            latestReport={latestCompleted?.report ?? null}
            newsItems={newsFeed}
            featuredArticles={liveNewsArticles}
            onOpenLiveMatch={(tab) => selectMatch(MATCH_ID, tab ?? "live")}
            onOpenArchiveMatch={(id, tab) => selectMatch(id, tab ?? "report")}
            onOpenNews={(articleId) => openNews(articleId ?? null)}
          />
        ) : view === "rankings" ? (
          <Suspense fallback={<SectionSkeleton />}>
            <StandingsPage
              liveStandings={liveStandings}
              liveSeasonId={liveSeasonId}
              onOpenMatch={(id, tab) => selectMatch(id, tab ?? "report")}
            />
          </Suspense>
        ) : view === "admin" ? (
          <Suspense fallback={<SectionSkeleton />}>
            <AdminDashboard
              user={user}
              token={token}
              initialSection={adminSection}
              onSectionChange={(sec) => {
                setAdminSection(sec);
                pushUrl(buildRouteUrl("admin", MATCH_ID, "live", null, sec));
              }}
              onRequireAuth={() => setAuthModalOpen(true)}
              onBackHome={goHome}
              onTeamsUpdated={(list) => {
                invalidateApiCache("/api/teams");
                registerTeamsCatalog(list);
              }}
            />
          </Suspense>
        ) : view === "archives" ? (
          <Suspense fallback={<SectionSkeleton />}>
            <ArchivesPage
              allMatches={allMatches}
              loading={loading}
              onOpenMatch={(id, tab) => selectMatch(id, tab)}
            />
          </Suspense>
        ) : view === "news" ? (
          <Suspense fallback={<SectionSkeleton />}>
            <NewsPage
              selectedArticleId={selectedArticleId}
              liveIncoming={liveNewsArticles}
              onOpenArticle={(id) => openNews(id)}
              onBackToList={() => openNews(null)}
              onOpenMatch={(matchId, tab) => selectMatch(matchId, tab ?? "report")}
            />
          </Suspense>
        ) : (
          <>
        {/* Combined Match Hero Scoreboard + Tab Bar Card */}
        <section className="editorial-card relative overflow-hidden" aria-live="polite">
          {activeLoading && (
            <div
              className="loading-progress-bar absolute inset-x-0 top-0 z-10"
              aria-hidden="true"
            />
          )}
          <div className="px-3.5 py-3 sm:px-5 sm:py-4">
            {/* Top row: status badge + title/venue (desktop/tablet) */}
            <div className="hidden flex-wrap items-center justify-between gap-2 sm:flex">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1 rounded-[4px] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ${
                    isArchiveView
                      ? "bg-[#15803D] dark:bg-[#10B981] dark:text-[#0D1117]"
                      : activeMatch?.status === "paused"
                        ? "bg-[#92400E]"
                        : activeMatch?.status === "innings_break"
                          ? "bg-[#1D4ED8]"
                          : activeMatch?.status === "abandoned" || activeMatch?.status === "cancelled"
                            ? "bg-[#475569]"
                            : wsStatus === "offline"
                              ? "bg-[#64748B]"
                              : wsStatus === "reconnecting"
                                ? "bg-[#F59E0B] text-slate-950"
                                : "bg-[#DC2626] dark:bg-[#EF4444]"
                  }`}
                >
                  {isArchiveView
                    ? "RESULT"
                    : activeMatch?.status === "paused"
                      ? "Match temporarily paused"
                      : activeMatch?.status === "innings_break"
                        ? "INNINGS BREAK"
                        : activeMatch?.status === "abandoned"
                          ? "ABANDONED"
                          : activeMatch?.status === "cancelled"
                            ? "CANCELLED"
                            : wsStatus === "live"
                              ? "LIVE"
                              : wsStatus.toUpperCase()}
                </span>
                <span className="hidden text-[13px] font-semibold text-slate-800 dark:text-slate-200 sm:inline">
                  {activeMatch?.title ??
                    (isArchiveView ? selectedMatchId : "International T20 — Live")}
                </span>
                {activeMatch?.venue && (
                  <span className="hidden text-[11.5px] text-slate-500 dark:text-slate-400 xl:inline">
                    · {activeMatch.venue}
                  </span>
                )}
                {activeMatch && (
                  <span
                    className="inline-flex items-center gap-1 text-[11px] font-semibold tabular-nums text-slate-500 dark:text-slate-400"
                    title={`${(activeMatch.viewCount ?? 0).toLocaleString()} views`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    {formatViewCount(activeMatch.viewCount)}
                  </span>
                )}
                {!isArchiveView && caughtUpCount > 0 && (
                  <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                    +{caughtUpCount} caught up
                  </span>
                )}
              </div>

              {!isArchiveView && user?.role === "admin" && (
                <div className="flex items-center gap-1.5">
                  <Zap className="h-3.5 w-3.5 text-amber-600" aria-hidden="true" />
                  <span className="text-[10px] font-bold uppercase text-amber-700">Sim:</span>
                  {[
                    { label: "Ball", payload: {} },
                    { label: "4", payload: { runsOffBat: 4, extraType: "none" } },
                    { label: "6", payload: { runsOffBat: 6, extraType: "none" } },
                    {
                      label: "W",
                      payload: {
                        runsOffBat: 0,
                        extraType: "none",
                        isWicket: true,
                        wicketType: "bowled",
                      },
                    },
                  ].map((btn) => (
                    <button
                      key={btn.label}
                      type="button"
                      onClick={() => void triggerAdminSim(btn.payload)}
                      className="rounded-sm border border-slate-300 bg-slate-50 px-2 py-0.5 text-[10px] font-bold text-slate-800 transition hover:bg-slate-200"
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Full-width minimal mobile scoreboard (no flags) */}
            <div className="w-full sm:hidden">
              {/* Top row: Team vs Team on left, venue + views on right */}
              <div className="flex items-center justify-between gap-2">
                <p className="shrink-0 text-[12.5px] font-extrabold tracking-tight text-[#111827] dark:text-[#F8FAFC]">
                  {teamA} <span className="font-medium text-[#64748B] dark:text-[#94A3B8]">vs</span> {teamB}
                </p>
                <div className="flex min-w-0 items-center gap-2 text-[10.5px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                  {activeMatch?.venue && (
                    <span className="truncate">{activeMatch.venue}</span>
                  )}
                  {activeMatch && (
                    <span
                      className="inline-flex shrink-0 items-center gap-1 font-semibold tabular-nums"
                      title={`${(activeMatch.viewCount ?? 0).toLocaleString()} views`}
                    >
                      <Eye className="h-3 w-3" aria-hidden="true" />
                      {formatViewCount(activeMatch.viewCount)}
                    </span>
                  )}
                </div>
              </div>

              {/* Scores row spanning full width */}
              {teamBScore || isArchiveView ? (
                <div className="mt-2.5 flex items-end justify-between gap-4 tabular-nums">
                  <div className="min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                      {teamA}
                    </p>
                    <p className="mt-0.5 flex items-baseline gap-1.5">
                      <span className="text-[22px] font-extrabold leading-none text-[#475569] dark:text-[#CBD5E1]">
                        {teamAScore}
                      </span>
                      <span className="text-[12px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                        {teamAOvers}
                      </span>
                    </p>
                  </div>

                  <div className="min-w-0 text-right">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-[#111827] dark:text-[#F8FAFC]">
                      {teamB}
                    </p>
                    <p className="mt-0.5 flex items-baseline justify-end gap-1.5">
                      <span className="text-[26px] font-black leading-none tracking-tight text-[#111827] dark:text-white">
                        {teamBScore || "—"}
                      </span>
                      <span className="text-[12px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                        {teamBScore ? teamBOvers : ""}
                      </span>
                    </p>
                  </div>
                </div>
              ) : (
                <div className="mt-2 flex items-end justify-between gap-4 tabular-nums">
                  <div className="min-w-0">
                    <p className="text-[11.5px] font-bold uppercase tracking-wide text-[#111827] dark:text-[#F8FAFC]">
                      {teamA}
                    </p>
                    <p className="mt-0.5 flex items-baseline gap-2">
                      <span className="text-[28px] font-black leading-none tracking-tight text-[#111827] dark:text-white">
                        {teamAScore}
                      </span>
                      <span className="text-[13px] font-medium text-[#64748B] dark:text-[#94A3B8]">
                        {teamAOvers}
                      </span>
                    </p>
                  </div>

                  {!isArchiveView && activeMatch?.status !== "completed" && (
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                        CRR
                      </p>
                      <p className="text-[18px] font-black leading-tight text-[#111827] dark:text-white">
                        {activeCrr.toFixed(2)}
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* Bottom full-width status / toss / result + CRR/REQ bar */}
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  {isArchiveView ? (
                    <p className="truncate text-[12px] font-semibold text-[#15803D] dark:text-[#10B981]">
                      {activeMatch?.result ?? "Match Complete"}
                    </p>
                  ) : activeMatch?.status === "paused" ? (
                    <p className="truncate text-[12px] font-semibold text-[#92400E] dark:text-[#F59E0B]">
                      Match temporarily paused
                      {runsNeeded !== null && ballsLeft !== null
                        ? ` · ${teamB} need ${runsNeeded} in ${ballsLeft}b`
                        : ""}
                    </p>
                  ) : runsNeeded !== null && ballsLeft !== null ? (
                    <p className="truncate text-[12px] font-semibold text-[#DC2626] dark:text-[#EF4444]">
                      {teamB} need {runsNeeded} in {ballsLeft}b
                    </p>
                  ) : activeMatch?.toss?.summary ? (
                    <p className="truncate text-[12px] font-medium text-[#475569] dark:text-[#94A3B8]">
                      {activeMatch.toss.summary}
                    </p>
                  ) : null}
                </div>

                {!isArchiveView &&
                  activeMatch?.status !== "completed" &&
                  requiredRate !== null && (
                    <p className="shrink-0 text-[11px] font-medium tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      CRR{" "}
                      <strong className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                        {activeCrr.toFixed(2)}
                      </strong>
                      <span className="mx-1.5 text-[#CBD5E1] dark:text-[#475569]">|</span>
                      REQ{" "}
                      <strong className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                        {requiredRate.toFixed(2)}
                      </strong>
                    </p>
                  )}
              </div>
            </div>

            {/* Desktop horizontal scoreboard layout (preserved untouched) */}
            <div
              className={`mt-3.5 hidden gap-4 sm:grid lg:items-center lg:gap-4 ${
                isArchiveView || activeMatch?.status === "completed"
                  ? "lg:grid-cols-[1fr_auto]"
                  : "lg:grid-cols-[1fr_200px_1fr]"
              }`}
            >
            {/* Teams & Scores (fixed alignment) */}
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-7">
              <div className="flex items-center gap-2 sm:gap-3">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center sm:h-[42px] sm:w-[42px] [&>svg]:h-full [&>svg]:w-full">
                  <TeamFlag team={teamA} size={42} />
                </span>
                <div className="flex items-baseline gap-1.5 sm:gap-2.5">
                  <span className="w-8 text-[11.5px] font-bold text-slate-600 dark:text-slate-400 sm:w-auto sm:text-sm">{teamA}</span>
                  <span className="min-w-[60px] text-[22px] font-black leading-none tracking-tight tabular-nums text-slate-900 dark:text-white sm:min-w-[82px] sm:text-[34px]">
                    {teamAScore}
                  </span>
                  <span className="text-[11.5px] font-medium tabular-nums text-slate-500 dark:text-slate-400 sm:w-[56px] sm:text-sm">
                    {teamAOvers}
                  </span>
                </div>
              </div>

              <div className="hidden h-9 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

              <div className="flex items-center gap-2 sm:gap-3">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center sm:h-[42px] sm:w-[42px] [&>svg]:h-full [&>svg]:w-full">
                  <TeamFlag team={teamB} size={42} />
                </span>
                <div className="flex items-baseline gap-1.5 sm:gap-2.5">
                  <span className="w-8 text-[11.5px] font-bold text-slate-600 dark:text-slate-400 sm:w-auto sm:text-sm">{teamB}</span>
                  {teamBScore ? (
                    <>
                      <span className="min-w-[60px] text-[22px] font-black leading-none tracking-tight tabular-nums text-slate-900 dark:text-white sm:min-w-[82px] sm:text-[34px]">
                        {teamBScore}
                      </span>
                      <span className="text-[11.5px] font-medium tabular-nums text-slate-500 dark:text-slate-400 sm:w-[74px] sm:text-sm">
                        {teamBOvers}
                      </span>
                    </>
                  ) : (
                    <span className="text-xs font-medium text-slate-400 dark:text-slate-500 sm:min-w-[156px] sm:text-sm">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Middle: Centered Current Ball Result with event-specific animation */}
            <div className="relative flex w-full items-center justify-center overflow-hidden border-t border-[#E2E8F0] py-2 text-center dark:border-[#30363D] sm:min-h-[56px] sm:py-2.5 lg:border-x lg:border-t-0 lg:px-4 lg:py-0">
              {isArchiveView ? (
                <span className="text-center text-[12.5px] font-black leading-tight text-[#15803D] dark:text-[#10B981] sm:text-sm">
                  {activeMatch?.result ?? "Match Complete"}
                </span>
              ) : (
                latestBall && (() => {
                  const isWicket = latestBall.isWicket;
                  const isSix = !isWicket && latestBall.runsOffBat === 6;
                  const isFour = !isWicket && latestBall.runsOffBat === 4;
                  const isExtra = !isWicket && latestBall.extraType !== "none";
                  const label = isWicket
                    ? "WICKET"
                    : latestBall.extraType === "wide"
                      ? "WIDE"
                      : latestBall.extraType === "noball"
                        ? "NO BALL"
                        : latestBall.extraType === "bye"
                          ? "BYE"
                          : latestBall.extraType === "legbye"
                            ? "LEG BYE"
                            : isSix
                              ? "SIX"
                              : isFour
                                ? "FOUR"
                                : latestBall.runsOffBat === 0
                                  ? "DOT"
                                  : `${latestBall.runsOffBat} ${latestBall.runsOffBat === 1 ? "RUN" : "RUNS"}`;
                  const animClass = isWicket
                    ? "animate-callout-wicket"
                    : isSix
                      ? "animate-callout-six"
                      : isFour
                        ? "animate-callout-four"
                        : isExtra
                          ? "animate-callout-extra"
                          : "animate-callout-normal";
                  const textColor = isWicket
                    ? "text-[#B91C1C] dark:text-[#EF4444]"
                    : isSix
                      ? "text-[#6D28D9] dark:text-[#A78BFA]"
                      : isFour
                        ? "text-[#1D4ED8] dark:text-[#60A5FA]"
                        : isExtra
                          ? "text-[#B45309] dark:text-[#F59E0B]"
                          : "text-[#475569] dark:text-[#94A3B8]";
                  const flashColor = isWicket
                    ? "bg-[#DC2626]"
                    : isSix
                      ? "bg-[#7C3AED]"
                      : isFour
                        ? "bg-[#2563EB]"
                        : isExtra
                          ? "bg-[#F59E0B]"
                          : "";

                  return (
                    <>
                      {flashColor && (
                        <span
                          key={`flash-${latestBall.seq}`}
                          aria-hidden="true"
                          className={`animate-callout-flash pointer-events-none absolute inset-0 ${flashColor}`}
                        />
                      )}
                      <span
                        key={latestBall.seq}
                        className={`relative whitespace-nowrap text-center text-lg font-black uppercase tracking-tight sm:text-[26px] ${animClass} ${textColor}`}
                      >
                        {label}
                      </span>
                    </>
                  );
                })()
              )}
            </div>

            {/* Right Metrics (hidden when match is completed) */}
            {!isArchiveView && activeMatch?.status !== "completed" && (
              <div className="flex shrink-0 items-center gap-4 border-t border-[#E2E8F0] pt-2 dark:border-[#30363D] sm:gap-6 sm:pt-3 lg:justify-end lg:border-t-0 lg:pl-3 lg:pt-0">
                {runsNeeded !== null && ballsLeft !== null ? (
                  <>
                    <div>
                      <p className="text-[9.5px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 sm:text-[10px]">
                        {teamB} NEED
                      </p>
                      <p className="text-[15px] font-black leading-tight tabular-nums text-slate-900 dark:text-white sm:text-xl">
                        {runsNeeded} run{runsNeeded === 1 ? "" : "s"}
                      </p>
                      <p className="text-[10.5px] tabular-nums text-slate-500 dark:text-slate-400 sm:text-[11px]">
                        from {ballsLeft} ball{ballsLeft === 1 ? "" : "s"}
                      </p>
                    </div>
                    {requiredRate !== null && (
                      <>
                        <div className="h-7 w-px bg-slate-200 dark:bg-slate-700 sm:h-9" />
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            RRR
                          </p>
                          <p className="text-base font-black tabular-nums text-slate-900 dark:text-white">
                            {requiredRate.toFixed(2)}
                          </p>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      CRR
                    </p>
                    <p className="text-xl font-black leading-tight tabular-nums text-slate-900 dark:text-white">
                      {activeCrr.toFixed(2)}
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>
          </div>

          {/* Seamless Cricbuzz-style scrollable tab strip (same flat box) */}
          <div
            role="tablist"
            aria-label="Match sections"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1 overflow-x-auto border-t border-[#E2E8F0] px-3 dark:border-[#30363D]"
          >
            {visibleTabs.map((tab) => {
              const selected = effectiveTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => navigateTab(tab.id)}
                  className={`shrink-0 whitespace-nowrap rounded-none border-b-[3px] px-3.5 py-2.5 text-[13px] font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#DC2626] ${
                    selected
                      ? "border-[#DC2626] text-[#DC2626] dark:border-[#EF4444] dark:text-[#EF4444]"
                      : "border-transparent text-[#111827]/80 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
            {isPrunedArchive && (
              <span className="ml-auto hidden shrink-0 items-center gap-1.5 pr-1 text-[11px] font-semibold text-[#64748B] dark:text-[#94A3B8] sm:inline-flex">
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Report Archive · Ball-by-ball pruned</span>
              </span>
            )}
          </div>
        </section>

        {isOffline && (
          <div
            role="status"
            className="editorial-card flex items-center gap-2 border-l-[3px] border-[#F59E0B] px-4 py-2 text-xs font-medium text-[#92400E] dark:text-[#FCD34D]"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              You are offline — showing the last saved scorecard
              {offlineSavedAt
                ? ` (${new Date(offlineSavedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}).`
                : "."}
            </span>
          </div>
        )}

        {activeError && (
          <div
            role="alert"
            className="rounded-none border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700 dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
          >
            {activeError}
          </div>
        )}

        {/* Active Tab Content:
            - On desktop (lg+), the Live/Archive column (Players + Ball-by-Ball) stays visible
              and clicking Summary / Predict / Ranks / Chat / Ask AI replaces ONLY the right column.
            - On mobile, the selected tab fills the viewport cleanly. */}
        <div role="tabpanel">
          {(() => {
            const tabPanel =
              effectiveTab === "info" ? (
                <InfoTab
                  match={activeMatch}
                  stats={activeStats}
                  isPrunedArchive={isPrunedArchive}
                />
              ) : effectiveTab === "scorecard" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <ScorecardTab
                    stats={activeStats}
                    balls={activeBalls}
                    loading={activeLoading}
                  />
                </Suspense>
              ) : effectiveTab === "report" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <PostMatchSummary
                    report={isArchiveView ? archiveReport : (latestCompleted?.report ?? null)}
                    loading={activeLoading}
                    error={isArchiveView ? archiveError : null}
                    isLiveMatch={!isArchiveView}
                    wideLayout={isPrunedArchive}
                  />
                </Suspense>
              ) : effectiveTab === "squads" ? (
                <SquadsTab stats={activeStats} isArchive={isArchiveView} />
              ) : activeTab === "overs" ? (
                <OversTab balls={activeBalls} stats={activeStats} />
              ) : activeTab === "graphs" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <GraphsTab stats={activeStats} balls={activeBalls} />
                </Suspense>
              ) : activeTab === "summary" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <SummaryTab
                    stats={activeStats}
                    summaries={activeSummaries}
                    loading={activeLoading}
                  />
                </Suspense>
              ) : activeTab === "predict" ? (
                isArchiveView ? (
                  <section className="editorial-card px-5 py-8 text-center">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center border border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B] dark:border-[#30363D] dark:bg-[#0D1117] dark:text-[#94A3B8]">
                      <Lock className="h-4 w-4" aria-hidden="true" />
                    </div>
                    <h2 className="mt-3 text-[15px] font-bold text-[#111827] dark:text-[#F8FAFC]">
                      Predictions Closed for {activeMatch?.teamA ?? "this match"} vs{" "}
                      {activeMatch?.teamB ?? ""}
                    </h2>
                    <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#64748B] dark:text-[#94A3B8]">
                      This match has already ended, so no picks are open here. Switch to the live
                      match ({match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}) to make predictions
                      and earn points.
                    </p>
                    <button
                      type="button"
                      onClick={() => selectMatch(MATCH_ID, "predict")}
                      className="mt-4 inline-flex items-center gap-1.5 rounded-none bg-[#DC2626] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                    >
                      Open Live Match Predictions
                    </button>
                  </section>
                ) : (
                  <Suspense fallback={<SectionSkeleton compact />}>
                    <PredictTab
                      matchId={MATCH_ID}
                      loopCount={stats?.loopCount ?? match?.loopCount}
                      currentInnings={liveCurrentInnings}
                      currentOver={liveCurrentOverNumber}
                      oversLimit={stats?.oversLimit ?? 20}
                      user={user}
                      token={token}
                      predictions={predictions}
                      leaderboard={leaderboard}
                      lastScored={lastScored}
                      refreshTick={dynamicPredTick}
                      onPredicted={(pred) => setPredictions((prev) => [pred, ...prev])}
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                )
              ) : activeTab === "ranks" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <LeaderboardTab
                    matchId={selectedMatchId}
                    entries={leaderboard}
                    currentUserId={user?.id}
                    lastScored={lastScored}
                    refreshTick={dynamicPredTick}
                  />
                </Suspense>
              ) : activeTab === "chat" ? (
                <div className="space-y-2">
                  {isArchiveView && (
                    <div className="editorial-card border-l-2 border-[#DC2626] px-3.5 py-2 text-[11px] font-medium text-[#475569] dark:border-[#EF4444] dark:text-[#94A3B8]">
                      Fan chat is connected to the live match ({match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}).
                    </div>
                  )}
                  <Suspense fallback={<SectionSkeleton compact />}>
                    <ChatTab
                      matchId={MATCH_ID}
                      messages={messages}
                      user={user}
                      token={token}
                      onMessageSent={(msg) =>
                        setMessages((prev) =>
                          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg],
                        )
                      }
                      onRequireAuth={() => setAuthModalOpen(true)}
                    />
                  </Suspense>
                </div>
              ) : activeTab === "ask" ? (
                <Suspense fallback={<SectionSkeleton compact />}>
                  <AskTab
                    matchId={selectedMatchId}
                    user={user}
                    token={token}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                </Suspense>
              ) : null;

            const isCompletedView = isArchiveView || activeMatch?.status === "completed";
            const matchFinalBanner = isCompletedView ? (
              <Suspense fallback={<SectionSkeleton compact />}>
                <PostMatchSummary
                  report={isArchiveView ? archiveReport : (latestCompleted?.report ?? null)}
                  loading={activeLoading}
                  error={isArchiveView ? archiveError : null}
                  isLiveMatch={!isArchiveView}
                  hideMatchResult
                />
              </Suspense>
            ) : latestCompleted && dismissedCompletedLoop !== latestCompleted.loopCount ? (
                <div className="editorial-card flex flex-wrap items-center justify-between gap-2 border-l-[3px] border-[#15803D] px-4 py-2.5 text-xs dark:border-[#10B981]">
                  <div className="min-w-0">
                    <span className="font-bold uppercase tracking-wide text-[#15803D] dark:text-[#10B981]">
                      Match #{latestCompleted.loopCount} Final:
                    </span>{" "}
                    <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {latestCompleted.result}
                    </span>
                    {latestCompleted.report?.playerOfTheMatch && (
                      <span className="text-[#475569] dark:text-[#94A3B8]">
                        {" "}
                        · Player of the Match:{" "}
                        <strong className="text-[#111827] dark:text-[#F8FAFC]">
                          {latestCompleted.report.playerOfTheMatch.name}
                        </strong>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-3">
                    {latestCompleted.archiveMatchId && (
                      <button
                        type="button"
                        onClick={() => selectMatch(latestCompleted.archiveMatchId!)}
                        className="bg-[#DC2626] px-2.5 py-1 text-[11px] font-bold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444]"
                      >
                        View Full Report
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDismissedCompletedLoop(latestCompleted.loopCount)}
                      className="text-[11px] font-semibold text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-white"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ) : undefined;

            if (isPrunedArchive) {
              return (
                <div key={`pruned-${selectedMatchId}-${effectiveTab}`} className="animate-content-in">
                  {tabPanel}
                </div>
              );
            }

            return (
              <>
                <div className="hidden lg:block">
                  <LiveCardView
                    key={selectedMatchId}
                    balls={activeBalls}
                    stats={activeStats}
                    loading={activeLoading}
                    isArchive={isCompletedView}
                    beforeCommentary={matchFinalBanner}
                    rightContent={tabPanel ?? undefined}
                  />
                </div>
                <div className="lg:hidden">
                  {activeTab === "live" ? (
                    <LiveCardView
                      key={selectedMatchId}
                      balls={activeBalls}
                      stats={activeStats}
                      loading={activeLoading}
                      isArchive={isCompletedView}
                      beforeCommentary={matchFinalBanner}
                    />
                  ) : (
                    tabPanel
                  )}
                </div>
              </>
            );
          })()}
        </div>
          </>
        )}
      </main>
      </PlayerNavProvider>

      {/* Mobile / Tablet Fixed Bottom Navigation Bar */}
      <nav
        aria-label="Bottom navigation"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-[#D5DAE0] bg-white pb-[env(safe-area-inset-bottom)] dark:border-[#30363D] dark:bg-[#161B22] lg:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-stretch">
          {[
            {
              id: "home",
              label: "Home",
              icon: Home,
              active: view === "home",
              onClick: goHome,
            },
            {
              id: "matches",
              label: "Matches",
              icon: Radio,
              active: view === "match",
              onClick: () => selectMatch(MATCH_ID, "live"),
            },
            {
              id: "rankings",
              label: "Rankings",
              icon: Trophy,
              active: view === "rankings",
              onClick: openRankings,
            },
            {
              id: "archives",
              label: "Archives",
              icon: Archive,
              active: view === "archives",
              onClick: openArchives,
            },
            {
              id: "news",
              label: "News",
              icon: Newspaper,
              active: view === "news",
              onClick: () => openNews(null),
            },
          ].map(({ id, label, icon: Icon, active, onClick }) => (
            <button
              key={id}
              type="button"
              onClick={onClick}
              aria-current={active ? "page" : undefined}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition ${
                active
                  ? "text-[#DC2626] dark:text-[#EF4444]"
                  : "text-[#64748B] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:text-[#F8FAFC]"
              }`}
            >
              <Icon className="h-[19px] w-[19px]" strokeWidth={active ? 2.4 : 1.9} aria-hidden="true" />
              <span className="leading-none">{label}</span>
            </button>
          ))}
        </div>
      </nav>

      {wicketToast && (
        <div
          role="alert"
          aria-live="assertive"
          className="fixed bottom-16 right-3 z-50 flex max-w-xs items-start gap-2.5 border-l-4 border-[#DC2626] bg-[#111827] px-3.5 py-2.5 text-white shadow-lg dark:border-[#EF4444] dark:bg-[#161B22] lg:bottom-4"
        >
          <Bell className="mt-0.5 h-4 w-4 shrink-0 text-[#EF4444]" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-extrabold leading-tight">{wicketToast.title}</p>
            <p className="mt-0.5 text-[11px] text-slate-300">{wicketToast.body}</p>
          </div>
          <button
            type="button"
            onClick={() => setWicketToast(null)}
            aria-label="Dismiss wicket alert"
            className="text-slate-400 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
