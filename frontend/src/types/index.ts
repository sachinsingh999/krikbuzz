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
  loopCount?: number;
  result?: string | null;
  completedAt?: string | null;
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

export interface PostMatchTeamScore {
  team: string;
  innings: 1 | 2;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
}

export interface PostMatchPlayerBatting {
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface PostMatchPlayerBowling {
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  dots: number;
  wides: number;
  noballs: number;
}

export interface PlayerOfTheMatch {
  name: string;
  team: string;
  impactScore: number;
  breakdown: {
    battingPoints: number;
    bowlingPoints: number;
    bonusPoints: number;
    winningTeamBonus: number;
  };
  batting: PostMatchPlayerBatting | null;
  bowling: PostMatchPlayerBowling | null;
  reason: string;
}

export interface MatchAwardWinner {
  name: string;
  team: string;
  valueLabel: string;
  detail: string;
  numericValue: number;
}

export interface MatchAward {
  id:
    | "highest_run_scorer"
    | "highest_wicket_taker"
    | "best_strike_rate"
    | "best_economy"
    | "most_fours"
    | "most_sixes"
    | "best_all_rounder";
  title: string;
  subtitle?: string;
  tied: boolean;
  winners: MatchAwardWinner[];
}

export interface MatchRecordItem {
  id: string;
  label: string;
  value: string;
  detail: string;
  scope: "match";
}

export interface HistoricalRecordItem {
  id: "biggest_run_win" | "biggest_wicket_win" | "biggest_successful_chase";
  label: string;
  value: string;
  detail: string;
  comparedCount: number;
  isNewRecord: boolean;
  scope: "history";
}

export interface PostMatchReport {
  matchId: string;
  archiveMatchId: string | null;
  loopCount: number;
  title: string;
  oversLimit: number;
  completedAt: string;
  result: {
    winner: string | null;
    isTie: boolean;
    winType: "runs" | "wickets" | "tie";
    winMarginValue: number;
    margin: string;
    summary: string;
    teamA: PostMatchTeamScore;
    teamB: PostMatchTeamScore;
    totals: {
      totalRuns: number;
      legalBalls: number;
      fours: number;
      sixes: number;
      boundaries: number;
      wickets: number;
      extras: number;
      dotBalls: number;
    };
  };
  playerOfTheMatch: PlayerOfTheMatch | null;
  awards: MatchAward[];
  records: MatchRecordItem[];
  historicalRecords: HistoricalRecordItem[];
  historicalBaselineCount: number;
  summary: {
    text: string;
    highlights: string[];
    source: "ai" | "deterministic";
  };
}

export interface MatchCompletedPayload {
  matchId: string;
  archiveMatchId: string | null;
  loopCount: number;
  result: string;
  report: PostMatchReport;
  timestamp: string;
}
