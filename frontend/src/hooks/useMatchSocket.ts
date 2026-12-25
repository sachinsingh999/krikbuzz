import { useEffect, useRef, useState } from "react";
import { buildMatchWsUrl } from "../api/client";
import type {
  BallEvent,
  ChatMessage,
  InningsSummaryRecord,
  LeaderboardEntry,
  MatchCompletedPayload,
  MatchStartedPayload,
  NewsArticle,
} from "../types";

export type ConnectionState = "connecting" | "live" | "reconnecting" | "offline";

interface UseMatchSocketOptions {
  matchId: string;
  onBall: (ball: BallEvent, isCatchUp: boolean) => void;
  onCommentary: (seq: number, commentary: string) => void;
  onChat: (message: ChatMessage) => void;
  onLeaderboard: (payload: {
    innings: number;
    over: number;
    actualRuns: number;
    actualBucket: string;
    leaderboard: LeaderboardEntry[];
  }) => void;
  onInningsSummary: (summary: InningsSummaryRecord) => void;
  onMatchCompleted?: (payload: MatchCompletedPayload) => void;
  onMatchStarted?: (payload: MatchStartedPayload) => void;
  onMatchStatus?: (payload: import("../types").MatchStatusPayload) => void;
  onChatModerated?: (payload: { messageId: string; hidden: boolean; deleted?: boolean }) => void;
  onStandingsUpdated?: (payload: {
    seasonId: string;
    standings: import("../types").TeamStandingRow[];
  }) => void;
  onNewsCreated?: (article: NewsArticle) => void;
  onDynamicPredictionsUpdated?: () => void;
  onMatchViews?: (viewCount: number) => void;
  onMatchReset: (loopCount: number) => void;
}

