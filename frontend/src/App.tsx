import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  BarChart3,
  ClipboardList,
  LogOut,
  MessageSquare,
  Moon,
  Search,
  Sparkles,
  Sun,
  Target,
  Trophy,
  UserRound,
  Zap,
} from "lucide-react";
import { api } from "./api/client";
import { AskTab } from "./components/AskTab";
import { AuthModal } from "./components/AuthModal";
import { ChatTab } from "./components/ChatTab";
import { LeaderboardTab } from "./components/LeaderboardTab";
import { LiveCardView } from "./components/LiveCardView";
import { PredictTab } from "./components/PredictTab";
import { SummaryTab } from "./components/SummaryTab";
import { TeamFlag } from "./components/TeamAssets";
import { useMatchSocket } from "./hooks/useMatchSocket";
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchStatsSnapshot,
  MatchSummary,
  PredictionRecord,
  User,
} from "./types";

type TabId = "live" | "summary" | "predict" | "ranks" | "chat" | "ask";

const TABS: Array<{ id: TabId; label: string; icon: typeof BarChart3 }> = [
  { id: "live", label: "Live Card", icon: BarChart3 },
  { id: "summary", label: "Summary", icon: ClipboardList },
  { id: "predict", label: "Predict", icon: Target },
  { id: "ranks", label: "Ranks", icon: Trophy },
  { id: "chat", label: "Chat", icon: MessageSquare },
  { id: "ask", label: "Ask AI", icon: Sparkles },
];

