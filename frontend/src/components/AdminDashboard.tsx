import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Ban,
  CalendarDays,
  CheckCircle2,
  Eye,
  EyeOff,
  FastForward,
  Flag,
  LayoutDashboard,
  MessageSquareWarning,
  Newspaper,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  Shield,
  Shuffle,
  SkipForward,
  Trash2,
  Trophy,
  Users,
  X,
} from "lucide-react";
import { api, ApiError } from "../api/client";
import type {
  InternationalTeam,
  MatchStatus,
  NewsArticle,
  NewsCategory,
  TeamPlayer,
  UpcomingFixture,
  User,
} from "../types";
import { TeamFlag } from "./TeamAssets";

export type AdminSection =
  | "overview"
  | "control"
  | "fixtures"
  | "standings"
  | "teams"
  | "players"
  | "users"
  | "news"
  | "moderation"
  | "health"
  | "settings";

interface AdminDashboardProps {
  user: User | null;
  token: string | null;
  initialSection?: AdminSection;
  onSectionChange?: (section: AdminSection) => void;
  onRequireAuth: () => void;
  onBackHome: () => void;
  onTeamsUpdated?: (teams: InternationalTeam[]) => void;
}

const SIDEBAR_ITEMS: Array<{ id: AdminSection; label: string; icon: typeof LayoutDashboard }> = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "control", label: "Live Match Control", icon: Radio },
  { id: "fixtures", label: "Fixtures", icon: CalendarDays },
  { id: "standings", label: "Standings", icon: Trophy },
  { id: "teams", label: "Teams", icon: Flag },
  { id: "players", label: "Players", icon: Users },
  { id: "users", label: "Users", icon: Shield },
  { id: "news", label: "News", icon: Newspaper },
  { id: "moderation", label: "Chat Moderation", icon: MessageSquareWarning },
  { id: "health", label: "System Health", icon: Activity },
  { id: "settings", label: "Settings", icon: Settings },
];

const STATUS_BADGE: Record<MatchStatus, string> = {
  live: "bg-[#DC2626] text-white",
  paused: "bg-[#92400E] text-white",
  innings_break: "bg-[#1D4ED8] text-white",
  scheduled: "bg-[#334155] text-white",
  upcoming: "bg-[#334155] text-white",
  completed: "bg-[#15803D] text-white",
  abandoned: "bg-[#475569] text-white",
  cancelled: "bg-[#475569] text-white",
};

interface ConfirmState {
  title: string;
  description: string;
  confirmLabel: string;
  requireReason?: boolean;
  defaultReason?: string;
  onConfirm: (reason: string) => Promise<void>;
}

