export type UserRole = "fan" | "admin";

export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type PredictionBucket = "0-5" | "6-10" | "11+";

export type ExtraType = "none" | "wide" | "noball" | "bye" | "legbye";

export interface BallEvent {
  type: "ball";
  matchId: string;
  seq: number;
  loopCount: number;
  innings: number;
  over: number;
  ballInOver: number;
  legal: boolean;
  runsOffBat: number;
  extras: number;
  extraType: ExtraType;
  totalRuns: number;
  isWicket: boolean;
  wicketType?: string;
  batter: string;
  nonStriker?: string;
  bowler: string;
  completedRuns?: number;
  isFreeHit?: boolean;
  phase?: "powerplay" | "middle" | "death";
  target?: number | null;
  matchResult?: string | null;
  score: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
  commentary?: string | null;
  timestamp: string;
}

export interface MatchResetEvent {
  type: "match_reset";
  matchId: string;
  loopCount: number;
  seq: number;
  timestamp: string;
}

export interface CommentaryEvent {
  type: "commentary";
  matchId: string;
  seq: number;
  commentary: string;
}

export interface ChatWsEvent {
  type: "chat";
  matchId: string;
  message: {
    id: string;
    userId: string;
    userName: string;
    text: string;
    createdAt: string;
  };
}

export interface InningsSummaryEvent {
  type: "innings_summary";
  matchId: string;
  innings: number;
  loopCount: number;
  summary: string;
  highlights: string[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  scoredCount: number;
  exactHits: number;
  adjacentHits: number;
}

export interface LeaderboardWsEvent {
  type: "leaderboard";
  matchId: string;
  innings: number;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucket;
  leaderboard: LeaderboardEntry[];
}

export type WsBroadcastEvent =
  | BallEvent
  | MatchResetEvent
  | CommentaryEvent
  | ChatWsEvent
  | InningsSummaryEvent
  | LeaderboardWsEvent;

export interface InningsScoreSummary {
  innings: 1 | 2;
  team: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  hasStarted: boolean;
}

export interface MatchSummary {
  id: string;
  title: string;
  teamA: string;
  teamB: string;
  status: "live" | "completed" | "upcoming";
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  lastSeq: number;
  oversLimit?: number;
  loopCount?: number;
  result?: string | null;
  completedAt?: string | null;
  inningsScores?: InningsScoreSummary[];
}
