import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  ArrowLeft,
  Bell,
  BellOff,
  LogOut,
  Moon,
  Search,
  Sun,
  UserRound,
  WifiOff,
  Zap,
} from "lucide-react";
import { api, ApiError } from "./api/client";
import { AdminDashboard, type AdminSection } from "./components/AdminDashboard";
import { AskTab } from "./components/AskTab";
import { ArchivesPage } from "./components/ArchivesPage";
import { AuthModal } from "./components/AuthModal";
import { ChatTab } from "./components/ChatTab";
import { LeaderboardTab } from "./components/LeaderboardTab";
import { LandingPage } from "./components/LandingPage";
import { LiveCardView } from "./components/LiveCardView";
import { GraphsTab, InfoTab, OversTab, SquadsTab } from "./components/MatchTabsExtras";
import { NewsPage } from "./components/NewsPage";
import { registerTeamsCatalog } from "./components/playerMeta";
import { PredictTab } from "./components/PredictTab";
import { PostMatchSummary } from "./components/PostMatchSummary";
import { StandingsPage } from "./components/StandingsPage";
import { SummaryTab } from "./components/SummaryTab";
import { TeamFlag } from "./components/TeamAssets";
import { useMatchSocket } from "./hooks/useMatchSocket";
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
  view: "home" | "match" | "news" | "archives" | "admin" | "rankings";
  matchId: string;
  tab: TabId;
  articleId: string | null;
  adminSection: AdminSection;
} {
  const cleaned = pathname.replace(/\/+$/, "") || "/";
  if (cleaned === "/" || cleaned === "/home") {
    return { view: "home", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
  }
  if (cleaned === "/rankings" || cleaned === "/standings") {
    return { view: "rankings", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
  }
  if (cleaned === "/admin") {
    return { view: "admin", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
  }
  const adminRoute = cleaned.match(/^\/admin\/([^/]+)$/);
  if (adminRoute) {
    const raw = adminRoute[1] as AdminSection;
    return {
      view: "admin",
      matchId: MATCH_ID,
      tab: "live",
      articleId: null,
      adminSection: VALID_ADMIN_SECTIONS.has(raw) ? raw : "overview",
    };
  }
  if (cleaned === "/archives") {
    return { view: "archives", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
  }
  if (cleaned === "/news") {
    return { view: "news", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
  }
  const newsRoute = cleaned.match(/^\/news\/([^/]+)$/);
  if (newsRoute) {
    return {
      view: "news",
      matchId: MATCH_ID,
      tab: "live",
      articleId: decodeURIComponent(newsRoute[1]),
      adminSection: "overview",
    };
  }
  const matchRoute = cleaned.match(/^\/matches\/([^/]+)(?:\/([^/]+))?$/);
  if (matchRoute) {
    const matchId = decodeURIComponent(matchRoute[1]);
    const rawTab = matchRoute[2] as TabId | undefined;
    const defaultTab: TabId = matchId === MATCH_ID ? "live" : "report";
    const tab = rawTab && VALID_TAB_IDS.has(rawTab) ? rawTab : defaultTab;
    return { view: "match", matchId, tab, articleId: null, adminSection: "overview" };
  }
  return { view: "home", matchId: MATCH_ID, tab: "live", articleId: null, adminSection: "overview" };
}

function buildRouteUrl(
  view: "home" | "match" | "news" | "archives" | "admin" | "rankings",
  matchId: string,
  tab: TabId,
  articleId?: string | null,
  adminSection?: AdminSection,
): string {
  if (view === "home") return "/";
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
          adminSection: "overview" as AdminSection,
        },
  ).current;

  const [view, setView] = useState<"home" | "match" | "news" | "archives" | "admin" | "rankings">(initialRoute.view);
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
  const [isOffline, setIsOffline] = useState<boolean>(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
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

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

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
  };

  const statsRefreshTimer = useRef<number | null>(null);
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
      api.getStats(MATCH_ID).then(setStats).catch(() => {});
      api
        .getMatches()
        .then((mRes) => {
          setAllMatches(mRes.matches);
          const found = mRes.matches.find((m) => m.id === MATCH_ID) ?? mRes.matches[0] ?? null;
          setMatch(found);
        })
        .catch(() => {});
    }, 300);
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
    setLoading(true);
    setLoadError(null);
    Promise.all([
      api.getMatches(),
      api.getLeaderboard(MATCH_ID),
      api.getChatHistory(MATCH_ID),
      api.getStats(MATCH_ID),
      api.getSummaries(MATCH_ID),
      api.getCurrentMatchBalls(MATCH_ID),
      api.getTeams().catch(() => ({ teams: [] })),
      api.getUpcomingFixtures(MATCH_ID).catch(() => ({ fixtures: [] })),
      api.getNews({ page: 1, limit: 100 }).catch(() => ({ articles: [] })),
    ])
      .then(([mRes, lbRes, cRes, stRes, sumRes, bRes, teamsRes, upRes, newsRes]) => {
        if (teamsRes.teams.length > 0) registerTeamsCatalog(teamsRes.teams);
        setUpcomingFixtures(upRes.fixtures);
        if (upRes.fixtures.length === 0) {
          window.setTimeout(() => {
            api.getUpcomingFixtures(MATCH_ID).then((r) => setUpcomingFixtures(r.fixtures)).catch(() => {});
          }, 1500);
        }
        if (newsRes.articles.length > 0) {
          setLiveNewsArticles((prev) => {
            const seen = new Set(prev.map((a) => a.id));
            return [...prev, ...newsRes.articles.filter((a) => !seen.has(a.id))].slice(0, 100);
          });
          appendNews(newsRes.articles.map(articleToFeedItem));
        }
        setAllMatches(mRes.matches);
        const found = mRes.matches.find((m) => m.id === MATCH_ID) ?? mRes.matches[0] ?? null;
        setMatch(found);
        setLeaderboard(lbRes.leaderboard);
        setMessages(cRes.messages);
        setStats(stRes);
        setSummaries(sumRes.summaries);
        try {
          localStorage.setItem(
            OFFLINE_CACHE_KEY,
            JSON.stringify({ match: found, stats: stRes, savedAt: Date.now() }),
          );
        } catch {
          // Ignore storage quota errors
        }
        if (bRes.balls.length > 0) {
          const sorted = [...bRes.balls].sort((a, b) => b.seq - a.seq);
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
        }
      })
      .catch((err) => {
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
      .finally(() => setLoading(false));
  }, []);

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
      if (
        !isCatchUp &&
        ball.isWicket &&
        wicketAlertsRef.current &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        try {
          const n = new Notification(`WICKET! ${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`, {
            body: `${ball.bowler} gets ${ball.batter} (${ball.wicketType ?? "out"})`,
            icon: "/icon.svg",
            tag: `wicket-${ball.seq}`,
          });
          n.onclick = () => window.focus();
        } catch {
          // Ignore environments blocking Notification constructor
        }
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
      setStats(null);
      setBalls([]);
      setMessages([]);
      setLeaderboard([]);
      setPredictions([]);
      setLastScored(null);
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
      setLiveSeasonId(seasonId);
      setLiveStandings(standings);
    },
    onNewsCreated: (article) => {
      setLiveNewsArticles((prev) =>
        prev.some((a) => a.id === article.id) ? prev : [article, ...prev].slice(0, 100),
      );
      appendNews([articleToFeedItem(article)]);
    },
    onMatchReset: () => {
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

  const teamA = activeMatch?.teamA ?? activeStats?.teamA ?? "IND";
  const teamB = activeMatch?.teamB ?? activeStats?.teamB ?? "AUS";
  const oversLimit = activeStats?.oversLimit ?? 20;
  const maxBalls = oversLimit * 6;
  const completedMatches = allMatches.filter((m) => m.status === "completed");

  const inn1 = activeStats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = activeStats?.innings.find((i) => i.innings === 2) ?? null;
  // Once `activeStats` is loaded, NEVER fall back to stale `match.inningsScores` from a previous loop!
  const useStoredFallback = activeStats === null;
  const storedInn1 = useStoredFallback
    ? (activeMatch?.inningsScores?.find((s) => s.innings === 1) ?? null)
    : null;
  const storedInn2 = useStoredFallback
    ? (activeMatch?.inningsScores?.find((s) => s.innings === 2) ?? null)
    : null;
  const latestBall = activeBalls[0] ?? null;
  const currentInnings =
    inn2 ? 2 : activeStats ? activeStats.currentInnings : (latestBall?.innings ?? activeMatch?.innings ?? 1);

  // Derived scores & chase metrics strictly from one consistent loop snapshot
  const teamAScore =
    inn1
      ? `${inn1.runs}/${inn1.wickets}`
      : storedInn1?.hasStarted
        ? `${storedInn1.runs}/${storedInn1.wickets}`
        : currentInnings === 1 && !activeStats
          ? `${latestBall?.score.runs ?? activeMatch?.runs ?? 0}/${latestBall?.score.wickets ?? activeMatch?.wickets ?? 0}`
          : "0/0";
  const teamAOvers =
    inn1
      ? `(${inn1.overs})`
      : storedInn1?.hasStarted
        ? `(${storedInn1.overs})`
        : currentInnings === 1 && !activeStats
          ? `(${latestBall?.score.overs ?? activeMatch?.overs ?? "0.0"})`
          : "(0.0)";

  const teamBScore = inn2
    ? `${inn2.runs}/${inn2.wickets}`
    : storedInn2?.hasStarted
      ? `${storedInn2.runs}/${storedInn2.wickets}`
      : null;
  const teamBOvers = inn2
    ? `(${inn2.overs}/${oversLimit})`
    : storedInn2?.hasStarted
      ? `(${storedInn2.overs}/${oversLimit})`
      : "";

  const activeCrr =
    currentInnings === 2 && (inn2 || storedInn2?.hasStarted)
      ? (inn2?.runRate ?? storedInn2?.runRate ?? 0)
      : (inn1?.runRate ?? storedInn1?.runRate ?? activeMatch?.runRate ?? 0);

  const inn1Runs = inn1?.runs ?? (storedInn1?.hasStarted ? storedInn1.runs : null);
  const inn2Runs = inn2?.runs ?? (storedInn2?.hasStarted ? storedInn2.runs : null);
  const inn2LegalBalls = inn2?.legalBalls ?? (storedInn2?.hasStarted ? storedInn2.legalBalls : null);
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
    const idx = TABS.findIndex((t) => t.id === activeTab);
    if (e.key === "ArrowRight") {
      e.preventDefault();
      navigateTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      navigateTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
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
          <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-4 px-4 sm:px-6">
            {/* Left: krikbuzz wordmark + essential top-level links */}
            <div className="flex h-full min-w-0 items-center gap-6">
              <button
                type="button"
                onClick={goHome}
                title="Krikbuzz Home"
                className="flex shrink-0 items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
              >
                <span className="text-[20px] font-black leading-none tracking-tight text-white">
                  krik<span className="font-extrabold text-[#EF4444]">buzz</span>
                </span>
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
                  onClick={() => navigateTab("predict")}
                  className={`flex items-center whitespace-nowrap border-b-2 text-[13px] font-medium transition ${
                    view === "match" && activeTab === "predict"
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

              {typeof Notification !== "undefined" && (
                <button
                  type="button"
                  onClick={() => void toggleWicketAlerts()}
                  aria-label={wicketAlerts ? "Disable wicket alerts" : "Enable wicket alerts"}
                  aria-pressed={wicketAlerts}
                  title={wicketAlerts ? "Wicket alerts ON" : "Enable wicket notifications"}
                  className={`flex h-8 w-8 items-center justify-center rounded-sm transition ${
                    wicketAlerts
                      ? "bg-[#EF4444]/20 text-[#FCA5A5]"
                      : "text-slate-300 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {wicketAlerts ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4" />}
                </button>
              )}

              <button
                type="button"
                onClick={() => setDarkMode((d) => !d)}
                aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
                title={darkMode ? "Light mode" : "Dark mode"}
                className="flex h-8 w-8 items-center justify-center rounded-sm text-slate-300 transition hover:bg-white/10 hover:text-white"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              </button>

              <button
                type="button"
                onClick={() => navigateTab("ask")}
                className="ml-1 hidden h-8 items-center gap-1.5 rounded-sm border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white transition hover:bg-white/20 sm:inline-flex"
              >
                <Search className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
                <span>Ask AI</span>
              </button>

              {user ? (
                <button
                  type="button"
                  onClick={handleLogout}
                  title={`Signed in as ${user.name} — click to sign out`}
                  className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-sm border border-white/15 bg-white/10 px-2.5 text-xs font-semibold text-white transition hover:bg-white/20"
                >
                  <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="max-w-[80px] truncate">{user.name}</span>
                  <LogOut className="h-3 w-3 opacity-75" aria-hidden="true" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  aria-label="Sign in"
                  title="Sign in"
                  className="ml-1 inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#DC2626] px-3 text-xs font-semibold text-white transition hover:bg-[#B91C1C]"
                >
                  <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden sm:inline">Sign In</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Tier 2: MATCHES Live Ticker Bar */}
        <div
          ref={matchesDrawerRef}
          className="relative border-b border-[#30363D]/40 bg-[#1F2937] text-white dark:border-[#30363D] dark:bg-[#0D1117]"
        >
          <div className="mx-auto flex h-8 max-w-[1440px] items-stretch justify-between px-4 sm:px-6">
            <div className="flex min-w-0 flex-1 items-stretch overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={openArchives}
                className="shrink-0 bg-[#DC2626] px-3 text-[10.5px] font-bold uppercase tracking-wider text-white hover:bg-[#B91C1C]"
              >
                Matches
              </button>

              <button
                type="button"
                onClick={() => selectMatch(MATCH_ID)}
                className={`flex shrink-0 items-center gap-1.5 whitespace-nowrap border-r border-r-white/10 px-3 text-[11.5px] font-medium transition hover:bg-white/10 ${
                  !isArchiveView ? "bg-white/10 text-white" : "text-slate-200"
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    match?.status === "paused" ? "bg-[#F59E0B]" : "bg-[#EF4444]"
                  }`}
                  aria-hidden="true"
                />
                <span>
                  {match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"} ·{" "}
                  <strong className="tabular-nums">{liveTickerScore}</strong>
                </span>
              </button>

              {completedMatches.map((m) => {
                const shortId = m.id.replace("demo-match-", "#");
                const isSelected = selectedMatchId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => selectMatch(m.id)}
                    title={`Open full report — ${m.title}: ${m.result ?? "Completed"}`}
                    className={`flex shrink-0 items-center whitespace-nowrap border-r border-r-white/10 px-3 text-[11.5px] transition hover:bg-white/10 hover:text-white ${
                      isSelected ? "bg-white/15 font-semibold text-white" : "text-slate-300"
                    }`}
                  >
                    {m.teamA} vs {m.teamB} {shortId} · {m.result ?? "Done"}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setMatchesDrawerOpen((open) => !open)}
              aria-expanded={matchesDrawerOpen}
              aria-controls="all-matches-dropdown"
              className="flex shrink-0 items-center gap-1 border-l border-white/15 bg-[#1F2937] pl-3 pr-1 text-[10.5px] font-bold uppercase tracking-wider text-slate-200 transition hover:text-white dark:bg-[#0D1117]"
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
              <div className="mx-auto max-w-[1440px] px-4 py-3 sm:px-6">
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

      <main className="mx-auto max-w-[1440px] space-y-2.5 px-4 py-2.5 pb-10 sm:px-5">
        {view === "home" ? (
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
          <StandingsPage
            liveStandings={liveStandings}
            liveSeasonId={liveSeasonId}
            onOpenMatch={(id, tab) => selectMatch(id, tab ?? "report")}
          />
        ) : view === "admin" ? (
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
            onTeamsUpdated={(list) => registerTeamsCatalog(list)}
          />
        ) : view === "archives" ? (
          <ArchivesPage
            allMatches={allMatches}
            loading={loading}
            onOpenMatch={(id, tab) => selectMatch(id, tab)}
          />
        ) : view === "news" ? (
          <NewsPage
            selectedArticleId={selectedArticleId}
            liveIncoming={liveNewsArticles}
            onOpenArticle={(id) => openNews(id)}
            onBackToList={() => openNews(null)}
            onOpenMatch={(matchId, tab) => selectMatch(matchId, tab ?? "report")}
          />
        ) : (
          <>
        {/* Combined Match Hero Scoreboard + Tab Bar Card */}
        <section className="editorial-card overflow-hidden" aria-live="polite">
          <div className="px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1 rounded-none px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ${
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
              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                {activeMatch?.title ??
                  (isArchiveView ? selectedMatchId : "International T20 — Live")}
              </span>
              {activeMatch?.venue && (
                <span className="hidden text-[11.5px] text-slate-500 dark:text-slate-400 xl:inline">
                  · {activeMatch.venue}
                </span>
              )}
              {!isArchiveView && caughtUpCount > 0 && (
                <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  +{caughtUpCount} caught up
                </span>
              )}
              {isArchiveView && (
                <button
                  type="button"
                  onClick={() => selectMatch(MATCH_ID)}
                  className="inline-flex items-center gap-1 border border-[#CBD5E1] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#111827] transition hover:border-[#DC2626] hover:text-[#DC2626] dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC] dark:hover:border-[#EF4444] dark:hover:text-[#EF4444]"
                >
                  <ArrowLeft className="h-3 w-3" aria-hidden="true" />
                  <span>Back to Live</span>
                </button>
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

          <div className="mt-3.5 grid gap-4 lg:grid-cols-[1fr_180px_auto] lg:items-center lg:gap-4">
            {/* Teams & Scores (fixed alignment) */}
            <div className="flex min-w-0 flex-wrap items-center gap-5 sm:gap-7">
              <div className="flex items-center gap-3">
                <TeamFlag team={teamA} size={42} />
                <div className="flex items-baseline gap-2.5">
                  <span className="text-sm font-bold text-slate-600 dark:text-slate-400">{teamA}</span>
                  <span className="min-w-[82px] text-[30px] font-black leading-none tracking-tight tabular-nums text-slate-900 dark:text-white sm:text-[34px]">
                    {teamAScore}
                  </span>
                  <span className="w-[56px] text-sm font-medium tabular-nums text-slate-500 dark:text-slate-400">
                    {teamAOvers}
                  </span>
                </div>
              </div>

              <div className="hidden h-9 w-px bg-slate-200 dark:bg-slate-700 sm:block" />

              <div className="flex items-center gap-3">
                <TeamFlag team={teamB} size={42} />
                <div className="flex items-baseline gap-2.5">
                  <span className="text-sm font-bold text-slate-600 dark:text-slate-400">{teamB}</span>
                  {teamBScore ? (
                    <>
                      <span className="min-w-[82px] text-[30px] font-black leading-none tracking-tight tabular-nums text-slate-900 dark:text-white sm:text-[34px]">
                        {teamBScore}
                      </span>
                      <span className="w-[74px] text-sm font-medium tabular-nums text-slate-500 dark:text-slate-400">
                        {teamBOvers}
                      </span>
                    </>
                  ) : (
                    <span className="min-w-[156px] text-sm font-medium text-slate-400 dark:text-slate-500">
                      Yet to bat
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Middle: Fixed-size Current Ball Result (live) or Final Result (archive) */}
            <div className="flex min-h-11 w-full items-center justify-start border-t border-[#E2E8F0] pt-2.5 dark:border-[#30363D] lg:w-[180px] lg:justify-center lg:border-x lg:border-t-0 lg:px-2 lg:pt-0">
              {isArchiveView ? (
                <span className="text-center text-sm font-black leading-tight text-[#15803D] dark:text-[#10B981]">
                  {activeMatch?.result ?? "Match Complete"}
                </span>
              ) : (
                latestBall && (
                  <span
                    key={latestBall.seq}
                    className={`animate-event-pop whitespace-nowrap text-2xl font-black uppercase tracking-tight sm:text-[26px] ${
                      latestBall.isWicket
                        ? "text-[#B91C1C] dark:text-[#EF4444]"
                        : latestBall.runsOffBat === 6
                          ? "text-[#6D28D9] dark:text-[#8B5CF6]"
                          : latestBall.runsOffBat === 4
                            ? "text-[#1D4ED8] dark:text-[#3B82F6]"
                            : latestBall.extraType !== "none"
                              ? "text-[#92400E] dark:text-[#F59E0B]"
                              : "text-[#475569] dark:text-[#94A3B8]"
                    }`}
                  >
                    {latestBall.isWicket
                      ? "WICKET"
                      : latestBall.extraType === "wide"
                        ? "WIDE"
                        : latestBall.extraType === "noball"
                          ? "NO BALL"
                          : latestBall.extraType === "bye"
                            ? "BYE"
                            : latestBall.extraType === "legbye"
                              ? "LEG BYE"
                              : latestBall.runsOffBat === 6
                                ? "SIX"
                                : latestBall.runsOffBat === 4
                                  ? "FOUR"
                                  : latestBall.runsOffBat === 0
                                    ? "DOT"
                                    : `${latestBall.runsOffBat} ${latestBall.runsOffBat === 1 ? "RUN" : "RUNS"}`}
                  </span>
                )
              )}
            </div>

            {/* Right Metrics (AUS NEED / FINAL / CRR / RRR) */}
            <div className="flex shrink-0 items-center gap-6 border-t border-[#E2E8F0] pt-3 dark:border-[#30363D] lg:border-t-0 lg:pl-3 lg:pt-0">
              {isArchiveView ? (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    MATCH REPORT
                  </p>
                  <p className="text-xl font-black leading-tight tabular-nums text-slate-900 dark:text-white">
                    {oversLimit} ov final
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {activeBalls.length} balls recorded
                  </p>
                </div>
              ) : runsNeeded !== null && ballsLeft !== null ? (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    {teamB} NEED
                  </p>
                  <p className="text-xl font-black leading-tight tabular-nums text-slate-900 dark:text-white">
                    {runsNeeded} runs
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    from {ballsLeft} balls
                    {requiredRate !== null ? ` (RR ${requiredRate.toFixed(2)})` : ""}
                  </p>
                </div>
              ) : (
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    INNINGS {currentInnings}
                  </p>
                  <p className="text-xl font-black leading-tight tabular-nums text-slate-900 dark:text-white">
                    {oversLimit} ov match
                  </p>
                  <p className="text-[11px] tabular-nums text-slate-500 dark:text-slate-400">
                    {inn1 ? `${inn1.fours} fours · ${inn1.sixes} sixes` : "Live ball stream"}
                  </p>
                </div>
              )}

              <div className="h-9 w-px bg-slate-200 dark:bg-slate-700" />

              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">CRR</p>
                <p className="text-base font-black tabular-nums text-slate-900 dark:text-white">
                  {activeCrr.toFixed(2)}
                </p>
              </div>

              {requiredRate !== null && (
                <>
                  <div className="h-9 w-px bg-slate-200 dark:bg-slate-700" />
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
            </div>
          </div>
          </div>

          {/* Seamless Cricbuzz-style scrollable tab strip (same flat box) */}
          <div
            role="tablist"
            aria-label="Match sections"
            onKeyDown={handleTabKeyDown}
            className="flex items-center gap-1 overflow-x-auto border-t border-[#E2E8F0] px-3 dark:border-[#30363D]"
          >
            {TABS.map((tab) => {
              const selected = activeTab === tab.id;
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
          </div>
        </section>

        {isOffline && (
          <div
            role="status"
            className="editorial-card flex items-center gap-2 border-l-[3px] border-[#F59E0B] px-4 py-2 text-xs font-medium text-[#92400E] dark:text-[#FCD34D]"
          >
            <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>You are offline — showing the last saved scorecard.</span>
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
              activeTab === "info" ? (
                <InfoTab
                  match={activeMatch}
                  allMatches={allMatches}
                  stats={activeStats}
                  upcomingFixtures={upcomingFixtures}
                  selectedMatchId={selectedMatchId}
                  onSelectMatch={selectMatch}
                />
              ) : activeTab === "report" ? (
                <PostMatchSummary
                  report={isArchiveView ? archiveReport : (latestCompleted?.report ?? null)}
                  loading={activeLoading}
                  error={isArchiveView ? archiveError : null}
                  isLiveMatch={!isArchiveView}
                />
              ) : activeTab === "squads" ? (
                <SquadsTab stats={activeStats} />
              ) : activeTab === "overs" ? (
                <OversTab balls={activeBalls} stats={activeStats} />
              ) : activeTab === "graphs" ? (
                <GraphsTab stats={activeStats} />
              ) : activeTab === "summary" ? (
                <SummaryTab
                  stats={activeStats}
                  summaries={activeSummaries}
                  loading={activeLoading}
                />
              ) : activeTab === "predict" ? (
                <div className="space-y-2">
                  {isArchiveView && (
                    <div className="editorial-card border-l-2 border-[#DC2626] px-3.5 py-2 text-[11px] font-medium text-[#475569] dark:border-[#EF4444] dark:text-[#94A3B8]">
                      Predictions apply to the live match ({match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}).
                    </div>
                  )}
                  <PredictTab
                    matchId={MATCH_ID}
                    currentInnings={liveCurrentInnings}
                    currentOver={liveCurrentOverNumber}
                    oversLimit={stats?.oversLimit ?? 20}
                    user={user}
                    token={token}
                    predictions={predictions}
                    leaderboard={leaderboard}
                    lastScored={lastScored}
                    onPredicted={(pred) => setPredictions((prev) => [pred, ...prev])}
                    onRequireAuth={() => setAuthModalOpen(true)}
                  />
                </div>
              ) : activeTab === "ranks" ? (
                <LeaderboardTab
                  entries={leaderboard}
                  currentUserId={user?.id}
                  lastScored={lastScored}
                />
              ) : activeTab === "chat" ? (
                <div className="space-y-2">
                  {isArchiveView && (
                    <div className="editorial-card border-l-2 border-[#DC2626] px-3.5 py-2 text-[11px] font-medium text-[#475569] dark:border-[#EF4444] dark:text-[#94A3B8]">
                      Fan chat is connected to the live match ({match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}).
                    </div>
                  )}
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
                </div>
              ) : activeTab === "ask" ? (
                <AskTab
                  matchId={selectedMatchId}
                  user={user}
                  token={token}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              ) : null;

            const matchFinalBanner =
              !isArchiveView &&
              latestCompleted &&
              dismissedCompletedLoop !== latestCompleted.loopCount ? (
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

            return (
              <>
                <div className="hidden lg:block">
                  <LiveCardView
                    key={selectedMatchId}
                    balls={activeBalls}
                    stats={activeStats}
                    loading={activeLoading}
                    isArchive={isArchiveView}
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
                      isArchive={isArchiveView}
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

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
