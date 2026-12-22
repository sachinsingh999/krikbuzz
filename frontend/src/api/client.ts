import type {
  AskResponse,
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchStatsSnapshot,
  MatchSummary,
  PostMatchReport,
  PredictionBucket,
  PredictionRecord,
  User,
} from "../types";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "";
const WS_BASE_URL =
  import.meta.env.VITE_WS_BASE_URL ??
  `${window.location.protocol === "https:" ? "wss" : "ws"}://${window.location.host}`;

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

  getMatches: () => apiFetch<{ matches: MatchSummary[] }>("/api/matches"),
  getBallsSince: (matchId: string, since = 0) =>
    apiFetch<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?since=${since}`),
  getCurrentMatchBalls: (matchId: string) =>
    apiFetch<{ balls: BallEvent[] }>(`/api/matches/${matchId}/balls?currentLoop=true`),
  getStats: (matchId: string) => apiFetch<MatchStatsSnapshot>(`/api/matches/${matchId}/stats`),
  getSummaries: (matchId: string) =>
    apiFetch<{ summaries: InningsSummaryRecord[] }>(`/api/matches/${matchId}/summaries`),
  getMatchReport: (matchId: string) =>
    apiFetch<{ report: PostMatchReport | null; status?: string }>(`/api/matches/${matchId}/report`),
  getLeaderboard: (matchId: string) =>
    apiFetch<{ leaderboard: LeaderboardEntry[] }>(`/api/matches/${matchId}/leaderboard`),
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
  getChatHistory: (matchId: string) =>
    apiFetch<{ messages: ChatMessage[] }>(`/api/matches/${matchId}/chat?limit=60`),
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
};