export function useMatchSocket(options: UseMatchSocketOptions) {
  const { matchId } = options;
  const [status, setStatus] = useState<ConnectionState>("connecting");
  const [caughtUpCount, setCaughtUpCount] = useState<number>(0);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  const lastSeqRef = useRef<number>(0);
  const reconnectingRef = useRef(false);
  const catchUpCounterRef = useRef(0);
  const catchUpTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const saved = Number(localStorage.getItem(`krikbuzz:lastSeq:${matchId}`) ?? 0);
    lastSeqRef.current = Number.isFinite(saved) && saved > 0 ? Math.floor(saved) : 0;

    let socket: WebSocket | null = null;
    let retryTimer: number | null = null;
    let attempts = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) return;
      const isReconnect = attempts > 0;
      reconnectingRef.current = isReconnect;
      catchUpCounterRef.current = 0;
      setStatus(isReconnect ? "reconnecting" : "connecting");

      // Resume from lastSeq persisted in localStorage so we don't re-download thousands of old loop balls
      // while `getCurrentMatchBalls` hydrates the full active match commentary immediately.
      const since = lastSeqRef.current;
      const ws = new WebSocket(buildMatchWsUrl(matchId, since));
      socket = ws;

      ws.onopen = () => {
        if (disposed) return;
        attempts = 0;
        setStatus("live");
      };

      ws.onmessage = (event) => {
        if (disposed) return;
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data));
        } catch {
          return;
        }

        const type = msg.type;
        if (type === "ball") {
          const ball = msg as unknown as BallEvent;
          if (ball.seq > lastSeqRef.current) {
            lastSeqRef.current = ball.seq;
            localStorage.setItem(`krikbuzz:lastSeq:${matchId}`, String(ball.seq));
          }
          if (reconnectingRef.current) {
            catchUpCounterRef.current += 1;
            setCaughtUpCount(catchUpCounterRef.current);
            if (catchUpTimerRef.current) window.clearTimeout(catchUpTimerRef.current);
            catchUpTimerRef.current = window.setTimeout(() => {
              reconnectingRef.current = false;
              setCaughtUpCount(0);
            }, 3500);
          }
          callbacksRef.current.onBall(ball, reconnectingRef.current);
        } else if (type === "commentary") {
          callbacksRef.current.onCommentary(Number(msg.seq), String(msg.commentary ?? ""));
        } else if (type === "chat") {
          const m = msg.message as ChatMessage | undefined;
          if (m) callbacksRef.current.onChat(m);
        } else if (type === "leaderboard") {
          callbacksRef.current.onLeaderboard({
            innings: Number(msg.innings),
            over: Number(msg.over),
            actualRuns: Number(msg.actualRuns),
            actualBucket: String(msg.actualBucket),
            leaderboard: (msg.leaderboard as LeaderboardEntry[]) ?? [],
          });
        } else if (type === "innings_summary") {
          callbacksRef.current.onInningsSummary({
            matchId: String(msg.matchId),
            innings: Number(msg.innings),
            loopCount: Number(msg.loopCount),
            summary: String(msg.summary),
            highlights: Array.isArray(msg.highlights) ? (msg.highlights as string[]) : [],
          });
        } else if (type === "match_completed") {
          callbacksRef.current.onMatchCompleted?.({
            matchId: String(msg.matchId),
            archiveMatchId: msg.archiveMatchId ? String(msg.archiveMatchId) : null,
            loopCount: Number(msg.loopCount),
            result: String(msg.result ?? ""),
            report: msg.report as MatchCompletedPayload["report"],
            timestamp: String(msg.timestamp ?? new Date().toISOString()),
          });
        } else if (type === "match_started") {
          callbacksRef.current.onMatchStarted?.({
            matchId: String(msg.matchId),
            matchCycleId: String(msg.matchCycleId),
            loopCount: Number(msg.loopCount),
            teamA: String(msg.teamA),
            teamB: String(msg.teamB),
            title: String(msg.title),
            venue: String(msg.venue),
            toss: msg.toss as MatchStartedPayload["toss"],
            seq: Number(msg.seq),
            timestamp: String(msg.timestamp ?? new Date().toISOString()),
          });
        } else if (type === "dynamic_predictions_updated") {
          callbacksRef.current.onDynamicPredictionsUpdated?.();
        } else if (type === "match_views") {
          const vc = Number(msg.viewCount);
          if (Number.isFinite(vc)) callbacksRef.current.onMatchViews?.(vc);
        } else if (type === "match_status") {
          callbacksRef.current.onMatchStatus?.({
            matchId: String(msg.matchId),
            status: msg.status as import("../types").MatchStatus,
            reason: msg.reason ? String(msg.reason) : null,
            simulationMode: msg.simulationMode === "manual" ? "manual" : "auto",
            simulationIntervalMs: Number(msg.simulationIntervalMs ?? 2500),
            loopCount: Number(msg.loopCount ?? 1),
            seq: Number(msg.seq ?? 0),
            timestamp: String(msg.timestamp ?? new Date().toISOString()),
          });
        } else if (type === "chat_moderated") {
          callbacksRef.current.onChatModerated?.({
            messageId: String(msg.messageId),
            hidden: Boolean(msg.hidden),
            deleted: Boolean(msg.deleted),
          });
        } else if (type === "standings_updated") {
          callbacksRef.current.onStandingsUpdated?.({
            seasonId: String(msg.seasonId),
            standings: (msg.standings as import("../types").TeamStandingRow[]) ?? [],
          });
        } else if (type === "news_created") {
          const article = msg.article as NewsArticle | undefined;
          if (article) callbacksRef.current.onNewsCreated?.(article);
        } else if (type === "match_reset") {
          callbacksRef.current.onMatchReset(Number(msg.loopCount));
        }
      };

      ws.onclose = () => {
        if (disposed) return;
        attempts += 1;
        setStatus(attempts >= 5 ? "offline" : "reconnecting");
        const backoff = Math.min(10_000, 1000 * Math.pow(2, attempts - 1));
        const jitter = Math.floor(Math.random() * 400);
        retryTimer = window.setTimeout(connect, backoff + jitter);
      };

      ws.onerror = () => {
        ws.close();
      };
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimer) window.clearTimeout(retryTimer);
      if (catchUpTimerRef.current) window.clearTimeout(catchUpTimerRef.current);
      socket?.close();
    };
  }, [matchId]);

  return { status, caughtUpCount };
}