export function AdminDashboard({
  user,
  token,
  initialSection = "overview",
  onSectionChange,
  onRequireAuth,
  onBackHome,
  onTeamsUpdated,
}: AdminDashboardProps) {
  const [section, setSection] = useState<AdminSection>(initialSection);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [confirmReason, setConfirmReason] = useState("");

  // Shared server data
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [fixtures, setFixtures] = useState<UpcomingFixture[]>([]);
  const [schedulingMode, setSchedulingMode] = useState<"auto" | "manual">("auto");
  const [editingFixtureId, setEditingFixtureId] = useState<string | null>(null);
  const [editFxTeamA, setEditFxTeamA] = useState("IND");
  const [editFxTeamB, setEditFxTeamB] = useState("AUS");
  const [editFxVenue, setEditFxVenue] = useState("");
  const [teams, setTeams] = useState<InternationalTeam[]>([]);
  const [usersList, setUsersList] = useState<Array<Record<string, any>>>([]);
  const [newsList, setNewsList] = useState<NewsArticle[]>([]);
  const [chatFilter, setChatFilter] = useState<"all" | "reported" | "hidden">("all");
  const [chatMsgs, setChatMsgs] = useState<Array<Record<string, any>>>([]);
  const [health, setHealth] = useState<Record<string, any> | null>(null);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, any>>>([]);
  const [standingsData, setStandingsData] = useState<{
    season: any;
    seasons: any[];
    standings: any[];
    corrections: any[];
  } | null>(null);
  const [newSeasonName, setNewSeasonName] = useState("");
  const [corrTeam, setCorrTeam] = useState("IND");
  const [corrDelta, setCorrDelta] = useState(2);
  const [corrReason, setCorrReason] = useState("");
  const [predictionsData, setPredictionsData] = useState<{
    leaderboard: any[];
    recent: any[];
  } | null>(null);

  // Control forms
  const [speedInterval, setSpeedInterval] = useState<number>(2500);
  const [simMode, setSimMode] = useState<"auto" | "manual">("auto");
  const [tossWinner, setTossWinner] = useState<string>("");
  const [tossDecision, setTossDecision] = useState<"bat" | "bowl">("bat");

  // Fixture form
  const [fxTeamA, setFxTeamA] = useState("IND");
  const [fxTeamB, setFxTeamB] = useState("ENG");
  const [fxVenue, setFxVenue] = useState("Wankhede Stadium, Mumbai");
  const [fxFormat, setFxFormat] = useState<"T20" | "ODI" | "T10">("T20");
  const [fxOvers, setFxOvers] = useState(20);
  const [fxTime, setFxTime] = useState("");

  // Team / Player editor
  const [selectedTeamCode, setSelectedTeamCode] = useState<string>("IND");
  const [teamDraft, setTeamDraft] = useState<InternationalTeam | null>(null);
  const [isNewTeam, setIsNewTeam] = useState(false);

  // News form
  const [newsHeadline, setNewsHeadline] = useState("");
  const [newsSummary, setNewsSummary] = useState("");
  const [newsBody, setNewsBody] = useState("");
  const [newsCategory, setNewsCategory] = useState<NewsCategory>("team");
  const [newsPriority, setNewsPriority] = useState(2);

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const showToast = useCallback((type: "ok" | "err", text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4000);
  }, []);

  const switchSection = (next: AdminSection) => {
    setSection(next);
    onSectionChange?.(next);
  };

  const loadSectionData = useCallback(
    async (target: AdminSection) => {
      if (!token || user?.role !== "admin") return;
      try {
        if (target === "overview" || target === "control" || target === "settings") {
          const ov = await api.adminOverview(token);
          setOverview(ov);
          const m = ov.match as any;
          if (m) {
            setSimMode(m.simulationMode === "manual" ? "manual" : "auto");
            setSpeedInterval(Number(m.simulationIntervalMs ?? 2500));
            setTossWinner(m.toss?.winner ?? m.teamA ?? "");
            setTossDecision(m.toss?.decision === "bowl" ? "bowl" : "bat");
          }
          if (target === "overview") {
            const p = await api.adminGetPredictions(token).catch(() => null);
            if (p) setPredictionsData(p);
          }
        }
        if (target === "fixtures" || target === "control") {
          const fx = await api.adminGetFixtures(token);
          setFixtures(fx.fixtures);
          if (fx.schedulingMode) setSchedulingMode(fx.schedulingMode);
        }
        if (target === "standings") {
          const st = await api.adminGetStandings(token);
          setStandingsData(st);
        }
        if (target === "teams" || target === "players" || target === "fixtures" || target === "standings") {
          const tm = await api.adminGetTeams(token);
          setTeams(tm.teams);
          onTeamsUpdated?.(tm.teams);
          if (!teamDraft && tm.teams.length > 0) {
            const found = tm.teams.find((t) => t.code === selectedTeamCode) ?? tm.teams[0];
            setTeamDraft(structuredClone(found));
            setSelectedTeamCode(found.code);
          }
        }
        if (target === "users") {
          const u = await api.adminGetUsers(token);
          setUsersList(u.users);
        }
        if (target === "news") {
          const n = await api.adminGetNews(token);
          setNewsList(n.articles);
        }
        if (target === "moderation") {
          const c = await api.adminGetChat(token, chatFilter);
          setChatMsgs(c.messages);
        }
        if (target === "health") {
          const [h, logs] = await Promise.all([
            api.adminGetHealth(token),
            api.adminGetAuditLogs(token, 80),
          ]);
          setHealth(h);
          setAuditLogs(logs.logs);
        }
      } catch (err) {
        showToast("err", err instanceof ApiError ? err.message : "Failed to load admin data");
      }
    },
    [token, user?.role, chatFilter, selectedTeamCode, teamDraft, onTeamsUpdated, showToast],
  );

  useEffect(() => {
    void loadSectionData(section);
    // Refresh live control / health periodically
    if (section === "overview" || section === "control" || section === "health") {
      const id = window.setInterval(() => void loadSectionData(section), 5000);
      return () => window.clearInterval(id);
    }
  }, [section, chatFilter, token, user?.role]); // eslint-disable-line react-hooks/exhaustive-deps

  const runAction = async (fn: () => Promise<void>, successMsg?: string) => {
    setBusy(true);
    try {
      await fn();
      if (successMsg) showToast("ok", successMsg);
      await loadSectionData(section);
    } catch (err) {
      showToast("err", err instanceof ApiError ? err.message : "Action failed");
    } finally {
      setBusy(false);
    }
  };

  // Strict frontend RBAC gate (backend also enforces requireAuth + requireAdmin on every route).
  if (!user || !token) {
    return (
      <section className="editorial-card mx-auto max-w-lg p-8 text-center">
        <Shield className="mx-auto h-9 w-9 text-[#DC2626] dark:text-[#EF4444]" />
        <h1 className="mt-3 text-xl font-black text-[#111827] dark:text-[#F8FAFC]">
          Admin Access Required
        </h1>
        <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8]">
          Sign in with an administrator account to access the Krikbuzz Match Control Centre.
        </p>
        <div className="mt-5 flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={onRequireAuth}
            className="bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
          >
            Sign In as Admin
          </button>
          <button
            type="button"
            onClick={onBackHome}
            className="border border-[#D5DAE0] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
          >
            Back Home
          </button>
        </div>
      </section>
    );
  }

  if (user.role !== "admin") {
    return (
      <section className="editorial-card mx-auto max-w-lg p-8 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-[#DC2626] dark:text-[#EF4444]" />
        <h1 className="mt-3 text-xl font-black text-[#111827] dark:text-[#F8FAFC]">
          403 — Forbidden
        </h1>
        <p className="mt-1.5 text-sm text-[#475569] dark:text-[#94A3B8]">
          Your account (<strong>{user.email}</strong>) has the <strong>fan</strong> role. Only{" "}
          <strong>admin</strong> accounts can access match controls and administrative APIs.
        </p>
        <button
          type="button"
          onClick={onBackHome}
          className="mt-5 border border-[#D5DAE0] bg-white px-4 py-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
        >
          Return to Live Match
        </button>
      </section>
    );
  }

  const match = overview?.match as any;
  const counts = (overview?.counts ?? {}) as Record<string, number>;
  const sim = (overview?.simulator ?? health?.simulator ?? {}) as Record<string, any>;
  const aiStats = (overview?.ai ?? health?.ai ?? {}) as Record<string, any>;
  const wsClients = (overview?.wsClients ?? health?.wsClients ?? {}) as Record<string, number>;
  const status: MatchStatus = (match?.status as MatchStatus) ?? "live";

  const openConfirm = (cfg: ConfirmState) => {
    setConfirmReason(cfg.defaultReason ?? "");
    setConfirm(cfg);
  };

  const handleSelectTeam = (code: string) => {
    setSelectedTeamCode(code);
    setIsNewTeam(false);
    const found = teams.find((t) => t.code === code);
    if (found) setTeamDraft(structuredClone(found));
  };

  const handleStartNewTeam = () => {
    setIsNewTeam(true);
    setSelectedTeamCode("");
    setTeamDraft({
      id: "",
      code: "",
      name: "",
      membership: "associate",
      logoUrl: "",
      colors: { primary: "#1D4ED8", secondary: "#DC2626", jersey: "#1D4ED8", collar: "#1E3A8A" },
      captain: "Player 1",
      wicketkeeper: "Player 2",
      homeVenues: ["International Cricket Ground"],
      players: Array.from({ length: 11 }, (_, i) => ({
        name: `Player ${i + 1}`,
        role: i === 1 ? "wicketkeeper" : i >= 7 ? "bowler" : i >= 5 ? "allrounder" : "batter",
        battingOrder: i + 1,
        batRating: i < 6 ? 1.0 : 0.72,
        bowlRating: i >= 5 ? 0.96 : 0,
        canBowl: i >= 5,
        isCaptain: i === 0,
        isWicketkeeper: i === 1,
      })),
    });
  };

  const handleReorderFixture = (index: number, dir: -1 | 1) => {
    const nextIdx = index + dir;
    if (nextIdx < 0 || nextIdx >= fixtures.length) return;
    const ids = fixtures.map((f) => f.id).filter((id): id is string => Boolean(id));
    if (ids.length !== fixtures.length) return;
    const copy = [...ids];
    const tmp = copy[index];
    copy[index] = copy[nextIdx];
    copy[nextIdx] = tmp;
    void runAction(() => api.adminReorderFixtures(token, copy).then((r) => setFixtures(r.fixtures)), "Fixtures reordered");
  };

  const handleCreateFixture = (e: FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      const res = await api.adminCreateFixture(token, {
        teamA: fxTeamA,
        teamB: fxTeamB,
        venue: fxVenue,
        format: fxFormat,
        oversLimit: fxOvers,
        scheduledAt: fxTime ? new Date(fxTime).toISOString() : null,
      });
      setFixtures(res.fixtures);
      setFxTime("");
    }, "Fixture scheduled");
  };

  const handleCreateNews = (e: FormEvent) => {
    e.preventDefault();
    void runAction(async () => {
      await api.adminCreateNews(token, {
        headline: newsHeadline,
        summary: newsSummary,
        body: newsBody,
        category: newsCategory,
        priority: newsPriority,
      });
      setNewsHeadline("");
      setNewsSummary("");
      setNewsBody("");
    }, "News article published");
  };

  const updateDraftPlayer = (idx: number, patch: Partial<TeamPlayer>) => {
    setTeamDraft((prev) => {
      if (!prev) return prev;
      const players = prev.players.map((p, i) => (i === idx ? { ...p, ...patch } : p));
      return { ...prev, players };
    });
  };

  return (
    <div className="space-y-2.5">
      {/* Header Strip */}
      <div className="editorial-card flex flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center bg-[#DC2626] text-white">
            <Shield className="h-4 w-4" />
          </div>
          <div>
            <h1 className="text-[15px] font-black leading-tight text-[#111827] dark:text-[#F8FAFC]">
              Admin Match Control Centre
            </h1>
            <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
              Signed in as {user.name} ({user.email}) · Role: ADMIN
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${STATUS_BADGE[status]}`}
          >
            {status.replace("_", " ")}
          </span>
          <button
            type="button"
            onClick={() => void loadSectionData(section)}
            className="inline-flex items-center gap-1.5 border border-[#D5DAE0] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#111827] hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#F8FAFC]"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh
          </button>
        </div>
      </div>

      {toast && (
        <div
          role="status"
          className={`flex items-center gap-2 border-l-[3px] px-4 py-2 text-xs font-semibold ${
            toast.type === "ok"
              ? "border-[#15803D] bg-[#F0FDF4] text-[#14532D] dark:border-[#10B981] dark:bg-[#10B981]/10 dark:text-[#6EE7B7]"
              : "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
          }`}
        >
          {toast.type === "ok" ? <CheckCircle2 className="h-4 w-4" /> : <AlertTriangle className="h-4 w-4" />}
          <span>{toast.text}</span>
        </div>
      )}

      {/* Sidebar + Content Grid */}
      <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-[220px_1fr]">
        {/* Sidebar Navigation */}
        <aside className="editorial-card h-fit p-1.5">
          <nav aria-label="Admin sections" className="flex gap-1 overflow-x-auto lg:flex-col">
            {SIDEBAR_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchSection(item.id)}
                  className={`flex shrink-0 items-center gap-2.5 border-l-2 px-3 py-2 text-left text-[12.5px] font-semibold transition ${
                    active
                      ? "border-[#DC2626] bg-[#FEF2F2] text-[#B91C1C] dark:border-[#EF4444] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
                      : "border-transparent text-[#475569] hover:bg-slate-100 hover:text-[#111827] dark:text-[#94A3B8] dark:hover:bg-[#21262D] dark:hover:text-[#F8FAFC]"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{item.label}</span>
                  {item.id === "moderation" && Number(counts.reportedMessages ?? 0) > 0 && (
                    <span className="ml-auto bg-[#DC2626] px-1.5 py-0.5 text-[9.5px] font-bold text-white">
                      {counts.reportedMessages}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Main Admin Content */}
        <div className="min-w-0 space-y-2.5">
          {/* 1. OVERVIEW */}
          {section === "overview" && (
            <>
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                {[
                  { label: "Match Status", value: status.replace("_", " ").toUpperCase(), sub: `${match?.teamA ?? "IND"} vs ${match?.teamB ?? "AUS"} · #${match?.loopCount ?? 1}` },
                  { label: "WS Clients", value: String(wsClients.total ?? 0), sub: `${wsClients.demo ?? 0} on live match` },
                  { label: "Registered Users", value: String(counts.users ?? 0), sub: `${counts.bannedUsers ?? 0} suspended` },
                  { label: "Completed Matches", value: String(counts.completedMatches ?? 0), sub: `${counts.upcomingFixtures ?? 0} queued` },
                  { label: "International Teams", value: String(counts.teams ?? 20), sub: "Full + Associate" },
                  { label: "Predictions Logged", value: String(counts.totalPredictions ?? 0), sub: "Immutable scoring" },
                  { label: "News Articles", value: String(counts.newsArticles ?? 0), sub: "Event-driven + editorial" },
                  { label: "Reported Messages", value: String(counts.reportedMessages ?? 0), sub: "Pending review" },
                ].map((kpi) => (
                  <div key={kpi.label} className="editorial-card p-3.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B] dark:text-[#94A3B8]">
                      {kpi.label}
                    </p>
                    <p className="mt-1 text-xl font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                      {kpi.value}
                    </p>
                    <p className="mt-0.5 text-[11px] text-[#64748B] dark:text-[#94A3B8]">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-2">
                <section className="editorial-card p-4">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2 dark:border-[#30363D]">
                    <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      Live Simulator Snapshot
                    </h2>
                    <button
                      type="button"
                      onClick={() => switchSection("control")}
                      className="text-[11px] font-bold text-[#DC2626] hover:underline dark:text-[#EF4444]"
                    >
                      Open Controls →
                    </button>
                  </div>
                  <dl className="mt-3 grid grid-cols-2 gap-y-2.5 text-xs">
                    <dt className="text-[#64748B] dark:text-[#94A3B8]">Mode</dt>
                    <dd className="font-bold uppercase text-[#111827] dark:text-[#F8FAFC]">
                      {sim.mode ?? "auto"}
                    </dd>
                    <dt className="text-[#64748B] dark:text-[#94A3B8]">Interval</dt>
                    <dd className="font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                      {sim.intervalMs ?? 2500} ms / ball
                    </dd>
                    <dt className="text-[#64748B] dark:text-[#94A3B8]">Current Seq</dt>
                    <dd className="font-bold tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                      #{match?.lastSeq ?? 0}
                    </dd>
                    <dt className="text-[#64748B] dark:text-[#94A3B8]">AI Provider</dt>
                    <dd className="font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {aiStats.configured ? `${aiStats.activeProvider} (${aiStats.successCount} ok / ${aiStats.failureCount} fail)` : "Deterministic fallback"}
                    </dd>
                  </dl>
                </section>

                <section className="editorial-card p-4">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2 dark:border-[#30363D]">
                    <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      Top Predictors (Live)
                    </h2>
                    <span className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">Read-only</span>
                  </div>
                  {(predictionsData?.leaderboard ?? []).length === 0 ? (
                    <p className="py-6 text-center text-xs text-[#64748B] dark:text-[#94A3B8]">
                      No scored predictions yet in this match cycle.
                    </p>
                  ) : (
                    <table className="mt-2 w-full text-left text-xs">
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                        {(predictionsData?.leaderboard ?? []).slice(0, 5).map((e: any) => (
                          <tr key={e.userId}>
                            <td className="w-8 py-2 font-black text-[#64748B]">#{e.rank}</td>
                            <td className="py-2 font-semibold text-[#111827] dark:text-[#F8FAFC]">{e.name}</td>
                            <td className="py-2 text-right font-black tabular-nums text-[#111827] dark:text-[#F8FAFC]">
                              {e.totalPoints} pts
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </section>
              </div>

              <section className="editorial-card overflow-hidden">
                <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                    Recent Administrative Audit Logs
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
                        <th className="px-4 py-2">Time</th>
                        <th className="px-3 py-2">Admin</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-4 py-2">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                      {(overview?.recentAuditLogs ?? []).length === 0 ? (
                        <tr>
                          <td colSpan={4} className="px-4 py-5 text-center text-[#64748B]">
                            No administrative actions recorded yet.
                          </td>
                        </tr>
                      ) : (
                        (overview?.recentAuditLogs ?? []).map((log: any) => (
                          <tr key={log.id}>
                            <td className="px-4 py-2 tabular-nums text-[#64748B]">
                              {new Date(log.createdAt).toLocaleTimeString()}
                            </td>
                            <td className="px-3 py-2 font-medium text-[#111827] dark:text-[#F8FAFC]">
                              {log.adminEmail}
                            </td>
                            <td className="px-3 py-2 font-bold text-[#DC2626] dark:text-[#EF4444]">
                              {log.action}
                            </td>
                            <td className="px-4 py-2 text-[#475569] dark:text-[#94A3B8]">
                              {log.targetType} {log.targetId ? `(${String(log.targetId).slice(0, 12)})` : ""}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </>
          )}

          {/* 2. LIVE MATCH CONTROL */}
          {section === "control" && (
            <div className="space-y-2.5">
              <section className="editorial-card p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3 dark:border-[#30363D]">
                  <div className="flex items-center gap-2.5">
                    {match && <TeamFlag team={match.teamA} size={22} />}
                    <span className="text-base font-black text-[#111827] dark:text-[#F8FAFC]">
                      {match?.teamA ?? "IND"} vs {match?.teamB ?? "AUS"}
                    </span>
                    {match && <TeamFlag team={match.teamB} size={22} />}
                    <span className="text-xs font-semibold tabular-nums text-[#64748B] dark:text-[#94A3B8]">
                      · {match?.runs ?? 0}/{match?.wickets ?? 0} ({match?.overs ?? "0.0"}) · Inn {match?.innings ?? 1} · Seq #{match?.lastSeq ?? 0}
                    </span>
                  </div>
                  <span className={`px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider ${STATUS_BADGE[status]}`}>
                    {status.replace("_", " ")}
                  </span>
                </div>

                {/* Primary Live Control Buttons */}
                <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={busy || status === "live"}
                    onClick={() => void runAction(() => api.adminMatchStart(token).then(() => {}), "Match set to LIVE")}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#15803D] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#166534] disabled:opacity-45"
                  >
                    <Play className="h-3.5 w-3.5" /> Start Match
                  </button>
                  <button
                    type="button"
                    disabled={busy || status === "paused"}
                    onClick={() =>
                      void runAction(
                        () => api.adminMatchPause(token, "Match temporarily paused").then(() => {}),
                        "Match paused — fans notified live",
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 bg-[#92400E] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#78350F] disabled:opacity-45"
                  >
                    <Pause className="h-3.5 w-3.5" /> Pause Match
                  </button>
                  <button
                    type="button"
                    disabled={busy || status === "live"}
                    onClick={() => void runAction(() => api.adminMatchResume(token).then(() => {}), "Match resumed")}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#DC2626] px-3 py-2.5 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-45"
                  >
                    <FastForward className="h-3.5 w-3.5" /> Resume Match
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        async () => {
                          const r = await api.adminMatchNextBall(token);
                          showToast("ok", `Generated ball #${r.ball.seq} (${r.ball.over}.${r.ball.ballInOver})`);
                        },
                      )
                    }
                    className="inline-flex items-center justify-center gap-1.5 border border-[#D5DAE0] bg-white px-3 py-2.5 text-xs font-bold text-[#111827] hover:bg-slate-50 disabled:opacity-45 dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
                  >
                    <SkipForward className="h-3.5 w-3.5" /> Next Ball
                  </button>
                </div>

                {/* Disruptive Actions (require confirmation) */}
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(() => api.adminMatchInningsBreak(token).then(() => {}), "Innings Break status set")
                    }
                    className="border border-[#D5DAE0] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 disabled:opacity-45 dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
                  >
                    Innings Break
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      openConfirm({
                        title: "End / Abandon Current Match",
                        description: "This archives the active match as Abandoned and stops deliveries immediately.",
                        confirmLabel: "Abandon Match",
                        requireReason: true,
                        defaultReason: "Rain interruption / abandoned by officials",
                        onConfirm: async (reason) => {
                          await runAction(() => api.adminMatchEnd(token, reason).then(() => {}), "Match abandoned & archived");
                        },
                      })
                    }
                    className="border border-[#DC2626] bg-white px-3 py-2 text-xs font-bold text-[#DC2626] hover:bg-[#FEF2F2] dark:border-[#EF4444] dark:bg-transparent dark:text-[#FCA5A5] dark:hover:bg-[#EF4444]/10"
                  >
                    End Match
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      openConfirm({
                        title: "Restart Match Cycle",
                        description: "Archives the current cycle and starts a fresh cycle with the same two teams. Global sequence numbers never reset.",
                        confirmLabel: "Restart Match",
                        onConfirm: async (reason) => {
                          await runAction(() => api.adminMatchRestart(token, reason).then(() => {}), "Fresh match cycle started");
                        },
                      })
                    }
                    className="inline-flex items-center justify-center gap-1.5 border border-[#D5DAE0] bg-white px-3 py-2 text-xs font-semibold text-[#111827] hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restart Match
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      openConfirm({
                        title: "Advance to Next Scheduled Fixture",
                        description: "Archives the current match and immediately starts the next scheduled fixture in the queue.",
                        confirmLabel: "Start Next Match",
                        onConfirm: async (reason) => {
                          await runAction(() => api.adminMatchNextMatch(token, reason).then(() => {}), "Rotated to next scheduled fixture");
                        },
                      })
                    }
                    className="bg-[#111827] px-3 py-2 text-xs font-bold text-white hover:bg-[#1F2937] dark:bg-[#F8FAFC] dark:text-[#0D1117]"
                  >
                    Next Match →
                  </button>
                </div>
              </section>

              {/* Simulation Mode & Speed */}
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                <section className="editorial-card p-4">
                  <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                    Simulation Mode & Speed
                  </h2>
                  <div className="mt-3 flex gap-2">
                    {(["auto", "manual"] as const).map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setSimMode(m)}
                        className={`flex-1 border py-2 text-xs font-bold uppercase tracking-wide ${
                          simMode === m
                            ? "border-[#DC2626] bg-[#DC2626] text-white"
                            : "border-[#D5DAE0] bg-white text-[#475569] dark:border-[#30363D] dark:bg-[#21262D] dark:text-[#CBD5E1]"
                        }`}
                      >
                        {m === "auto" ? "Automatic Mode" : "Manual Mode"}
                      </button>
                    ))}
                  </div>
                  <label className="mt-3 block text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                    Delivery interval: <span className="font-black tabular-nums">{speedInterval} ms</span>
                  </label>
                  <input
                    type="range"
                    min={500}
                    max={10000}
                    step={250}
                    value={speedInterval}
                    onChange={(e) => setSpeedInterval(Number(e.target.value))}
                    className="mt-1.5 w-full accent-[#DC2626]"
                  />
                  <div className="mt-1 flex justify-between text-[10px] text-[#64748B]">
                    <span>0.5s (Fast)</span>
                    <span>2.5s (Default)</span>
                    <span>10s (Slow)</span>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void runAction(
                        () => api.adminMatchSpeed(token, { mode: simMode, intervalMs: speedInterval }).then(() => {}),
                        `Saved ${simMode.toUpperCase()} mode @ ${speedInterval}ms`,
                      )
                    }
                    className="mt-3 inline-flex w-full items-center justify-center gap-1.5 bg-[#DC2626] py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
                  >
                    <Save className="h-3.5 w-3.5" /> Apply Simulation Settings
                  </button>
                </section>

                {/* Toss Configuration */}
                <section className="editorial-card p-4">
                  <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                    Configure Match Toss
                  </h2>
                  <p className="mt-2 text-xs text-[#64748B] dark:text-[#94A3B8]">
                    Current: {match?.toss?.summary ?? "Not recorded"}
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1]">
                        Toss Winner
                      </label>
                      <select
                        value={tossWinner}
                        onChange={(e) => setTossWinner(e.target.value)}
                        className="w-full border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      >
                        {match?.teamA && <option value={match.teamA}>{match.teamA}</option>}
                        {match?.teamB && <option value={match.teamB}>{match.teamB}</option>}
                      </select>
                    </div>
                    <div>
                      <label className="mb-1 block text-[11px] font-semibold text-[#475569] dark:text-[#CBD5E1]">
                        Decision
                      </label>
                      <select
                        value={tossDecision}
                        onChange={(e) => setTossDecision(e.target.value as "bat" | "bowl")}
                        className="w-full border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      >
                        <option value="bat">Bat first</option>
                        <option value="bowl">Bowl first</option>
                      </select>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !tossWinner}
                    onClick={() =>
                      void runAction(
                        () => api.adminConfigureToss(token, tossWinner, tossDecision).then(() => {}),
                        "Toss updated",
                      )
                    }
                    className="mt-3 w-full border border-[#111827] bg-[#111827] py-2 text-xs font-bold text-white hover:bg-[#1F2937] dark:border-[#F8FAFC] dark:bg-[#F8FAFC] dark:text-[#0D1117]"
                  >
                    Save Toss Result
                  </button>
                </section>
              </div>
            </div>
          )}

          {/* 3. FIXTURES */}
          {section === "fixtures" && (
            <div className="space-y-2.5">
              <form onSubmit={handleCreateFixture} className="editorial-card p-4">
                <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                  Schedule New Fixture
                </h2>
                <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  <select
                    value={fxTeamA}
                    onChange={(e) => setFxTeamA(e.target.value)}
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  >
                    {teams.map((t) => (
                      <option key={t.code} value={t.code}>{t.code} — {t.name}</option>
                    ))}
                  </select>
                  <select
                    value={fxTeamB}
                    onChange={(e) => setFxTeamB(e.target.value)}
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  >
                    {teams.map((t) => (
                      <option key={t.code} value={t.code}>{t.code} — {t.name}</option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    value={fxVenue}
                    onChange={(e) => setFxVenue(e.target.value)}
                    placeholder="Venue"
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  />
                  <select
                    value={fxFormat}
                    onChange={(e) => {
                      const f = e.target.value as "T20" | "ODI" | "T10";
                      setFxFormat(f);
                      setFxOvers(f === "ODI" ? 50 : f === "T10" ? 10 : 20);
                    }}
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  >
                    <option value="T20">T20 (20 ov)</option>
                    <option value="T10">T10 (10 ov)</option>
                    <option value="ODI">ODI (50 ov)</option>
                  </select>
                  <input
                    type="datetime-local"
                    value={fxTime}
                    onChange={(e) => setFxTime(e.target.value)}
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={busy || fxTeamA === fxTeamB}
                    className="inline-flex items-center justify-center gap-1.5 bg-[#DC2626] px-3 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-45"
                  >
                    <Plus className="h-3.5 w-3.5" /> Add Fixture
                  </button>
                </div>
              </form>

              <section className="editorial-card overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      Upcoming Rotation Queue ({fixtures.length})
                    </h2>
                    <span className="text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:text-[#94A3B8]">
                      · Target: 5 balanced fixtures from enabled pool
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="flex border border-[#D5DAE0] dark:border-[#30363D]">
                      {(["auto", "manual"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(
                              () => api.adminSetSchedulingMode(token, mode).then((r) => setSchedulingMode(r.schedulingMode)),
                              `Fixture scheduling set to ${mode.toUpperCase()}`,
                            )
                          }
                          className={`px-2.5 py-1 text-[10.5px] font-bold uppercase ${
                            schedulingMode === mode
                              ? "bg-[#DC2626] text-white"
                              : "bg-white text-[#475569] hover:bg-slate-50 dark:bg-[#21262D] dark:text-[#CBD5E1]"
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        openConfirm({
                          title: "Shuffle Next 5 Upcoming Fixtures?",
                          description: "Replaces scheduled upcoming fixtures with a fresh balanced draw from enabled teams (avoiding repeat matchups and balancing play counts).",
                          confirmLabel: "Shuffle Queue",
                          onConfirm: async () => {
                            await runAction(
                              () => api.adminShuffleFixtures(token).then((r) => setFixtures(r.fixtures)),
                              "Shuffled next 5 balanced fixtures",
                            );
                          },
                        })
                      }
                      className="inline-flex items-center gap-1.5 bg-[#111827] px-2.5 py-1 text-[11px] font-bold text-white hover:bg-[#1F2937] disabled:opacity-45 dark:bg-[#F8FAFC] dark:text-[#0D1117]"
                    >
                      <Shuffle className="h-3 w-3" /> Shuffle Next 5
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase tracking-wide text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
                        <th className="px-4 py-2">#</th>
                        <th className="px-3 py-2">Fixture</th>
                        <th className="px-3 py-2">Format</th>
                        <th className="px-3 py-2">Venue</th>
                        <th className="px-3 py-2">Status</th>
                        <th className="px-4 py-2 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                      {fixtures.map((f, idx) => {
                        const isEditing = editingFixtureId === f.id;
                        return (
                        <tr key={f.id ?? `${f.teamA}-${f.teamB}-${idx}`}>
                          <td className="px-4 py-2.5 font-black tabular-nums text-[#64748B]">{f.position}</td>
                          <td className="px-3 py-2.5">
                            {isEditing ? (
                              <div className="flex items-center gap-1">
                                <select
                                  value={editFxTeamA}
                                  onChange={(e) => setEditFxTeamA(e.target.value)}
                                  className="border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                                >
                                  {teams.map((t) => (
                                    <option key={t.code} value={t.code}>{t.code}</option>
                                  ))}
                                </select>
                                <span>vs</span>
                                <select
                                  value={editFxTeamB}
                                  onChange={(e) => setEditFxTeamB(e.target.value)}
                                  className="border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                                >
                                  {teams.map((t) => (
                                    <option key={t.code} value={t.code}>{t.code}</option>
                                  ))}
                                </select>
                              </div>
                            ) : (
                              <div className="flex items-center gap-2 font-bold text-[#111827] dark:text-[#F8FAFC]">
                                <TeamFlag team={f.teamA} size={16} />
                                <span>{f.teamA}</span>
                                <span className="text-[#64748B]">vs</span>
                                <TeamFlag team={f.teamB} size={16} />
                                <span>{f.teamB}</span>
                              </div>
                            )}
                          </td>
                          <td className="px-3 py-2.5 font-medium text-[#475569] dark:text-[#CBD5E1]">
                            {f.format ?? "T20"} ({f.oversLimit ?? 20})
                          </td>
                          <td className="px-3 py-2.5 text-[#475569] dark:text-[#94A3B8]">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editFxVenue}
                                onChange={(e) => setEditFxVenue(e.target.value)}
                                className="w-full min-w-[160px] border border-[#D5DAE0] bg-white px-2 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            ) : (
                              f.venue
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold uppercase ${
                                f.status === "cancelled"
                                  ? "bg-[#475569] text-white"
                                  : "bg-[#15803D] text-white"
                              }`}
                            >
                              {f.status ?? "scheduled"}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <div className="inline-flex items-center gap-1">
                              {isEditing && f.id ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={busy || editFxTeamA === editFxTeamB}
                                    onClick={() =>
                                      void runAction(async () => {
                                        const r = await api.adminUpdateFixture(token, f.id!, {
                                          teamA: editFxTeamA,
                                          teamB: editFxTeamB,
                                          venue: editFxVenue,
                                        });
                                        setFixtures(r.fixtures);
                                        setEditingFixtureId(null);
                                      }, "Fixture overridden")
                                    }
                                    className="bg-[#15803D] px-2 py-1 text-[10px] font-bold text-white"
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingFixtureId(null)}
                                    className="border border-[#D5DAE0] px-2 py-1 text-[10px] font-semibold dark:border-[#30363D]"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleReorderFixture(idx, -1)}
                                    title="Move up"
                                    className="border border-[#D5DAE0] p-1 hover:bg-slate-100 disabled:opacity-35 dark:border-[#30363D] dark:hover:bg-[#21262D]"
                                  >
                                    <ArrowUp className="h-3 w-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === fixtures.length - 1}
                                    onClick={() => handleReorderFixture(idx, 1)}
                                    title="Move down"
                                    className="border border-[#D5DAE0] p-1 hover:bg-slate-100 disabled:opacity-35 dark:border-[#30363D] dark:hover:bg-[#21262D]"
                                  >
                                    <ArrowDown className="h-3 w-3" />
                                  </button>
                                  {f.id && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingFixtureId(f.id!);
                                        setEditFxTeamA(f.teamA);
                                        setEditFxTeamB(f.teamB);
                                        setEditFxVenue(f.venue);
                                      }}
                                      className="border border-[#D5DAE0] px-2 py-1 text-[10px] font-semibold hover:bg-slate-100 dark:border-[#30363D] dark:hover:bg-[#21262D]"
                                    >
                                      Override
                                    </button>
                                  )}
                                  {f.id && f.status !== "cancelled" && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        openConfirm({
                                          title: `Cancel ${f.teamA} vs ${f.teamB}?`,
                                          description: "The match will be marked cancelled and skipped by automatic rotation.",
                                          confirmLabel: "Cancel Fixture",
                                          onConfirm: async () => {
                                            await runAction(
                                              () => api.adminCancelFixture(token, f.id!).then((r) => setFixtures(r.fixtures)),
                                              "Fixture cancelled",
                                            );
                                          },
                                        })
                                      }
                                      className="border border-[#DC2626] px-2 py-1 text-[10px] font-bold text-[#DC2626] hover:bg-[#FEF2F2] dark:border-[#EF4444] dark:text-[#FCA5A5]"
                                    >
                                      Cancel
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* STANDINGS & SEASONS */}
          {section === "standings" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-1 gap-2.5 md:grid-cols-2">
                <section className="editorial-card p-4">
                  <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                    Create New Season (Archives Current)
                  </h2>
                  <p className="mt-2 text-xs text-[#64748B]">
                    Active: <strong>{standingsData?.season?.name ?? "Season 1"}</strong> ({standingsData?.seasons?.length ?? 1} total seasons)
                  </p>
                  <div className="mt-3 flex gap-2">
                    <input
                      type="text"
                      value={newSeasonName}
                      onChange={(e) => setNewSeasonName(e.target.value)}
                      placeholder="e.g. Season 2"
                      className="flex-1 border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || newSeasonName.trim().length < 2}
                      onClick={() =>
                        openConfirm({
                          title: `Start "${newSeasonName.trim()}"?`,
                          description: "Archives the current season standings permanently and starts fresh 0-point standings for all teams.",
                          confirmLabel: "Archive & Start",
                          onConfirm: async () => {
                            await runAction(async () => {
                              await api.adminCreateSeason(token, newSeasonName.trim());
                              setNewSeasonName("");
                            }, "New season created & previous archived");
                          },
                        })
                      }
                      className="bg-[#DC2626] px-3 py-2 text-xs font-bold text-white hover:bg-[#B91C1C] disabled:opacity-45"
                    >
                      Start Season
                    </button>
                  </div>
                </section>

                <section className="editorial-card p-4">
                  <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                    Audited Points Correction
                  </h2>
                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    <select
                      value={corrTeam}
                      onChange={(e) => setCorrTeam(e.target.value)}
                      className="border border-[#D5DAE0] bg-white px-2 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                    >
                      {teams.map((t) => (
                        <option key={t.code} value={t.code}>{t.code}</option>
                      ))}
                    </select>
                    <input
                      type="number"
                      min={-20}
                      max={20}
                      value={corrDelta}
                      onChange={(e) => setCorrDelta(Number(e.target.value))}
                      className="border border-[#D5DAE0] bg-white px-2 py-2 text-xs tabular-nums dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                    />
                    <button
                      type="button"
                      disabled={busy || corrReason.trim().length < 4}
                      onClick={() =>
                        openConfirm({
                          title: `Apply ${corrDelta >= 0 ? `+${corrDelta}` : corrDelta} pts to ${corrTeam}?`,
                          description: `Logged permanently in standings_corrections and audit logs. Reason: "${corrReason.trim()}"`,
                          confirmLabel: "Apply Correction",
                          onConfirm: async () => {
                            await runAction(async () => {
                              await api.adminCorrectStandings(token, {
                                teamCode: corrTeam,
                                pointsDelta: corrDelta,
                                reason: corrReason.trim(),
                              });
                              setCorrReason("");
                            }, "Audited points correction applied");
                          },
                        })
                      }
                      className="bg-[#111827] px-2 py-2 text-xs font-bold text-white disabled:opacity-45 dark:bg-[#F8FAFC] dark:text-[#0D1117]"
                    >
                      Apply
                    </button>
                  </div>
                  <input
                    type="text"
                    value={corrReason}
                    onChange={(e) => setCorrReason(e.target.value)}
                    placeholder="Mandatory audit reason (e.g. Slow over-rate penalty)"
                    className="mt-2 w-full border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  />
                </section>
              </div>

              <section className="editorial-card overflow-hidden">
                <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                    Current Standings ({standingsData?.season?.name ?? "Season 1"})
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10px] font-semibold uppercase text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50">
                        <th className="px-3 py-2">#</th>
                        <th className="px-2 py-2">Team</th>
                        <th className="px-2 py-2 text-right">M</th>
                        <th className="px-2 py-2 text-right">W</th>
                        <th className="px-2 py-2 text-right">L</th>
                        <th className="px-2 py-2 text-right">Pts</th>
                        <th className="px-3 py-2 text-right">NRR</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                      {(standingsData?.standings ?? []).map((r: any) => (
                        <tr key={r.teamCode}>
                          <td className="px-3 py-2 font-black tabular-nums">{r.rank}</td>
                          <td className="px-2 py-2">
                            <div className="flex items-center gap-2 font-bold">
                              <TeamFlag team={r.teamCode} size={16} />
                              <span>{r.teamName}</span>
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right tabular-nums">{r.played}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-[#15803D]">{r.won}</td>
                          <td className="px-2 py-2 text-right tabular-nums text-[#DC2626]">{r.lost}</td>
                          <td className="px-2 py-2 text-right font-black tabular-nums">{r.points}</td>
                          <td className="px-3 py-2 text-right font-semibold tabular-nums">
                            {`${r.nrr >= 0 ? "+" : ""}${Number(r.nrr).toFixed(3)}`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* 4. TEAMS & 5. PLAYERS */}
          {(section === "teams" || section === "players") && (
            <div className="grid grid-cols-1 gap-2.5 xl:grid-cols-[240px_1fr]">
              <section className="editorial-card overflow-hidden">
                <div className="flex items-center justify-between border-b border-[#E2E8F0] px-3 py-2.5 dark:border-[#30363D]">
                  <div>
                    <h2 className="text-xs font-bold uppercase tracking-wide text-[#111827] dark:text-[#F8FAFC]">
                      Teams ({teams.filter((t) => t.enabled !== false).length}/{teams.length} enabled)
                    </h2>
                  </div>
                  {section === "teams" && (
                    <button
                      type="button"
                      onClick={handleStartNewTeam}
                      className="bg-[#DC2626] px-2 py-0.5 text-[10px] font-bold text-white"
                    >
                      + New
                    </button>
                  )}
                </div>
                <div className="max-h-[520px] divide-y divide-[#E2E8F0] overflow-y-auto dark:divide-[#30363D]">
                  {teams.map((t) => (
                    <button
                      key={t.code}
                      type="button"
                      onClick={() => handleSelectTeam(t.code)}
                      className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-xs ${
                        !isNewTeam && selectedTeamCode === t.code
                          ? "border-l-2 border-[#DC2626] bg-[#FEF2F2] font-bold text-[#B91C1C] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]"
                          : "text-[#111827] hover:bg-slate-50 dark:text-[#F8FAFC] dark:hover:bg-[#21262D]"
                      } ${t.enabled === false ? "opacity-55" : ""}`}
                    >
                      <TeamFlag team={t.code} size={18} />
                      <span className="truncate">{t.name}</span>
                      <span className="ml-auto flex items-center gap-1.5 text-[10px] font-semibold">
                        {t.enabled === false && (
                          <span className="bg-[#475569] px-1 py-0.5 text-[9px] font-bold uppercase text-white">
                            Off
                          </span>
                        )}
                        <span className="text-[#64748B]">{t.code}</span>
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              {teamDraft && section === "teams" && (
                <section className="editorial-card p-4">
                  <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-2 dark:border-[#30363D]">
                    <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {isNewTeam ? "Add International Team" : `Edit ${teamDraft.name} (${teamDraft.code})`}
                    </h2>
                    {!isNewTeam && (
                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              const nextEnabled = teamDraft.enabled === false;
                              const r = await api.adminToggleTeamEnabled(token, teamDraft.code, nextEnabled);
                              setTeams(r.teams);
                              onTeamsUpdated?.(r.teams);
                              setTeamDraft(structuredClone(r.team));
                            }, `${teamDraft.code} ${teamDraft.enabled === false ? "enabled" : "disabled"} in rotation pool`)
                          }
                          className={`px-2.5 py-1 text-[10.5px] font-bold uppercase ${
                            teamDraft.enabled === false
                              ? "bg-[#15803D] text-white"
                              : "border border-[#475569] text-[#475569] hover:bg-slate-100 dark:text-[#CBD5E1]"
                          }`}
                        >
                          {teamDraft.enabled === false ? "Enable Team" : "Disable Team"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openConfirm({
                              title: `Reset / Delete ${teamDraft.code}?`,
                              description: "Default ICC teams reset to built-in roster. Custom teams are removed.",
                              confirmLabel: "Confirm",
                              onConfirm: async () => {
                                await runAction(async () => {
                                  const r = await api.adminDeleteTeam(token, teamDraft.code);
                                  setTeams(r.teams);
                                  onTeamsUpdated?.(r.teams);
                                  if (r.teams[0]) setTeamDraft(structuredClone(r.teams[0]));
                                }, "Team updated");
                              },
                            })
                          }
                          className="text-[11px] font-bold text-[#DC2626] hover:underline"
                        >
                          Reset / Delete
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Team Code
                      <input
                        type="text"
                        disabled={!isNewTeam}
                        value={teamDraft.code}
                        onChange={(e) => setTeamDraft({ ...teamDraft, code: e.target.value.toUpperCase() })}
                        className="mt-1 w-full border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs disabled:opacity-60 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Team Name
                      <input
                        type="text"
                        value={teamDraft.name}
                        onChange={(e) => setTeamDraft({ ...teamDraft, name: e.target.value })}
                        className="mt-1 w-full border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Membership
                      <select
                        value={teamDraft.membership}
                        onChange={(e) => setTeamDraft({ ...teamDraft, membership: e.target.value as "full" | "associate" })}
                        className="mt-1 w-full border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      >
                        <option value="full">ICC Full Member</option>
                        <option value="associate">Associate Member</option>
                      </select>
                    </label>
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Logo URL (optional)
                      <input
                        type="text"
                        value={teamDraft.logoUrl ?? ""}
                        onChange={(e) => setTeamDraft({ ...teamDraft, logoUrl: e.target.value || null })}
                        placeholder="https://..."
                        className="mt-1 w-full border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Primary Color
                      <input
                        type="color"
                        value={teamDraft.colors.primary}
                        onChange={(e) => setTeamDraft({ ...teamDraft, colors: { ...teamDraft.colors, primary: e.target.value } })}
                        className="mt-1 block h-8 w-full border border-[#D5DAE0] bg-white dark:border-[#30363D]"
                      />
                    </label>
                    <label className="text-xs font-semibold text-[#475569] dark:text-[#CBD5E1]">
                      Home Venues (comma separated)
                      <input
                        type="text"
                        value={teamDraft.homeVenues.join(", ")}
                        onChange={(e) =>
                          setTeamDraft({
                            ...teamDraft,
                            homeVenues: e.target.value.split(",").map((s) => s.trim()).filter(Boolean),
                          })
                        }
                        className="mt-1 w-full border border-[#D5DAE0] bg-white px-2.5 py-1.5 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                      />
                    </label>
                  </div>
                  <button
                    type="button"
                    disabled={busy || !teamDraft.code || !teamDraft.name}
                    onClick={() =>
                      void runAction(async () => {
                        const r = await api.adminSaveTeam(token, teamDraft.code, teamDraft as unknown as Record<string, unknown>, isNewTeam);
                        setSelectedTeamCode(r.team.code);
                        setIsNewTeam(false);
                        setTeamDraft(structuredClone(r.team));
                      }, `Saved team ${teamDraft.code}`)
                    }
                    className="mt-4 inline-flex items-center gap-1.5 bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
                  >
                    <Save className="h-3.5 w-3.5" /> Save Team
                  </button>
                </section>
              )}

              {teamDraft && section === "players" && (
                <section className="editorial-card overflow-hidden">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                    <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                      {teamDraft.name} Squad & Playing XI
                    </h2>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setTeamDraft({
                            ...teamDraft,
                            players: [
                              ...teamDraft.players,
                              {
                                name: `New Player ${teamDraft.players.length + 1}`,
                                role: "batter",
                                battingOrder: teamDraft.players.length + 1,
                                batRating: 0.95,
                                bowlRating: 0,
                                canBowl: false,
                              },
                            ],
                          })
                        }
                        className="border border-[#D5DAE0] bg-white px-2.5 py-1 text-[11px] font-semibold dark:border-[#30363D] dark:bg-[#21262D] dark:text-white"
                      >
                        + Add Player
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void runAction(async () => {
                            const r = await api.adminSavePlayers(token, teamDraft.code, {
                              players: teamDraft.players,
                              captain: teamDraft.captain,
                              wicketkeeper: teamDraft.wicketkeeper,
                            });
                            setTeamDraft(structuredClone(r.team));
                          }, `Saved ${teamDraft.code} players`)
                        }
                        className="inline-flex items-center gap-1 bg-[#DC2626] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#B91C1C]"
                      >
                        <Save className="h-3 w-3" /> Save Squad
                      </button>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead>
                        <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10px] font-semibold uppercase text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
                          <th className="px-3 py-2">Ord</th>
                          <th className="px-2 py-2">Name</th>
                          <th className="px-2 py-2">Photo URL</th>
                          <th className="px-2 py-2">Role</th>
                          <th className="px-2 py-2">Bat</th>
                          <th className="px-2 py-2">Bowl</th>
                          <th className="px-3 py-2 text-center">Can Bowl</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                        {teamDraft.players.map((pl, idx) => (
                          <tr key={idx}>
                            <td className="w-14 px-3 py-1.5">
                              <input
                                type="number"
                                min={1}
                                max={20}
                                value={pl.battingOrder}
                                onChange={(e) => updateDraftPlayer(idx, { battingOrder: Number(e.target.value) })}
                                className="w-12 border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs tabular-nums dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="text"
                                value={pl.name}
                                onChange={(e) => updateDraftPlayer(idx, { name: e.target.value })}
                                className="w-full min-w-[140px] border border-[#D5DAE0] bg-white px-2 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <input
                                type="url"
                                placeholder="https://..."
                                value={pl.imageUrl ?? ""}
                                onChange={(e) =>
                                  updateDraftPlayer(idx, { imageUrl: e.target.value.trim() || null })
                                }
                                className="w-full min-w-[160px] border border-[#D5DAE0] bg-white px-2 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <select
                                value={pl.role}
                                onChange={(e) => updateDraftPlayer(idx, { role: e.target.value as TeamPlayer["role"] })}
                                className="border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              >
                                <option value="batter">Batter</option>
                                <option value="bowler">Bowler</option>
                                <option value="allrounder">All-rounder</option>
                                <option value="wicketkeeper">WK</option>
                              </select>
                            </td>
                            <td className="w-20 px-2 py-1.5">
                              <input
                                type="number"
                                step={0.02}
                                min={0.5}
                                max={1.4}
                                value={pl.batRating}
                                onChange={(e) => updateDraftPlayer(idx, { batRating: Number(e.target.value) })}
                                className="w-16 border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs tabular-nums dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            </td>
                            <td className="w-20 px-2 py-1.5">
                              <input
                                type="number"
                                step={0.02}
                                min={0}
                                max={1.4}
                                value={pl.bowlRating}
                                onChange={(e) => updateDraftPlayer(idx, { bowlRating: Number(e.target.value) })}
                                className="w-16 border border-[#D5DAE0] bg-white px-1.5 py-1 text-xs tabular-nums dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                              />
                            </td>
                            <td className="px-3 py-1.5 text-center">
                              <input
                                type="checkbox"
                                checked={pl.canBowl}
                                onChange={(e) => updateDraftPlayer(idx, { canBowl: e.target.checked })}
                                className="accent-[#DC2626]"
                              />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </div>
          )}

          {/* 6. USERS */}
          {section === "users" && (
            <section className="editorial-card overflow-hidden">
              <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                  User Management ({usersList.length})
                </h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10.5px] font-semibold uppercase text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50 dark:text-[#94A3B8]">
                      <th className="px-4 py-2">User</th>
                      <th className="px-3 py-2">Role</th>
                      <th className="px-3 py-2 text-right">Picks</th>
                      <th className="px-3 py-2 text-right">Pts</th>
                      <th className="px-3 py-2">Status</th>
                      <th className="px-4 py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                    {usersList.map((u) => (
                      <tr key={u.id}>
                        <td className="px-4 py-2.5">
                          <div className="font-bold text-[#111827] dark:text-[#F8FAFC]">{u.name}</div>
                          <div className="text-[11px] text-[#64748B]">{u.email}</div>
                        </td>
                        <td className="px-3 py-2.5">
                          <span className={`px-2 py-0.5 text-[10px] font-bold uppercase ${u.role === "admin" ? "bg-[#DC2626] text-white" : "bg-slate-200 text-slate-700 dark:bg-[#21262D] dark:text-slate-300"}`}>
                            {u.role}
                          </span>
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{u.predictionsCount}</td>
                        <td className="px-3 py-2.5 text-right font-bold tabular-nums">{u.totalPoints}</td>
                        <td className="px-3 py-2.5">
                          {u.isBanned ? (
                            <span className="bg-[#92400E] px-2 py-0.5 text-[10px] font-bold uppercase text-white">Suspended</span>
                          ) : (
                            <span className="text-[11px] font-semibold text-[#15803D] dark:text-[#10B981]">Active</span>
                          )}
                        </td>
                        <td className="px-4 py-2.5 text-right">
                          {u.id !== user.id && (
                            <div className="inline-flex gap-1.5">
                              <button
                                type="button"
                                onClick={() =>
                                  openConfirm({
                                    title: `Change role for ${u.email}?`,
                                    description: `Switch role from ${u.role} to ${u.role === "admin" ? "fan" : "admin"}.`,
                                    confirmLabel: "Update Role",
                                    onConfirm: async () => {
                                      await runAction(
                                        () => api.adminUpdateUser(token, u.id, { role: u.role === "admin" ? "fan" : "admin" }).then(() => {}),
                                        "User role updated",
                                      );
                                    },
                                  })
                                }
                                className="border border-[#D5DAE0] px-2 py-1 text-[10.5px] font-semibold hover:bg-slate-100 dark:border-[#30363D] dark:hover:bg-[#21262D]"
                              >
                                Make {u.role === "admin" ? "Fan" : "Admin"}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  openConfirm({
                                    title: `${u.isBanned ? "Restore" : "Suspend"} ${u.email}?`,
                                    description: u.isBanned ? "Allows the user to sign in again." : "Blocks this user from signing in.",
                                    confirmLabel: u.isBanned ? "Restore" : "Suspend",
                                    onConfirm: async () => {
                                      await runAction(
                                        () => api.adminUpdateUser(token, u.id, { isBanned: !u.isBanned }).then(() => {}),
                                        u.isBanned ? "User restored" : "User suspended",
                                      );
                                    },
                                  })
                                }
                                className="inline-flex items-center gap-1 border border-[#DC2626] px-2 py-1 text-[10.5px] font-bold text-[#DC2626] hover:bg-[#FEF2F2] dark:border-[#EF4444] dark:text-[#FCA5A5]"
                              >
                                <Ban className="h-3 w-3" /> {u.isBanned ? "Unban" : "Ban"}
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* 7. NEWS */}
          {section === "news" && (
            <div className="space-y-2.5">
              <form onSubmit={handleCreateNews} className="editorial-card space-y-2.5 p-4">
                <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                  Publish Editorial News Article
                </h2>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_140px_110px]">
                  <input
                    type="text"
                    required
                    value={newsHeadline}
                    onChange={(e) => setNewsHeadline(e.target.value)}
                    placeholder="Headline"
                    className="border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  />
                  <select
                    value={newsCategory}
                    onChange={(e) => setNewsCategory(e.target.value as NewsCategory)}
                    className="border border-[#D5DAE0] bg-white px-2 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  >
                    <option value="team">Team</option>
                    <option value="batting">Batting</option>
                    <option value="bowling">Bowling</option>
                    <option value="record">Record</option>
                    <option value="report">Report</option>
                  </select>
                  <select
                    value={newsPriority}
                    onChange={(e) => setNewsPriority(Number(e.target.value))}
                    className="border border-[#D5DAE0] bg-white px-2 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                  >
                    <option value={1}>Priority 1</option>
                    <option value={2}>Priority 2</option>
                    <option value={3}>Priority 3 (Top)</option>
                    <option value={4}>Priority 4 (Breaking)</option>
                  </select>
                </div>
                <input
                  type="text"
                  required
                  value={newsSummary}
                  onChange={(e) => setNewsSummary(e.target.value)}
                  placeholder="Short summary (shown on Home & News feed)"
                  className="w-full border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                />
                <textarea
                  required
                  rows={3}
                  value={newsBody}
                  onChange={(e) => setNewsBody(e.target.value)}
                  placeholder="Full article body..."
                  className="w-full border border-[#D5DAE0] bg-white px-2.5 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="bg-[#DC2626] px-4 py-2 text-xs font-bold text-white hover:bg-[#B91C1C]"
                >
                  Publish Article
                </button>
              </form>

              <section className="editorial-card overflow-hidden">
                <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                    Published Articles ({newsList.length})
                  </h2>
                </div>
                <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                  {newsList.slice(0, 30).map((a) => (
                    <div key={a.id} className="flex items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[#111827] dark:text-[#F8FAFC]">{a.headline}</p>
                        <p className="mt-0.5 text-[11px] text-[#64748B]">
                          {a.category.toUpperCase()} · P{a.priority} · {a.source} · {new Date(a.publishedAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          openConfirm({
                            title: "Delete news article?",
                            description: `"${a.headline}" will be permanently deleted.`,
                            confirmLabel: "Delete",
                            onConfirm: async () => {
                              await runAction(() => api.adminDeleteNews(token, a.id).then(() => {}), "Article deleted");
                            },
                          })
                        }
                        className="shrink-0 border border-[#DC2626] p-1.5 text-[#DC2626] hover:bg-[#FEF2F2] dark:border-[#EF4444] dark:text-[#FCA5A5]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}

          {/* 8. CHAT MODERATION */}
          {section === "moderation" && (
            <section className="editorial-card overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                  Chat Moderation
                </h2>
                <div className="flex gap-1">
                  {(["all", "reported", "hidden"] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setChatFilter(f)}
                      className={`border px-2.5 py-1 text-[11px] font-bold uppercase ${
                        chatFilter === f
                          ? "border-[#DC2626] bg-[#DC2626] text-white"
                          : "border-[#D5DAE0] text-[#475569] dark:border-[#30363D] dark:text-[#94A3B8]"
                      }`}
                    >
                      {f}
                    </button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                {chatMsgs.length === 0 ? (
                  <p className="px-4 py-8 text-center text-xs text-[#64748B]">
                    No chat messages match this filter.
                  </p>
                ) : (
                  chatMsgs.map((m) => (
                    <div key={m.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px]">
                          <span className="font-bold text-[#111827] dark:text-[#F8FAFC]">{m.userName}</span>
                          <span className="text-[#64748B]">Loop #{m.loopCount}</span>
                          {m.isReported && (
                            <span className="bg-[#DC2626] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-white">
                              Reported{m.reportReason ? `: ${m.reportReason}` : ""}
                            </span>
                          )}
                          {m.isHidden && (
                            <span className="bg-[#475569] px-1.5 py-0.5 text-[9.5px] font-bold uppercase text-white">
                              Hidden
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-[#334155] dark:text-[#CBD5E1]">{m.text}</p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {m.isReported && (
                          <button
                            type="button"
                            onClick={() =>
                              void runAction(
                                () => api.adminModerateChat(token, m.id, { dismissReport: true }).then(() => {}),
                                "Report dismissed",
                              )
                            }
                            className="border border-[#D5DAE0] px-2 py-1 text-[10.5px] font-semibold dark:border-[#30363D]"
                          >
                            Dismiss
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            void runAction(
                              () => api.adminModerateChat(token, m.id, { isHidden: !m.isHidden }).then(() => {}),
                              m.isHidden ? "Message restored" : "Message hidden from fans",
                            )
                          }
                          className="inline-flex items-center gap-1 border border-[#D5DAE0] px-2 py-1 text-[10.5px] font-semibold dark:border-[#30363D]"
                        >
                          {m.isHidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
                          {m.isHidden ? "Show" : "Hide"}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            openConfirm({
                              title: "Delete chat message?",
                              description: "Permanently remove this message from Postgres and live fans.",
                              confirmLabel: "Delete",
                              onConfirm: async () => {
                                await runAction(() => api.adminDeleteChat(token, m.id).then(() => {}), "Message deleted");
                              },
                            })
                          }
                          className="border border-[#DC2626] p-1 text-[#DC2626] dark:border-[#EF4444] dark:text-[#FCA5A5]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>
          )}

          {/* 9. SYSTEM HEALTH */}
          {section === "health" && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5 md:grid-cols-4">
                {[
                  { label: "Database", value: health?.db?.connected ? "HEALTHY" : "ERROR", sub: health?.db?.provider ?? "postgres" },
                  { label: "Redis Pub/Sub", value: health?.redisActive ? "ACTIVE" : "SINGLE-NODE", sub: "WS horizontal scale" },
                  { label: "Simulator", value: sim.running ? "RUNNING" : "IDLE", sub: `${sim.ticksTotal ?? 0} ticks · ${sim.intervalMs ?? 2500}ms` },
                  { label: "Node Memory", value: `${health?.memoryMb?.rss ?? 0} MB`, sub: `Uptime ${health?.uptimeSeconds ?? 0}s` },
                ].map((s) => (
                  <div key={s.label} className="editorial-card p-3.5">
                    <p className="text-[10.5px] font-bold uppercase tracking-wider text-[#64748B]">{s.label}</p>
                    <p className="mt-1 text-lg font-black text-[#111827] dark:text-[#F8FAFC]">{s.value}</p>
                    <p className="mt-0.5 text-[11px] text-[#64748B]">{s.sub}</p>
                  </div>
                ))}
              </div>

              <section className="editorial-card p-4">
                <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                  AI Usage & Failure Monitor
                </h2>
                <dl className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                  <div><dt className="text-[#64748B]">Provider</dt><dd className="font-bold">{aiStats.activeProvider ?? "none"}</dd></div>
                  <div><dt className="text-[#64748B]">Total Calls</dt><dd className="font-bold tabular-nums">{aiStats.totalCalls ?? 0}</dd></div>
                  <div><dt className="text-[#64748B]">Success / Fail</dt><dd className="font-bold tabular-nums">{aiStats.successCount ?? 0} / {aiStats.failureCount ?? 0}</dd></div>
                  <div><dt className="text-[#64748B]">Avg Latency</dt><dd className="font-bold tabular-nums">{aiStats.avgLatencyMs ?? 0} ms</dd></div>
                </dl>
                {aiStats.lastError && (
                  <p className="mt-2 border-l-2 border-[#DC2626] bg-[#FEF2F2] px-3 py-1.5 text-[11px] text-[#B91C1C] dark:bg-[#EF4444]/10 dark:text-[#FCA5A5]">
                    Last error: {aiStats.lastError}
                  </p>
                )}
              </section>

              <section className="editorial-card overflow-hidden">
                <div className="border-b border-[#E2E8F0] px-4 py-2.5 dark:border-[#30363D]">
                  <h2 className="text-sm font-bold text-[#111827] dark:text-[#F8FAFC]">
                    Full Administrative Audit Log ({auditLogs.length})
                  </h2>
                </div>
                <div className="max-h-[420px] overflow-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#E2E8F0] bg-[#ECEFF3]/60 text-[10px] font-semibold uppercase text-[#64748B] dark:border-[#30363D] dark:bg-[#21262D]/50">
                        <th className="px-4 py-2">Timestamp</th>
                        <th className="px-3 py-2">Admin</th>
                        <th className="px-3 py-2">Action</th>
                        <th className="px-4 py-2">Details</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E2E8F0] dark:divide-[#30363D]">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2 whitespace-nowrap tabular-nums text-[#64748B]">
                            {new Date(log.createdAt).toLocaleString()}
                          </td>
                          <td className="px-3 py-2 font-medium">{log.adminEmail}</td>
                          <td className="px-3 py-2 font-bold text-[#DC2626] dark:text-[#EF4444]">{log.action}</td>
                          <td className="px-4 py-2 font-mono text-[10.5px] text-[#64748B]">
                            {JSON.stringify(log.details)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </div>
          )}

          {/* 10. SETTINGS */}
          {section === "settings" && (
            <section className="editorial-card space-y-4 p-4">
              <h2 className="border-b border-[#E2E8F0] pb-2 text-sm font-bold text-[#111827] dark:border-[#30363D] dark:text-[#F8FAFC]">
                Match Engine & Mandatory Contract Settings
              </h2>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
                <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                  <p className="font-bold text-[#111827] dark:text-[#F8FAFC]">Default Operating Mode</p>
                  <p className="mt-1 text-[#64748B] dark:text-[#94A3B8]">
                    Automatic mode defaults to 2500ms/ball (≤ 3s always-live contract). Manual mode pauses auto-generation until resumed or stepped via Next Ball.
                  </p>
                  <div className="mt-2.5 flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () => api.adminMatchSpeed(token, { mode: "auto", intervalMs: 2500 }).then(() => {}),
                          "Reset to Automatic mode (2500ms)",
                        )
                      }
                      className="bg-[#15803D] px-3 py-1.5 font-bold text-white"
                    >
                      Set Default Auto (2.5s)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        void runAction(
                          () => api.adminMatchSpeed(token, { mode: "manual" }).then(() => {}),
                          "Switched to Manual mode",
                        )
                      }
                      className="border border-[#D5DAE0] px-3 py-1.5 font-bold dark:border-[#30363D]"
                    >
                      Switch to Manual
                    </button>
                  </div>
                </div>
                <div className="border border-[#E2E8F0] p-3 dark:border-[#30363D]">
                  <p className="font-bold text-[#111827] dark:text-[#F8FAFC]">Protected Contract Invariants</p>
                  <ul className="mt-1.5 space-y-1 text-[#475569] dark:text-[#94A3B8]">
                    <li>• Public match ID locked to <code>demo</code></li>
                    <li>• Monotonic global delivery sequence numbers</li>
                    <li>• Paused state persisted in Postgres across restarts</li>
                    <li>• Predictions isolated from admin match controls</li>
                    <li>• Signup always assigns <code>role = &quot;fan&quot;</code></li>
                  </ul>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B131E]/65 p-4">
          <div className="editorial-card w-full max-w-md p-5">
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-black text-[#111827] dark:text-[#F8FAFC]">{confirm.title}</h3>
              <button type="button" onClick={() => setConfirm(null)} className="text-[#64748B] hover:text-[#111827]">
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-[#475569] dark:text-[#94A3B8]">
              {confirm.description}
            </p>
            {confirm.requireReason && (
              <input
                type="text"
                value={confirmReason}
                onChange={(e) => setConfirmReason(e.target.value)}
                placeholder="Reason (recorded in audit log)"
                className="mt-3 w-full border border-[#D5DAE0] bg-white px-3 py-2 text-xs dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
              />
            )}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="border border-[#D5DAE0] px-3 py-1.5 text-xs font-semibold dark:border-[#30363D]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  const fn = confirm.onConfirm;
                  const r = confirmReason;
                  setConfirm(null);
                  void fn(r);
                }}
                className="bg-[#DC2626] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#B91C1C]"
              >
                {confirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
