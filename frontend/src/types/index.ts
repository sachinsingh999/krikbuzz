export interface User {
  id: string;
  email: string;
  name: string;
  role: "fan" | "admin";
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
  bowler: string;
  score: {
    runs: number;
    wickets: number;
    overs: string;
    runRate: number;
  };
  commentary?: string | null;
  timestamp: string;
}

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
  inningsScores?: InningsScoreSummary[];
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

export interface PredictionRecord {
  id: string;
  matchId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}

export interface ChatMessage {
  id: string;
  matchId?: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface InningsSummaryRecord {
  matchId: string;
  loopCount: number;
  innings: number;
  summary: string;
  highlights: string[];
  createdAt?: string;
}

export interface BatterStat {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  maidens?: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noballs: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: string;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: string;
  seq: number;
}

export interface OverSummary {
  over: number;
  runs: number;
  wickets: number;
  extras: number;
}

export interface InningsStats {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  fours: number;
  sixes: number;
  dots: number;
  extras: { total: number; wides: number; noballs: number; byes: number; legbyes: number };
  batters: BatterStat[];
  bowlers: BowlerStat[];
  fallOfWickets?: FallOfWicket[];
  overByOver?: OverSummary[];
  highestOver?: OverSummary | null;
  topScorer: BatterStat | null;
  topWicketTaker: BowlerStat | null;
}

export interface MatchStatsSnapshot {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: string;
  currentInnings: number;
  loopCount: number;
  oversLimit: number;
  totalBallsRecorded: number;
  innings: InningsStats[];
}

export interface AskResponse {
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: "ai" | "deterministic" | "refusal";
}
