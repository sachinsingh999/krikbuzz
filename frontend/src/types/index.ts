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

export interface MatchStatusPayload {
  matchId: string;
  status: MatchStatus;
  reason?: string | null;
  simulationMode: SimulationMode;
  simulationIntervalMs: number;
  loopCount: number;
  seq: number;
  timestamp: string;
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

export interface TeamPlayer {
  id?: string;
  name: string;
  role: "batter" | "bowler" | "allrounder" | "wicketkeeper";
  battingOrder: number;
  batRating: number;
  bowlRating: number;
  canBowl: boolean;
  isCaptain?: boolean;
  isWicketkeeper?: boolean;
  imageUrl?: string | null;
}

export interface InternationalTeam {
  id: string;
  code: string;
  name: string;
  membership: "full" | "associate";
  enabled?: boolean;
  logoUrl?: string | null;
  colors: { primary: string; secondary: string; jersey: string; collar: string };
  captain: string;
  wicketkeeper: string;
  homeVenues: string[];
  players: TeamPlayer[];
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

export interface MatchStartedPayload {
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
  loopCount?: number;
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

export interface NewsFeedItem {
  id: string;
  headline: string;
  category: "Live" | "Final" | "Innings" | "Milestone" | "Wicket";
  matchId: string;
  isArchive: boolean;
  createdAt: string;
  articleId?: string;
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
  priority: number;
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

export interface SeasonSummary {
  id: string;
  name: string;
  slug: string;
  status: "active" | "archived";
  startedAt: string;
  endedAt: string | null;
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

export interface TeamDetailsPayload {
  season: SeasonSummary;
  team: InternationalTeam;
  standing: TeamStandingRow | null;
  highestTotal: { runs: number; wickets: number; overs: string; vs: string; matchId: string } | null;
  leadingRunScorer: { name: string; runs: number; balls: number } | null;
  leadingWicketTaker: { name: string; wickets: number; runs: number } | null;
  matchHistory: Array<{
    id: string;
    title: string;
    teamA: string;
    teamB: string;
    status: string;
    inn1: string;
    inn2: string;
    result: string | null;
    completedAt: string | null;
  }>;
}

export interface HistoricalRecordsOverview {
  scope: string;
  completedMatchesCount: number;
  topRunScorer: { name: string; team: string; runs: number } | null;
  topWicketTaker: { name: string; team: string; wickets: number } | null;
  mostCenturies: { name: string; team: string; count: number } | null;
  mostFifties: { name: string; team: string; count: number } | null;
  mostSixes: { name: string; team: string; count: number } | null;
  mostPotm: { name: string; team: string; count: number } | null;
  bestBowlingFigures: { name: string; team: string; wickets: number; runs: number } | null;
  highestTeamTotal: { team: string; runs: number; wickets: number; matchId: string } | null;
  highestSuccessfulChase: { team: string; target: number; runs: number; matchId: string } | null;
  longestWinningStreak: { team: string; streak: number } | null;
}

export type DynamicPredictionCategory = "over" | "player" | "team" | "milestone" | "match";
export type DynamicPredictionDifficulty = "easy" | "medium" | "hard" | "expert";
export type DynamicPredictionStatus =
  | "created"
  | "open"
  | "locked"
  | "settled"
  | "void"
  | "cancelled";

export interface DynamicPredictionOption {
  optionKey: string;
  label: string;
}

export interface DynamicPredictionView {
  id: string;
  eventKey: string;
  matchId: string;
  loopCount: number;
  innings: number;
  templateId: string;
  category: DynamicPredictionCategory;
  format: string;
  questionText: string;
  difficulty: DynamicPredictionDifficulty;
  rewardPoints: number;
  playerName: string | null;
  teamCode: string | null;
  opponentCode: string | null;
  eventRef: string | null;
  status: DynamicPredictionStatus;
  opensAt: string;
  lockOver: number | null;
  lockInnings: number | null;
  winningOptionKey: string | null;
  settledAt: string | null;
  options: DynamicPredictionOption[];
  userPick?: {
    selectedOptionKey: string;
    status: "submitted" | "won" | "lost" | "void" | "cancelled";
    pointsAwarded: number;
    submittedAt: string;
  } | null;
  resultDetail?: string | null;
}

export interface UserPredictionStatsView {
  totalPoints: number;
  correctCount: number;
  incorrectCount: number;
  voidCount: number;
  accuracyPct: number;
  currentStreak: number;
  longestStreak: number;
}

export type LeaderboardScope = "match" | "daily" | "weekly" | "monthly" | "global";

export interface DynamicLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPct: number;
  currentStreak: number;
}

export interface PlayerProfilePayload {
  player: {
    id: string;
    name: string;
    role: "batter" | "bowler" | "allrounder" | "wicketkeeper";
    battingOrder: number;
    batRating: number;
    bowlRating: number;
    canBowl: boolean;
    isCaptain: boolean;
    isWicketkeeper: boolean;
    imageUrl: string | null;
  };
  team: {
    code: string;
    name: string;
    membership: "full" | "associate";
  };
  matchesPlayed: number;
  potmAwards: number;
  batting: {
    innings: number;
    runs: number;
    balls: number;
    notOuts: number;
    average: number | null;
    strikeRate: number;
    highestScore: string;
    fours: number;
    sixes: number;
    fifties: number;
    hundreds: number;
  };
  bowling: {
    innings: number;
    legalBalls: number;
    overs: string;
    runsConceded: number;
    wickets: number;
    dots: number;
    economy: number;
    average: number | null;
    bestFigures: string;
    threeWickets: number;
    fiveWickets: number;
  };
  recentMatches: Array<{
    matchKey: string;
    archiveMatchId: string | null;
    loopCount: number;
    opponent: string;
    status: string;
    result: string | null;
    bat: { runs: number; balls: number; out: boolean; fours: number; sixes: number } | null;
    bowl: { wickets: number; runs: number; overs: string } | null;
  }>;
  teammates: Array<{
    id: string;
    name: string;
    role: string;
    imageUrl: string | null;
  }>;
  news: Array<{
    id: string;
    headline: string;
    summary: string;
    category: string;
    publishedAt: string;
  }>;
}