const MATCH_ID = "demo";
const TOKEN_KEY = "krikbuzz:token";

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("live");
  const [match, setMatch] = useState<MatchSummary | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [stats, setStats] = useState<MatchStatsSnapshot | null>(null);
  const [summaries, setSummaries] = useState<InningsSummaryRecord[]>([]);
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

  const statsRefreshTimer = useRef<number | null>(null);

  const refreshStats = useCallback(() => {
    if (statsRefreshTimer.current) window.clearTimeout(statsRefreshTimer.current);
    statsRefreshTimer.current = window.setTimeout(() => {
      api.getStats(MATCH_ID).then(setStats).catch(() => {});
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
      .catch(() => {
        localStorage.removeItem(TOKEN_KEY);
        setToken(null);
        setUser(null);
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
    ])
      .then(([mRes, lbRes, cRes, stRes, sumRes]) => {
        const found = mRes.matches.find((m) => m.id === MATCH_ID) ?? mRes.matches[0] ?? null;
        setMatch(found);
        setLeaderboard(lbRes.leaderboard);
        setMessages(cRes.messages);
        setStats(stRes);
        setSummaries(sumRes.summaries);
      })
      .catch((err) => {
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

  const { status: wsStatus, caughtUpCount } = useMatchSocket({
    matchId: MATCH_ID,
    onBall: (ball) => {
      setBalls((prev) => {
        if (prev.some((b) => b.seq === ball.seq)) return prev;
        const next = [ball, ...prev];
        next.sort((a, b) => b.seq - a.seq);
        return next.slice(0, 120);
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
    },
    onMatchReset: () => {
      refreshStats();
    },
  });

  const teamA = match?.teamA ?? stats?.teamA ?? "IND";
  const teamB = match?.teamB ?? stats?.teamB ?? "AUS";
  const oversLimit = stats?.oversLimit ?? 20;
  const maxBalls = oversLimit * 6;

  const inn1 = stats?.innings.find((i) => i.innings === 1) ?? null;
  const inn2 = stats?.innings.find((i) => i.innings === 2) ?? null;
  const storedInn1 = match?.inningsScores?.find((s) => s.innings === 1) ?? null;
  const storedInn2 = match?.inningsScores?.find((s) => s.innings === 2) ?? null;
  const latestBall = balls[0] ?? null;
  const currentInnings = latestBall?.innings ?? match?.innings ?? 1;
  const currentOverNumber = latestBall?.over ?? 1;

  // Derived chase metrics for Innings 2 (always displays stored both-innings scores!)
  const teamAScore =
    inn1
      ? `${inn1.runs}/${inn1.wickets}`
      : storedInn1?.hasStarted
        ? `${storedInn1.runs}/${storedInn1.wickets}`
        : currentInnings === 1
          ? `${latestBall?.score.runs ?? match?.runs ?? 0}/${latestBall?.score.wickets ?? match?.wickets ?? 0}`
          : "—";
  const teamAOvers =
    inn1
      ? `(${inn1.overs})`
      : storedInn1?.hasStarted
        ? `(${storedInn1.overs})`
        : currentInnings === 1
          ? `(${latestBall?.score.overs ?? match?.overs ?? "0.0"})`
          : "";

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
      : (latestBall?.score.runRate ?? inn1?.runRate ?? storedInn1?.runRate ?? match?.runRate ?? 0);

  const inn1Runs = inn1?.runs ?? (storedInn1?.hasStarted ? storedInn1.runs : null);
  const inn2Runs = inn2?.runs ?? (storedInn2?.hasStarted ? storedInn2.runs : null);
  const inn2LegalBalls = inn2?.legalBalls ?? (storedInn2?.hasStarted ? storedInn2.legalBalls : null);
  const chaseTarget = inn1Runs !== null && inn2Runs !== null ? inn1Runs + 1 : null;
  const runsNeeded =
    chaseTarget !== null && inn2Runs !== null ? Math.max(0, chaseTarget - inn2Runs) : null;
  const ballsLeft = inn2LegalBalls !== null ? Math.max(0, maxBalls - inn2LegalBalls) : null;
  const requiredRate =
    runsNeeded !== null && ballsLeft !== null && ballsLeft > 0
      ? runsNeeded / (ballsLeft / 6)
      : null;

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
      setActiveTab(TABS[(idx + 1) % TABS.length].id);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      setActiveTab(TABS[(idx - 1 + TABS.length) % TABS.length].id);
    }
  };

  const triggerAdminSim = async (payload: Record<string, unknown>) => {
    if (!token) return;
    await api.simulateBall(MATCH_ID, payload, token).catch(() => {});
  };

  return (
    <div className="min-h-screen bg-[#E5E8EC] text-[#111827] dark:bg-[#0D1117] dark:text-[#F8FAFC]">
      {/* Sticky Editorial Navbar — White & Crimson (light) / Graphite & Crimson (dark) */}
      <header className="sticky top-0 z-30 border-b border-[#E2E8F0] bg-[#F4F5F7] dark:border-[#30363D] dark:bg-[#161B22]">
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-6">
          {/* Left: Brand + Match Context */}
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("live")}
              className="flex items-center gap-2 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#EF4444]"
            >
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-sm bg-[#111827] text-white dark:border dark:border-[#30363D] dark:bg-[#21262D]">
                <svg viewBox="0 0 24 24" className="h-4 w-4" aria-hidden="true">
                  <path
                    d="M5 19 L17 7"
                    stroke="currentColor"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                  />
                  <circle cx="17" cy="17" r="2.7" fill="#DC2626" />
                </svg>
              </span>
              <span className="flex items-baseline gap-1">
                <span className="text-[16px] font-black italic tracking-tight text-[#111827] dark:text-[#F8FAFC]">
                  Krikbuzz
                </span>
                <span className="text-[10px] font-extrabold uppercase tracking-widest text-[#DC2626] dark:text-[#EF4444]">
                  Live
                </span>
              </span>
            </button>

            <span className="hidden h-4 w-px bg-slate-200 dark:bg-[#30363D] lg:block" />

            <button
              type="button"
              onClick={() => setActiveTab("live")}
              className="hidden items-center gap-1.5 rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-100 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC] dark:hover:bg-[#30363D] lg:inline-flex"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-[#EF4444]" aria-hidden="true" />
              <span>
                {teamA} vs {teamB}
              </span>
              <span className="text-slate-400 dark:text-[#64748B]">·</span>
              <span className="tabular-nums text-slate-500 dark:text-[#94A3B8]">
                T{oversLimit}
              </span>
            </button>
          </div>

          {/* Right: Status + Theme + Search/Ask + Account */}
          <div className="flex items-center gap-1.5">
            <span
              className={`hidden items-center gap-1.5 rounded-sm border px-2 py-1 text-[10.5px] font-bold uppercase tracking-wide sm:inline-flex ${
                wsStatus === "live"
                  ? "border-[#15803D]/25 bg-[#15803D]/10 text-[#15803D] dark:border-[#10B981]/30 dark:bg-[#10B981]/10 dark:text-[#10B981]"
                  : wsStatus === "offline"
                    ? "border-[#B91C1C]/25 bg-[#B91C1C]/10 text-[#B91C1C] dark:border-[#EF4444]/30 dark:bg-[#EF4444]/10 dark:text-[#EF4444]"
                    : "border-[#92400E]/25 bg-[#92400E]/10 text-[#92400E] dark:border-[#F59E0B]/30 dark:bg-[#F59E0B]/10 dark:text-[#F59E0B]"
              }`}
              title={`WebSocket status: ${wsStatus}`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  wsStatus === "live"
                    ? "bg-[#15803D] dark:bg-[#10B981]"
                    : wsStatus === "offline"
                      ? "bg-[#B91C1C] dark:bg-[#EF4444]"
                      : "bg-[#92400E] dark:bg-[#F59E0B]"
                }`}
              />
              <span>{wsStatus}</span>
            </span>

            <button
              type="button"
              onClick={() => setDarkMode((d) => !d)}
              aria-label={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              title={darkMode ? "Switch to light mode" : "Switch to dark mode"}
              className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC] dark:hover:bg-[#30363D]"
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab("ask")}
              aria-label="Ask AI about the match"
              title="Ask AI"
              className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-700 transition hover:bg-slate-100 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC] dark:hover:bg-[#30363D]"
            >
              <Search className="h-3.5 w-3.5" />
            </button>

            <span className="mx-0.5 hidden h-5 w-px bg-slate-200 dark:bg-[#30363D] sm:block" />

            {user ? (
              <div className="flex items-center gap-1.5">
                <span className="inline-flex h-8 items-center gap-1.5 rounded border border-slate-200 bg-slate-50 pl-1.5 pr-2.5 text-xs font-semibold text-slate-800 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC]">
                  <span className="flex h-5 w-5 items-center justify-center rounded-sm bg-[#21262D] text-[9px] font-bold text-white dark:bg-[#30363D]">
                    {user.name.slice(0, 2).toUpperCase()}
                  </span>
                  <span className="max-w-[90px] truncate">{user.name}</span>
                  {user.role === "admin" && (
                    <span className="rounded-sm bg-[#F59E0B]/15 px-1 py-0.5 text-[9px] font-bold text-[#F59E0B]">
                      ADMIN
                    </span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-8 w-8 items-center justify-center rounded border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#94A3B8] dark:hover:bg-[#30363D] dark:hover:text-[#F8FAFC]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-sm bg-[#DC2626] px-3.5 text-xs font-semibold text-white transition hover:bg-[#B91C1C] dark:bg-[#EF4444] dark:hover:bg-[#DC2626]"
              >
                <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign In</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] space-y-2.5 px-4 py-2.5 pb-10 sm:px-5">
        {/* Combined Match Hero Scoreboard + Tab Bar Card */}
        <section className="editorial-card overflow-hidden" aria-live="polite">
          <div className="px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span
                className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white ${
                  wsStatus === "offline"
                    ? "bg-[#64748B]"
                    : wsStatus === "reconnecting"
                      ? "bg-[#F59E0B] text-slate-950"
                      : "bg-[#EF4444]"
                }`}
              >
                {wsStatus === "live" ? "LIVE" : wsStatus.toUpperCase()}
              </span>
              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                {match?.title ?? "India vs Australia — Live Demo"}
              </span>
              {caughtUpCount > 0 && (
                <span className="rounded bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-800">
                  +{caughtUpCount} caught up
                </span>
              )}
            </div>

            {user?.role === "admin" && (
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

            {/* Middle: Fixed-size Current Ball Result Slot (zero layout shift) */}
            <div className="flex h-10 w-full items-center justify-start lg:w-[180px] lg:justify-center">
              {latestBall && (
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
              )}
            </div>

            {/* Right Metrics (AUS NEED / CRR / RRR) */}
            <div className="flex shrink-0 items-center gap-6 border-t border-slate-100 pt-3 dark:border-slate-800 lg:border-l lg:border-t-0 lg:pl-7 lg:pt-0">
              {runsNeeded !== null && ballsLeft !== null ? (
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

          {/* Attached 6-Tab Segmented Bar */}
          <div
            role="tablist"
            aria-label="Match sections"
            onKeyDown={handleTabKeyDown}
            className="grid grid-cols-6 border-t border-[#E2E8F0] bg-[#EBEEF2] p-1 dark:border-[#30363D] dark:bg-[#0D1117]"
          >
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const selected = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  tabIndex={selected ? 0 : -1}
                  onClick={() => setActiveTab(tab.id)}
                  className={`flex items-center justify-center gap-1.5 rounded-none py-2 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#DC2626] sm:text-[13px] ${
                    selected
                      ? "bg-[#DC2626] text-white dark:bg-[#21262D] dark:text-[#F8FAFC] dark:ring-1 dark:ring-[#30363D]"
                      : "text-[#475569] hover:bg-[#F1F5F9] hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#161B22] dark:hover:text-[#F8FAFC]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {loadError && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700"
          >
            {loadError}
          </div>
        )}

        {/* Active Tab Content:
            - On desktop (lg+), the Live column (Current Players + Ball-by-Ball) stays visible
              and clicking Summary / Predict / Ranks / Chat / Ask AI replaces ONLY the right column.
            - On mobile, the selected tab fills the viewport cleanly. */}
        <div role="tabpanel">
          {(() => {
            const tabPanel =
              activeTab === "summary" ? (
                <SummaryTab stats={stats} summaries={summaries} loading={loading} />
              ) : activeTab === "predict" ? (
                <PredictTab
                  matchId={MATCH_ID}
                  currentInnings={currentInnings}
                  currentOver={currentOverNumber}
                  oversLimit={oversLimit}
                  user={user}
                  token={token}
                  predictions={predictions}
                  onPredicted={(pred) => setPredictions((prev) => [pred, ...prev])}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              ) : activeTab === "ranks" ? (
                <LeaderboardTab
                  entries={leaderboard}
                  currentUserId={user?.id}
                  lastScored={lastScored}
                />
              ) : activeTab === "chat" ? (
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
              ) : activeTab === "ask" ? (
                <AskTab
                  matchId={MATCH_ID}
                  user={user}
                  token={token}
                  onRequireAuth={() => setAuthModalOpen(true)}
                />
              ) : null;

            return (
              <>
                <div className="hidden lg:block">
                  <LiveCardView
                    balls={balls}
                    stats={stats}
                    loading={loading}
                    rightContent={tabPanel ?? undefined}
                  />
                </div>
                <div className="lg:hidden">
                  {activeTab === "live" ? (
                    <LiveCardView balls={balls} stats={stats} loading={loading} />
                  ) : (
                    tabPanel
                  )}
                </div>
              </>
            );
          })()}
        </div>
      </main>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onSuccess={handleAuthSuccess}
      />
    </div>
  );
}
