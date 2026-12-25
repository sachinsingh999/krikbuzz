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

export interface MatchStartedWsEvent {
  type: "match_started";
  matchId: string;
  matchCycleId: string;
  loopCount: number;
  teamA: string;
  teamB: string;
  title: string;
  venue: string;
  toss: {
    winner: string;
    decision: "bat" | "bowl";
    summary: string;
  };
  seq: number;
  timestamp: string;
}

export type MatchStatus =
  | "upcoming"
  | "scheduled"
  | "live"
  | "paused"
  | "innings_break"
  | "completed"
  | "abandoned"
  | "cancelled";

export type SimulationMode = "auto" | "manual";

export interface MatchStatusWsEvent {
  type: "match_status";
  matchId: string;
  status: MatchStatus;
  reason?: string | null;
  simulationMode: SimulationMode;
  simulationIntervalMs: number;
  loopCount: number;
  seq: number;
  timestamp: string;
}

export interface ChatModeratedWsEvent {
  type: "chat_moderated";
  matchId: string;
  messageId: string;
  hidden: boolean;
  deleted?: boolean;
}

export interface UpcomingFixture {
  id?: string;
  position: number;
  teamA: string;
  teamB: string;
  teamAName: string;
  teamBName: string;
  venue: string;
  format?: string;
  oversLimit?: number;
  scheduledAt?: string | null;
  status?: "scheduled" | "cancelled";
  tossWinner?: string | null;
  tossDecision?: "bat" | "bowl" | null;
  teamACaptain?: string | null;
  teamBCaptain?: string | null;
  teamAXi?: string[] | null;
  teamBXi?: string[] | null;
  teamABowlers?: string[] | null;
  teamBBowlers?: string[] | null;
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

export interface MatchCompletedWsEvent {
  type: "match_completed";
  matchId: string;
  archiveMatchId: string | null;
  loopCount: number;
  result: string;
  playerOfTheMatch: {
    name: string;
    team: string;
    impactScore: number;
    reason: string;
  } | null;
  report: PostMatchReport;
  timestamp: string;
}

export type NewsCategory = "batting" | "bowling" | "team" | "record" | "report";

export interface NewsArticle {
  id: string;
  eventKey: string;
  headline: string;
  summary: string;
  body: string;
  category: NewsCategory;
  milestoneType: string;
  priority: number; // 1 = normal, 2 = notable, 3 = major, 4 = record / breaking
  matchId: string;
  archiveMatchId: string | null;
  matchCycleId: string | null;
  loopCount: number;
  triggerSeq: number | null;
  playerName: string | null;
  teamCode: string | null;
  opponentCode: string | null;
  stats: Record<string, string | number | boolean | null>;
  source: "ai" | "template";
  publishedAt: string;
}

export interface NewsCreatedWsEvent {
  type: "news_created";
  matchId: string;
  article: NewsArticle;
}

export interface TeamStandingRow {
  rank: number;
  teamCode: string;
  teamName: string;
  membership: "full" | "associate";
  enabled: boolean;
  played: number;
  won: number;
  lost: number;
  tied: number;
  noResult: number;
  points: number;
  runsFor: number;
  legalBallsFor: number;
  oversFor: string;
  runsAgainst: number;
  legalBallsAgainst: number;
  oversAgainst: string;
  nrr: number;
  winPct: number;
  lastFive: Array<"W" | "L" | "T" | "NR">;
  streak: { type: "W" | "L" | "T" | "NR" | ""; count: number; label: string };
}

export interface StandingsUpdatedWsEvent {
  type: "standings_updated";
  matchId: string;
  seasonId: string;
  standings: TeamStandingRow[];
  timestamp: string;
}

export interface DynamicPredictionsUpdatedWsEvent {
  type: "dynamic_predictions_updated";
  matchId: string;
  loopCount: number;
  locked: number;
  settled: number;
  created: number;
  timestamp: string;
}

export interface MatchViewsWsEvent {
  type: "match_views";
  matchId: string;
  viewCount: number;
}

export type WsBroadcastEvent =
  | BallEvent
  | MatchResetEvent
  | MatchStartedWsEvent
  | MatchStatusWsEvent
  | CommentaryEvent
  | ChatWsEvent
  | ChatModeratedWsEvent
  | InningsSummaryEvent
  | LeaderboardWsEvent
  | MatchCompletedWsEvent
  | NewsCreatedWsEvent
  | StandingsUpdatedWsEvent
  | DynamicPredictionsUpdatedWsEvent
  | MatchViewsWsEvent;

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

export interface PostMatchPlayerEntry {
  name: string;
  team: string;
  batting: PostMatchPlayerBatting | null;
  bowling: PostMatchPlayerBowling | null;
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
  status: MatchStatus;
  innings: number;
  runs: number;
  wickets: number;
  overs: string;
  runRate: number;
  lastSeq: number;
  oversLimit?: number;
  loopCount?: number;
  matchCycleId?: string | null;
  format?: string;
  scheduledAt?: string | null;
  statusReason?: string | null;
  simulationMode?: SimulationMode;
  simulationIntervalMs?: number;
  venue?: string | null;
  toss?: {
    winner: string;
    decision: string;
    summary: string;
  } | null;
  result?: string | null;
  completedAt?: string | null;
  viewCount?: number;
  inningsScores?: InningsScoreSummary[];
}
