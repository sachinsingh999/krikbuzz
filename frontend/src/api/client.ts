import type {
  AskResponse,
  BallEvent,
  ChatMessage,
  HistoricalRecordsOverview,
  InningsSummaryRecord,
  InternationalTeam,
  LeaderboardEntry,
  MatchStatsSnapshot,
  MatchSummary,
  NewsArticle,
  PostMatchReport,
  PredictionBucket,
  PredictionRecord,
  SeasonSummary,
  TeamDetailsPayload,
  TeamStandingRow,
  UpcomingFixture,
  User,
} from "../types";

const RAW_API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? "").trim().replace(/\/+$/, "");
const RAW_WS_BASE_URL = (import.meta.env.VITE_WS_BASE_URL ?? "").trim().replace(/\/+$/, "");

const API_BASE_URL = RAW_API_BASE_URL;
const WS_BASE_URL = RAW_WS_BASE_URL
  ? RAW_WS_BASE_URL
  : API_BASE_URL
    ? API_BASE_URL.replace(/^http/, "ws")
    : `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly detail?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has("Content-Type") && options.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const body = await response
      .json()
      .catch(() => ({ error: response.statusText || "Request failed" }));
    throw new ApiError(
      response.status,
      body.error ?? `Request failed (${response.status})`,
      body.reason,
    );
  }

  return response.json() as Promise<T>;
}

export function buildMatchWsUrl(matchId: string, since = 0): string {
  const params = new URLSearchParams({ matchId, since: String(Math.max(0, Math.floor(since))) });
  return `${WS_BASE_URL}/ws?${params.toString()}`;
}

// Lightweight SWR cache (memory + localStorage) with in-flight request deduplication.
// Never caches mutations, /api/auth/*, /api/admin/*, or authenticated private reads.
interface CacheEntry<T = unknown> {
  data: T;
  expiresAt: number;
  staleUntil: number;
}

const CACHE_PREFIX = "krikbuzz:api:v1:";
const memoryCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<unknown>>();

function readCached<T>(key: string): CacheEntry<T> | null {
  const mem = memoryCache.get(key) as CacheEntry<T> | undefined;
  if (mem) return mem;
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CacheEntry<T>;
    if (!parsed || typeof parsed.staleUntil !== "number") return null;
    if (Date.now() > parsed.staleUntil) {
      localStorage.removeItem(CACHE_PREFIX + key);
      return null;
    }
    memoryCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

function writeCached<T>(key: string, data: T, ttlMs: number, persist: boolean): void {
  const now = Date.now();
  const entry: CacheEntry<T> = {
    data,
    expiresAt: now + ttlMs,
    // Keep stale copy up to 6x TTL (minimum 2 min) for instant paint during background refresh.
    staleUntil: now + Math.max(ttlMs * 6, 120_000),
  };
  memoryCache.set(key, entry);
  if (persist) {
    try {
      localStorage.setItem(CACHE_PREFIX + key, JSON.stringify(entry));
    } catch {
      // Ignore storage quota errors cleanly
    }
  }
}

export function invalidateApiCache(pathPrefix?: string): void {
  for (const key of Array.from(memoryCache.keys())) {
    if (!pathPrefix || key.startsWith(pathPrefix)) {
      memoryCache.delete(key);
    }
  }
  try {
    for (let i = localStorage.length - 1; i >= 0; i -= 1) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(CACHE_PREFIX)) continue;
      const logical = k.slice(CACHE_PREFIX.length);
      if (!pathPrefix || logical.startsWith(pathPrefix)) {
        localStorage.removeItem(k);
      }
    }
  } catch {
    // Ignore storage access errors
  }
}

function apiFetchCached<T>(
  path: string,
  options: { ttlMs: number; persist?: boolean; force?: boolean },
): Promise<T> {
  const { ttlMs, persist = true, force = false } = options;
  const now = Date.now();
  const cached = !force ? readCached<T>(path) : null;

  // Fresh cache hit: return instantaneously (0ms).
  if (cached && now < cached.expiresAt) {
    return Promise.resolve(cached.data);
  }

  const startNetwork = () => {
    const existing = inFlightRequests.get(path) as Promise<T> | undefined;
    if (existing) return existing;
    const req = apiFetch<T>(path)
      .then((data) => {
        writeCached(path, data, ttlMs, persist);
        return data;
      })
      .finally(() => {
        inFlightRequests.delete(path);
      });
    inFlightRequests.set(path, req);
    return req;
  };

  // Stale-while-revalidate: return stale copy right away and refresh silently in background.
  if (cached && now < cached.staleUntil) {
    void startNetwork().catch(() => {
      // Keep stale copy if transient network error occurs
    });
    return Promise.resolve(cached.data);
  }

  return startNetwork();
}

const isArchiveMatch = (matchId: string) => matchId !== "demo";

export const api = {
  signup: (payload: { email: string; password: string; name: string }) =>
    apiFetch<{ token: string; user: User }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiFetch<{ token: string; user: User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  me: (token: string) => apiFetch<{ user: User }>("/api/auth/me", {}, token),

  getMatches: (options?: { force?: boolean }) =>
    apiFetchCached<{ matches: MatchSummary[] }>("/api/matches", {
      ttlMs: 20_000,
      force: options?.force,
    }),
  recordMatchView: (matchId: string) =>
    apiFetch<{ matchId: string; viewCount: number }>(
      `/api/matches/${encodeURIComponent(matchId)}/view`,
      { method: "POST" },
    ),
  getTeams: () =>
    apiFetchCached<{ teams: InternationalTeam[] }>("/api/teams", { ttlMs: 10 * 60_000 }),
  getUpcomingFixtures: (matchId: string) =>
    apiFetchCached<{ fixtures: UpcomingFixture[] }>(`/api/matches/${matchId}/upcoming`, {
      ttlMs: 2 * 60_000,
    }),
  getNews: (params?: { category?: string; top?: boolean; page?: number; limit?: number }) => {
    const q = new URLSearchParams();
    if (params?.category) q.set("category", params.category);
    if (params?.top) q.set("top", "true");
    if (params?.page) q.set("page", String(params.page));
    if (params?.limit) q.set("limit", String(params.limit));
    const qs = q.toString();
    return apiFetchCached<{
      articles: NewsArticle[];
      total: number;
      page: number;
      limit: number;
      hasMore: boolean;
    }>(`/api/news${qs ? `?${qs}` : ""}`, { ttlMs: 60_000 });
  },
  getNewsArticle: (id: string) =>
    apiFetchCached<{ article: NewsArticle }>(`/api/news/${id}`, { ttlMs: 2 * 60_000 }),
  getSimulationRecords: () =>
    apiFetchCached<{ records: HistoricalRecordsOverview }>("/api/news/records", {
      ttlMs: 60_000,
    }),
  getStandings: (seasonId?: string) =>
    apiFetchCached<{ season: SeasonSummary; seasons: SeasonSummary[]; standings: TeamStandingRow[] }>(
      `/api/standings${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ""}`,
      { ttlMs: 60_000 },
    ),
  getTeamStandingDetails: (code: string, seasonId?: string) =>
    apiFetchCached<TeamDetailsPayload>(
      `/api/standings/teams/${encodeURIComponent(code)}${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ""}`,
      { ttlMs: 60_000 },
    ),
  getPlayerProfile: (playerId: string) =>
    apiFetchCached<import("../types").PlayerProfilePayload>(
      `/api/players/${encodeURIComponent(playerId)}`,
      { ttlMs: 2 * 60_000 },
    ),
  getBallsSince: (matchId: string, since = 0) =>
    apiFetch<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`),
  getCurrentMatchBalls: (matchId: string) =>
    apiFetchCached<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?currentLoop=true`, {
      ttlMs: isArchiveMatch(matchId) ? 30 * 60_000 : 10_000,
      persist: isArchiveMatch(matchId),
    }),
  getStats: (matchId: string, options?: { force?: boolean }) =>
    apiFetchCached<MatchStatsSnapshot>(`/api/matches/${matchId}/stats`, {
      ttlMs: isArchiveMatch(matchId) ? 30 * 60_000 : 5_000,
      force: options?.force,
    }),
  getSummaries: (matchId: string) =>
    apiFetchCached<{ summaries: InningsSummaryRecord[] }>(`/api/matches/${matchId}/summaries`, {
      ttlMs: isArchiveMatch(matchId) ? 30 * 60_000 : 30_000,
    }),
  getMatchReport: (matchId: string) =>
    apiFetchCached<{ report: PostMatchReport | null; status?: string }>(
      `/api/matches/${matchId}/report`,
      { ttlMs: isArchiveMatch(matchId) ? 30 * 60_000 : 30_000 },
    ),
  getLeaderboard: (matchId: string) =>
    apiFetchCached<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`, {
      ttlMs: 15_000,
    }),
  getMyPredictions: (matchId: string, token: string) =>
    apiFetch<{ predictions: PredictionRecord[] }>(`/api/matches/${matchId}/predictions/me`, {}, token),
  submitPrediction: (
    matchId: string,
    payload: { innings: number; over: number; bucket: PredictionBucket },
    token: string,
  ) =>
    apiFetch<{ prediction: PredictionRecord }>(
      `/api/matches/${matchId}/predictions`,
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
  getDynamicPredictions: (matchId: string, token?: string | null, favTeams?: string[]) => {
    const qs = favTeams && favTeams.length > 0 ? `?favTeams=${encodeURIComponent(favTeams.join(","))}` : "";
    return apiFetch<{
      active: import("../types").DynamicPredictionView[];
      recentSettled: import("../types").DynamicPredictionView[];
      stats: import("../types").UserPredictionStatsView | null;
      matchStatus: string;
    }>(`/api/matches/${matchId}/predictions/dynamic${qs}`, {}, token ?? undefined);
  },
  submitDynamicPrediction: (
    matchId: string,
    predictionId: string,
    optionKey: string,
    token: string,
  ) =>
    apiFetch<{ prediction: import("../types").DynamicPredictionView }>(
      `/api/matches/${matchId}/predictions/dynamic/${encodeURIComponent(predictionId)}/submit`,
      { method: "POST", body: JSON.stringify({ optionKey }) },
      token,
    ),
  getDynamicLeaderboards: (matchId: string, scope: import("../types").LeaderboardScope) =>
    apiFetchCached<{
      scope: import("../types").LeaderboardScope;
      leaderboard: import("../types").DynamicLeaderboardEntry[];
    }>(`/api/matches/${matchId}/predictions/leaderboards?scope=${encodeURIComponent(scope)}`, {
      ttlMs: 15_000,
    }),
  getChatHistory: (matchId: string) =>
    apiFetchCached<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat?limit=60`, {
      ttlMs: 10_000,
      persist: false,
    }),
  sendChat: (matchId: string, text: string, token: string) =>
    apiFetch<{ message: ChatMessage }>(
      `/api/matches/${matchId}/chat`,
      { method: "POST", body: JSON.stringify({ text }) },
      token,
    ),
  askMatch: (matchId: string, question: string, token: string) =>
    apiFetch<AskResponse>(
      `/api/matches/${matchId}/ask`,
      { method: "POST", body: JSON.stringify({ question }) },
      token,
    ),
  simulateBall: (
    matchId: string,
    payload: Record<string, unknown>,
    token: string,
  ) =>
    apiFetch<{ ball: BallEvent }>(
      `/api/matches/${matchId}/simulate`,
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
  reportChatMessage: (matchId: string, messageId: string, reason: string, token: string) =>
    apiFetch<{ ok: boolean }>(
      `/api/matches/${matchId}/chat/${messageId}/report`,
      { method: "POST", body: JSON.stringify({ reason }) },
      token,
    ),

  // Admin Dashboard & Match Control Centre APIs
  adminOverview: (token: string) =>
    apiFetch<Record<string, unknown>>("/api/admin/overview", {}, token),
  adminMatchStart: (token: string) =>
    apiFetch<{ statusEvent: unknown }>("/api/admin/match/start", { method: "POST" }, token),
  adminMatchPause: (token: string, reason?: string) =>
    apiFetch<{ statusEvent: unknown }>(
      "/api/admin/match/pause",
      { method: "POST", body: JSON.stringify({ reason }) },
      token,
    ),
  adminMatchResume: (token: string) =>
    apiFetch<{ statusEvent: unknown }>("/api/admin/match/resume", { method: "POST" }, token),
  adminMatchInningsBreak: (token: string) =>
    apiFetch<{ statusEvent: unknown }>("/api/admin/match/innings-break", { method: "POST" }, token),
  adminMatchNextBall: (token: string) =>
    apiFetch<{ ball: BallEvent }>("/api/admin/match/next-ball", { method: "POST" }, token),
  adminMatchSpeed: (
    token: string,
    payload: { mode?: "auto" | "manual"; intervalMs?: number },
  ) =>
    apiFetch<{ statusEvent: unknown }>(
      "/api/admin/match/speed",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
  adminMatchEnd: (token: string, reason: string) =>
    apiFetch<{ archiveId: string }>("/api/admin/match/end", {
      method: "POST",
      body: JSON.stringify({ reason }),
    }, token),
  adminMatchRestart: (token: string, reason?: string) =>
    apiFetch<Record<string, unknown>>(
      "/api/admin/match/restart",
      { method: "POST", body: JSON.stringify({ reason }) },
      token,
    ),
  adminMatchNextMatch: (token: string, reason?: string) =>
    apiFetch<Record<string, unknown>>(
      "/api/admin/match/next-match",
      { method: "POST", body: JSON.stringify({ reason }) },
      token,
    ),
  adminConfigureToss: (token: string, winner: string, decision: "bat" | "bowl") =>
    apiFetch<{ toss: { winner: string; decision: string; summary: string } }>(
      "/api/admin/match/toss",
      { method: "POST", body: JSON.stringify({ winner, decision }) },
      token,
    ),
  adminGetFixtures: (token: string) =>
    apiFetch<{ fixtures: UpcomingFixture[]; schedulingMode?: "auto" | "manual" }>(
      "/api/admin/fixtures",
      {},
      token,
    ),
  adminShuffleFixtures: (token: string) =>
    apiFetch<{ fixtures: UpcomingFixture[] }>(
      "/api/admin/fixtures/shuffle",
      { method: "POST" },
      token,
    ),
  adminSetSchedulingMode: (token: string, mode: "auto" | "manual") =>
    apiFetch<{ schedulingMode: "auto" | "manual" }>(
      "/api/admin/fixtures/scheduling-mode",
      { method: "POST", body: JSON.stringify({ mode }) },
      token,
    ),
  adminToggleTeamEnabled: (token: string, code: string, enabled: boolean) =>
    apiFetch<{ team: InternationalTeam; teams: InternationalTeam[] }>(
      `/api/admin/teams/${code}/enabled`,
      { method: "PATCH", body: JSON.stringify({ enabled }) },
      token,
    ),
  adminCreateFixture: (token: string, payload: Record<string, unknown>) =>
    apiFetch<{ fixtures: UpcomingFixture[] }>(
      "/api/admin/fixtures",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
  adminUpdateFixture: (token: string, id: string, payload: Record<string, unknown>) =>
    apiFetch<{ fixtures: UpcomingFixture[] }>(
      `/api/admin/fixtures/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),
  adminReorderFixtures: (token: string, orderedIds: string[]) =>
    apiFetch<{ fixtures: UpcomingFixture[] }>(
      "/api/admin/fixtures/reorder",
      { method: "POST", body: JSON.stringify({ orderedIds }) },
      token,
    ),
  adminCancelFixture: (token: string, id: string) =>
    apiFetch<{ fixtures: UpcomingFixture[] }>(
      `/api/admin/fixtures/${id}`,
      { method: "DELETE" },
      token,
    ),
  adminGetTeams: (token: string) =>
    apiFetch<{ teams: InternationalTeam[] }>("/api/admin/teams", {}, token),
  adminSaveTeam: (token: string, code: string, payload: Record<string, unknown>, isNew = false) =>
    apiFetch<{ team: InternationalTeam }>(
      isNew ? "/api/admin/teams" : `/api/admin/teams/${code}`,
      { method: isNew ? "POST" : "PUT", body: JSON.stringify(payload) },
      token,
    ),
  adminSavePlayers: (token: string, code: string, payload: Record<string, unknown>) =>
    apiFetch<{ team: InternationalTeam }>(
      `/api/admin/teams/${code}/players`,
      { method: "PUT", body: JSON.stringify(payload) },
      token,
    ),
  adminDeleteTeam: (token: string, code: string) =>
    apiFetch<{ reset: boolean; teams: InternationalTeam[] }>(
      `/api/admin/teams/${code}`,
      { method: "DELETE" },
      token,
    ),
  adminGetUsers: (token: string) =>
    apiFetch<{ users: Array<Record<string, unknown>> }>("/api/admin/users", {}, token),
  adminUpdateUser: (token: string, id: string, payload: { role?: "fan" | "admin"; isBanned?: boolean }) =>
    apiFetch<{ user: Record<string, unknown> }>(
      `/api/admin/users/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),
  adminGetChat: (token: string, filter = "all") =>
    apiFetch<{ messages: Array<Record<string, unknown>> }>(
      `/api/admin/chat?filter=${encodeURIComponent(filter)}`,
      {},
      token,
    ),
  adminModerateChat: (token: string, id: string, payload: { isHidden?: boolean; dismissReport?: boolean }) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/chat/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),
  adminDeleteChat: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/chat/${id}`, { method: "DELETE" }, token),
  adminGetNews: (token: string) =>
    apiFetch<{ articles: NewsArticle[]; total: number }>("/api/admin/news", {}, token),
  adminCreateNews: (token: string, payload: Record<string, unknown>) =>
    apiFetch<{ article: NewsArticle }>(
      "/api/admin/news",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
  adminUpdateNews: (token: string, id: string, payload: Record<string, unknown>) =>
    apiFetch<{ ok: boolean }>(
      `/api/admin/news/${id}`,
      { method: "PATCH", body: JSON.stringify(payload) },
      token,
    ),
  adminDeleteNews: (token: string, id: string) =>
    apiFetch<{ ok: boolean }>(`/api/admin/news/${id}`, { method: "DELETE" }, token),
  adminGetPredictions: (token: string) =>
    apiFetch<{ leaderboard: LeaderboardEntry[]; recent: Array<Record<string, unknown>> }>(
      "/api/admin/predictions",
      {},
      token,
    ),
  adminGetHealth: (token: string) =>
    apiFetch<Record<string, unknown>>("/api/admin/health", {}, token),
  adminGetAuditLogs: (token: string, limit = 60) =>
    apiFetch<{ logs: Array<Record<string, unknown>> }>(
      `/api/admin/audit-logs?limit=${limit}`,
      {},
      token,
    ),
  adminGetStandings: (token: string, seasonId?: string) =>
    apiFetch<{
      season: SeasonSummary;
      seasons: SeasonSummary[];
      standings: TeamStandingRow[];
      corrections: Array<Record<string, unknown>>;
    }>(`/api/admin/standings${seasonId ? `?seasonId=${encodeURIComponent(seasonId)}` : ""}`, {}, token),
  adminCreateSeason: (token: string, name: string) =>
    apiFetch<{ season: SeasonSummary; standings: TeamStandingRow[] }>(
      "/api/admin/standings/seasons",
      { method: "POST", body: JSON.stringify({ name }) },
      token,
    ),
  adminCorrectStandings: (
    token: string,
    payload: { teamCode: string; pointsDelta: number; reason: string },
  ) =>
    apiFetch<{ season: SeasonSummary; standings: TeamStandingRow[] }>(
      "/api/admin/standings/correction",
      { method: "POST", body: JSON.stringify(payload) },
      token,
    ),
};
