export type MatchFormat = "T10" | "T20" | "ODI" | "TEST";
export type PredictionCategory = "over" | "player" | "team" | "milestone" | "match";
export type PredictionDifficulty = "easy" | "medium" | "hard" | "expert";
export type DynamicPredictionStatus =
  | "created"
  | "open"
  | "locked"
  | "settled"
  | "void"
  | "cancelled";

export const DIFFICULTY_POINTS: Record<PredictionDifficulty, 10 | 20 | 30 | 50> = {
  easy: 10,
  medium: 20,
  hard: 30,
  expert: 50,
};

export interface PredictionOptionSpec {
  optionKey: string;
  label: string;
}

export interface PredictionTemplateSpec {
  id: string;
  category: PredictionCategory;
  title: string;
  promptTemplate: string;
  settlementRule: string;
  baseDifficulty: PredictionDifficulty;
  basePoints: 10 | 20 | 30 | 50;
  supportedFormats: MatchFormat[];
}

export const PREDICTION_TEMPLATES: PredictionTemplateSpec[] = [
  {
    id: "next_over_runs",
    category: "over",
    title: "Next Over Runs",
    promptTemplate: "How many runs will be scored in Over {over}?",
    settlementRule: "sum_total_runs_in_over",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI", "TEST"],
  },
  {
    id: "next_over_wicket",
    category: "over",
    title: "Wicket Next Over",
    promptTemplate: "Will a wicket fall in Over {over}?",
    settlementRule: "any_wicket_in_over",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI", "TEST"],
  },
  {
    id: "next_over_six",
    category: "over",
    title: "Six Next Over",
    promptTemplate: "Will there be a six in Over {over}?",
    settlementRule: "any_six_in_over",
    baseDifficulty: "hard",
    basePoints: 30,
    supportedFormats: ["T10", "T20", "ODI"],
  },
  {
    id: "next_over_boundary",
    category: "over",
    title: "Boundary Next Over",
    promptTemplate: "Will a boundary (4 or 6) be hit in Over {over}?",
    settlementRule: "any_boundary_in_over",
    baseDifficulty: "easy",
    basePoints: 10,
    supportedFormats: ["T10", "T20", "ODI", "TEST"],
  },
  {
    id: "powerplay_wickets",
    category: "team",
    title: "Powerplay Wickets",
    promptTemplate: "How many wickets will fall in the powerplay (Overs 1–{ppEnd})?",
    settlementRule: "wickets_in_over_range",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI"],
  },
  {
    id: "batter_fifty",
    category: "milestone",
    title: "Batter Fifty",
    promptTemplate: "Will {batter} reach 50 runs this innings?",
    settlementRule: "batter_reaches_runs",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI", "TEST"],
  },
  {
    id: "batter_century",
    category: "milestone",
    title: "Batter Century",
    promptTemplate: "Will {batter} reach 100 runs this innings?",
    settlementRule: "batter_reaches_runs",
    baseDifficulty: "expert",
    basePoints: 50,
    supportedFormats: ["T20", "ODI", "TEST"],
  },
  {
    id: "bowler_next_wicket",
    category: "player",
    title: "Bowler Wicket",
    promptTemplate: "Will {bowler} take another wicket in Over {over}?",
    settlementRule: "bowler_wicket_in_over",
    baseDifficulty: "hard",
    basePoints: 30,
    supportedFormats: ["T10", "T20", "ODI", "TEST"],
  },
  {
    id: "team_total_target",
    category: "team",
    title: "Innings Total",
    promptTemplate: "Will {team} score {threshold}+ runs in this innings?",
    settlementRule: "innings_total_gte",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI"],
  },
  {
    id: "death_overs_boundaries",
    category: "team",
    title: "Death Overs Boundaries",
    promptTemplate: "How many boundaries (4s & 6s) will be hit in Overs {startOver}–{endOver}?",
    settlementRule: "boundaries_in_over_range",
    baseDifficulty: "hard",
    basePoints: 30,
    supportedFormats: ["T10", "T20", "ODI"],
  },
  {
    id: "chase_winner",
    category: "match",
    title: "Run Chase Winner",
    promptTemplate: "Will {team} win the chase against {opponent}?",
    settlementRule: "team_wins_match",
    baseDifficulty: "medium",
    basePoints: 20,
    supportedFormats: ["T10", "T20", "ODI"],
  },
  {
    id: "winning_margin",
    category: "match",
    title: "Winning Margin",
    promptTemplate: "What will be the winning margin for {team}?",
    settlementRule: "match_winning_margin",
    baseDifficulty: "expert",
    basePoints: 50,
    supportedFormats: ["T10", "T20", "ODI"],
  },
];

export interface FormatConfig {
  format: MatchFormat;
  oversLimit: number;
  powerplayEndOver: number;
  deathStartOver: number;
  parRunRate: number;
}

export function getFormatConfig(formatRaw?: string, oversLimit = 20): FormatConfig {
  const f = (formatRaw ?? "T20").toUpperCase();
  if (f === "TEST") {
    return {
      format: "TEST",
      oversLimit: oversLimit || 90,
      powerplayEndOver: 0,
      deathStartOver: 0,
      parRunRate: 3.4,
    };
  }
  if (f === "T10" || oversLimit <= 10) {
    return {
      format: "T10",
      oversLimit: oversLimit || 10,
      powerplayEndOver: 3,
      deathStartOver: 8,
      parRunRate: 10.5,
    };
  }
  if (f === "ODI" || oversLimit >= 40) {
    return {
      format: "ODI",
      oversLimit: oversLimit || 50,
      powerplayEndOver: 10,
      deathStartOver: Math.max(11, (oversLimit || 50) - 9),
      parRunRate: 5.8,
    };
  }
  return {
    format: "T20",
    oversLimit: oversLimit || 20,
    powerplayEndOver: Math.min(6, Math.max(1, Math.floor(oversLimit * 0.3))),
    deathStartOver: Math.max(7, oversLimit - 4),
    parRunRate: 8.2,
  };
}

export interface PredictionContextBatter {
  name: string;
  runs: number;
  ballsFaced: number;
  out: boolean;
}

export interface PredictionContextBowler {
  name: string;
  wickets: number;
  legalBalls: number;
}

export interface MatchPredictionContext {
  matchId: string;
  loopCount: number;
  status: string;
  format: string;
  oversLimit: number;
  innings: 1 | 2;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  target: number | null;
  batters: PredictionContextBatter[];
  bowlers: PredictionContextBowler[];
  activeBowler: string | null;
}

export interface GeneratedPredictionSpec {
  eventKey: string;
  templateId: string;
  category: PredictionCategory;
  format: MatchFormat;
  innings: 1 | 2;
  questionText: string;
  parameters: Record<string, unknown>;
  settlementRule: Record<string, unknown>;
  difficulty: PredictionDifficulty;
  rewardPoints: 10 | 20 | 30 | 50;
  playerName: string | null;
  teamCode: string | null;
  opponentCode: string | null;
  eventRef: string;
  lockInnings: number | null;
  lockOver: number | null;
  options: PredictionOptionSpec[];
}

function roundToNearest5(n: number): number {
  return Math.max(5, Math.round(n / 5) * 5);
}

/**
 * Generates context-aware eligible predictions based on live match phase, format,
 * active players, milestones, target, and remaining deliveries.
 * Never generates predictions for completed, abandoned, or cancelled matches.
 */
export function generateEligiblePredictions(ctx: MatchPredictionContext): GeneratedPredictionSpec[] {
  if (
    ctx.status === "completed" ||
    ctx.status === "abandoned" ||
    ctx.status === "cancelled"
  ) {
    return [];
  }

  const cfg = getFormatConfig(ctx.format, ctx.oversLimit);
  const completedOvers = Math.floor(ctx.legalBalls / 6);
  const nextOver = completedOvers + 1;
  const maxBalls = cfg.oversLimit * 6;
  const ballsRemaining = Math.max(0, maxBalls - ctx.legalBalls);
  const crr = ctx.legalBalls > 0 ? (ctx.runs * 6) / ctx.legalBalls : cfg.parRunRate;
  const prefix = `${ctx.matchId}:L${ctx.loopCount}:I${ctx.innings}`;

  const out: GeneratedPredictionSpec[] = [];

  // 1. Next-over questions (only when a complete upcoming over remains)
  const hasCompleteUpcomingOver =
    completedOvers < cfg.oversLimit && ctx.wickets < 10 && ballsRemaining >= 6;
  const lockTargetOver = hasCompleteUpcomingOver ? nextOver + (ctx.legalBalls % 6 === 0 ? 0 : 1) : null;

  if (lockTargetOver !== null && lockTargetOver <= cfg.oversLimit) {
    const isT10 = cfg.format === "T10";
    const isOdi = cfg.format === "ODI";
    const lowMax = isOdi ? 4 : 5;
    const midMax = isT10 ? 12 : isOdi ? 8 : 10;

    out.push({
      eventKey: `${prefix}:next_over_runs:ov${lockTargetOver}`,
      templateId: "next_over_runs",
      category: "over",
      format: cfg.format,
      innings: ctx.innings,
      questionText: `How many runs will be scored in Over ${lockTargetOver}?`,
      parameters: { over: lockTargetOver, lowMax, midMax },
      settlementRule: { type: "sum_total_runs_in_over", innings: ctx.innings, over: lockTargetOver, lowMax, midMax },
      difficulty: "medium",
      rewardPoints: DIFFICULTY_POINTS.medium,
      playerName: null,
      teamCode: ctx.battingTeam,
      opponentCode: ctx.bowlingTeam,
      eventRef: `I${ctx.innings}-OV${lockTargetOver}`,
      lockInnings: ctx.innings,
      lockOver: lockTargetOver,
      options: [
        { optionKey: "low", label: `0–${lowMax} runs` },
        { optionKey: "mid", label: `${lowMax + 1}–${midMax} runs` },
        { optionKey: "high", label: `${midMax + 1}+ runs` },
      ],
    });

    out.push({
      eventKey: `${prefix}:next_over_wicket:ov${lockTargetOver}`,
      templateId: "next_over_wicket",
      category: "over",
      format: cfg.format,
      innings: ctx.innings,
      questionText: `Will a wicket fall in Over ${lockTargetOver}?`,
      parameters: { over: lockTargetOver },
      settlementRule: { type: "any_wicket_in_over", innings: ctx.innings, over: lockTargetOver },
      difficulty: "medium",
      rewardPoints: DIFFICULTY_POINTS.medium,
      playerName: null,
      teamCode: ctx.bowlingTeam,
      opponentCode: ctx.battingTeam,
      eventRef: `I${ctx.innings}-OV${lockTargetOver}`,
      lockInnings: ctx.innings,
      lockOver: lockTargetOver,
      options: [
        { optionKey: "yes", label: "Yes, wicket" },
        { optionKey: "no", label: "No wicket" },
      ],
    });

    if (cfg.format !== "TEST") {
      out.push({
        eventKey: `${prefix}:next_over_six:ov${lockTargetOver}`,
        templateId: "next_over_six",
        category: "over",
        format: cfg.format,
        innings: ctx.innings,
        questionText: `Will there be a six in Over ${lockTargetOver}?`,
        parameters: { over: lockTargetOver },
        settlementRule: { type: "any_six_in_over", innings: ctx.innings, over: lockTargetOver },
        difficulty: "hard",
        rewardPoints: DIFFICULTY_POINTS.hard,
        playerName: null,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I${ctx.innings}-OV${lockTargetOver}`,
        lockInnings: ctx.innings,
        lockOver: lockTargetOver,
        options: [
          { optionKey: "yes", label: "Yes, 6 hit" },
          { optionKey: "no", label: "No six" },
        ],
      });
    }

    out.push({
      eventKey: `${prefix}:next_over_boundary:ov${lockTargetOver}`,
      templateId: "next_over_boundary",
      category: "over",
      format: cfg.format,
      innings: ctx.innings,
      questionText: `Will a boundary (4 or 6) be hit in Over ${lockTargetOver}?`,
      parameters: { over: lockTargetOver },
      settlementRule: { type: "any_boundary_in_over", innings: ctx.innings, over: lockTargetOver },
      difficulty: "easy",
      rewardPoints: DIFFICULTY_POINTS.easy,
      playerName: null,
      teamCode: ctx.battingTeam,
      opponentCode: ctx.bowlingTeam,
      eventRef: `I${ctx.innings}-OV${lockTargetOver}`,
      lockInnings: ctx.innings,
      lockOver: lockTargetOver,
      options: [
        { optionKey: "yes", label: "Yes, 4 or 6" },
        { optionKey: "no", label: "No boundary" },
      ],
    });
  }

  // 2. Powerplay wickets question (ONLY during powerplay when overs remain in it)
  if (cfg.powerplayEndOver > 0 && completedOvers < cfg.powerplayEndOver - 1) {
    out.push({
      eventKey: `${prefix}:powerplay_wickets`,
      templateId: "powerplay_wickets",
      category: "team",
      format: cfg.format,
      innings: ctx.innings,
      questionText: `How many wickets will fall in the powerplay (Overs 1–${cfg.powerplayEndOver})?`,
      parameters: { startOver: 1, endOver: cfg.powerplayEndOver },
      settlementRule: {
        type: "wickets_in_over_range",
        innings: ctx.innings,
        startOver: 1,
        endOver: cfg.powerplayEndOver,
      },
      difficulty: "medium",
      rewardPoints: DIFFICULTY_POINTS.medium,
      playerName: null,
      teamCode: ctx.battingTeam,
      opponentCode: ctx.bowlingTeam,
      eventRef: `I${ctx.innings}-PP`,
      lockInnings: ctx.innings,
      lockOver: Math.min(cfg.powerplayEndOver, Math.max(nextOver + 1, 2)),
      options: [
        { optionKey: "0", label: "0 wickets" },
        { optionKey: "1-2", label: "1–2 wickets" },
        { optionKey: "3+", label: "3+ wickets" },
      ],
    });
  }

  // 3. Active batter milestone questions (never for dismissed batters!)
  for (const batter of ctx.batters) {
    if (batter.out) continue;
    const slug = batter.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");

    // Fifty: only 30..49 and at least 12 balls left in innings
    if (batter.runs >= 30 && batter.runs <= 49 && ballsRemaining >= 12) {
      const runsToGo = 50 - batter.runs;
      const diff: PredictionDifficulty = runsToGo <= 8 ? "easy" : "medium";
      out.push({
        eventKey: `${prefix}:batter_fifty:${slug}`,
        templateId: "batter_fifty",
        category: "milestone",
        format: cfg.format,
        innings: ctx.innings,
        questionText: `Will ${batter.name} (${batter.runs}*) reach 50 runs this innings?`,
        parameters: { batter: batter.name, targetRuns: 50, currentRuns: batter.runs },
        settlementRule: { type: "batter_reaches_runs", innings: ctx.innings, batter: batter.name, targetRuns: 50 },
        difficulty: diff,
        rewardPoints: DIFFICULTY_POINTS[diff],
        playerName: batter.name,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I${ctx.innings}-BAT-${slug}-50`,
        lockInnings: ctx.innings,
        lockOver: Math.min(cfg.oversLimit, completedOvers + 2),
        options: [
          { optionKey: "yes", label: "Yes, reaches 50" },
          { optionKey: "no", label: "No, falls short" },
        ],
      });
    }

    // Century: only 70..99 and not T10 and enough balls left
    if (
      cfg.format !== "T10" &&
      batter.runs >= 70 &&
      batter.runs <= 99 &&
      ballsRemaining >= 18
    ) {
      out.push({
        eventKey: `${prefix}:batter_century:${slug}`,
        templateId: "batter_century",
        category: "milestone",
        format: cfg.format,
        innings: ctx.innings,
        questionText: `Will ${batter.name} (${batter.runs}*) reach 100 runs this innings?`,
        parameters: { batter: batter.name, targetRuns: 100, currentRuns: batter.runs },
        settlementRule: { type: "batter_reaches_runs", innings: ctx.innings, batter: batter.name, targetRuns: 100 },
        difficulty: "expert",
        rewardPoints: DIFFICULTY_POINTS.expert,
        playerName: batter.name,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I${ctx.innings}-BAT-${slug}-100`,
        lockInnings: ctx.innings,
        lockOver: Math.min(cfg.oversLimit, completedOvers + 2),
        options: [
          { optionKey: "yes", label: "Yes, scores 100" },
          { optionKey: "no", label: "No, falls short" },
        ],
      });
    }
  }

  // 4. Bowler wicket question (when active bowler has >= 1 wicket & overs remain)
  if (lockTargetOver !== null && lockTargetOver <= cfg.oversLimit && ctx.activeBowler) {
    const bw = ctx.bowlers.find((b) => b.name === ctx.activeBowler);
    if (bw && bw.wickets >= 1) {
      const slug = bw.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
      out.push({
        eventKey: `${prefix}:bowler_wicket:${slug}:ov${lockTargetOver}`,
        templateId: "bowler_next_wicket",
        category: "player",
        format: cfg.format,
        innings: ctx.innings,
        questionText: `Will ${bw.name} (${bw.wickets}w) take another wicket in Over ${lockTargetOver}?`,
        parameters: { bowler: bw.name, over: lockTargetOver },
        settlementRule: {
          type: "bowler_wicket_in_over",
          innings: ctx.innings,
          bowler: bw.name,
          over: lockTargetOver,
        },
        difficulty: "hard",
        rewardPoints: DIFFICULTY_POINTS.hard,
        playerName: bw.name,
        teamCode: ctx.bowlingTeam,
        opponentCode: ctx.battingTeam,
        eventRef: `I${ctx.innings}-BWL-${slug}-OV${lockTargetOver}`,
        lockInnings: ctx.innings,
        lockOver: lockTargetOver,
        options: [
          { optionKey: "yes", label: "Yes, takes wicket" },
          { optionKey: "no", label: "No wicket" },
        ],
      });
    }
  }

  // 5. First-innings team total prediction (only while enough overs remain)
  if (
    ctx.innings === 1 &&
    cfg.format !== "TEST" &&
    completedOvers >= 2 &&
    completedOvers <= cfg.oversLimit - 4
  ) {
    const projected = ctx.runs + (ballsRemaining / 6) * (0.65 * crr + 0.35 * cfg.parRunRate);
    const threshold = roundToNearest5(projected);
    if (threshold > ctx.runs + 15) {
      out.push({
        eventKey: `${prefix}:team_total:${threshold}`,
        templateId: "team_total_target",
        category: "team",
        format: cfg.format,
        innings: 1,
        questionText: `Will ${ctx.battingTeam} score ${threshold}+ runs in Innings 1?`,
        parameters: { team: ctx.battingTeam, threshold },
        settlementRule: { type: "innings_total_gte", innings: 1, threshold },
        difficulty: "medium",
        rewardPoints: DIFFICULTY_POINTS.medium,
        playerName: null,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I1-TOTAL-${threshold}`,
        lockInnings: 1,
        lockOver: Math.min(cfg.oversLimit - 2, completedOvers + 3),
        options: [
          { optionKey: "yes", label: `Yes (${threshold}+)` },
          { optionKey: "no", label: `No (under ${threshold})` },
        ],
      });
    }
  }

  // 6. Death overs boundaries question
  if (
    cfg.deathStartOver > 0 &&
    completedOvers >= Math.max(1, cfg.deathStartOver - 3) &&
    completedOvers <= cfg.oversLimit - 2
  ) {
    const startOver = Math.max(cfg.deathStartOver, completedOvers + 1);
    const endOver = cfg.oversLimit;
    const span = endOver - startOver + 1;
    if (span >= 2) {
      const lowMax = Math.max(1, span - 1);
      const midMax = span * 2;
      out.push({
        eventKey: `${prefix}:death_boundaries:${startOver}-${endOver}`,
        templateId: "death_overs_boundaries",
        category: "team",
        format: cfg.format,
        innings: ctx.innings,
        questionText: `How many boundaries (4s & 6s) will be hit in Overs ${startOver}–${endOver}?`,
        parameters: { startOver, endOver, lowMax, midMax },
        settlementRule: {
          type: "boundaries_in_over_range",
          innings: ctx.innings,
          startOver,
          endOver,
          lowMax,
          midMax,
        },
        difficulty: "hard",
        rewardPoints: DIFFICULTY_POINTS.hard,
        playerName: null,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I${ctx.innings}-DEATH-${startOver}-${endOver}`,
        lockInnings: ctx.innings,
        lockOver: Math.min(endOver, startOver + 1),
        options: [
          { optionKey: "low", label: `0–${lowMax}` },
          { optionKey: "mid", label: `${lowMax + 1}–${midMax}` },
          { optionKey: "high", label: `${midMax + 1}+` },
        ],
      });
    }
  }

  // 7. Second-innings chase winner & winning margin
  if (ctx.innings === 2 && ctx.target !== null && ballsRemaining >= 6 && ctx.runs < ctx.target) {
    const runsNeeded = ctx.target - ctx.runs;
    const rrr = (runsNeeded * 6) / Math.max(1, ballsRemaining);
    const diff: PredictionDifficulty =
      rrr >= 11 || rrr <= 5.5 ? "hard" : "medium";

    out.push({
      eventKey: `${prefix}:chase_winner`,
      templateId: "chase_winner",
      category: "match",
      format: cfg.format,
      innings: 2,
      questionText: `Will ${ctx.battingTeam} chase down ${ctx.target} to beat ${ctx.bowlingTeam}?`,
      parameters: { team: ctx.battingTeam, opponent: ctx.bowlingTeam, target: ctx.target },
      settlementRule: { type: "team_wins_match", targetTeam: ctx.battingTeam },
      difficulty: diff,
      rewardPoints: DIFFICULTY_POINTS[diff],
      playerName: null,
      teamCode: ctx.battingTeam,
      opponentCode: ctx.bowlingTeam,
      eventRef: `I2-CHASE-WIN`,
      lockInnings: 2,
      lockOver: Math.min(cfg.oversLimit, completedOvers + 3),
      options: [
        { optionKey: "yes", label: `${ctx.battingTeam} wins` },
        { optionKey: "no", label: `${ctx.bowlingTeam} defends` },
      ],
    });

    if (ballsRemaining <= 36) {
      out.push({
        eventKey: `${prefix}:winning_margin`,
        templateId: "winning_margin",
        category: "match",
        format: cfg.format,
        innings: 2,
        questionText: "How close will the final match result be?",
        parameters: { team: ctx.battingTeam, opponent: ctx.bowlingTeam },
        settlementRule: { type: "match_winning_margin" },
        difficulty: "expert",
        rewardPoints: DIFFICULTY_POINTS.expert,
        playerName: null,
        teamCode: ctx.battingTeam,
        opponentCode: ctx.bowlingTeam,
        eventRef: `I2-MARGIN`,
        lockInnings: 2,
        lockOver: Math.min(cfg.oversLimit, completedOvers + 2),
        options: [
          { optionKey: "narrow_wickets", label: `${ctx.battingTeam} by 1–4 wkts` },
          { optionKey: "big_wickets", label: `${ctx.battingTeam} by 5+ wkts` },
          { optionKey: "defended", label: `${ctx.bowlingTeam} wins / Tie` },
        ],
      });
    }
  }

  return out;
}

/** Deterministic FNV-1a hash for stable per-user personalized question assignment. */
function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export interface AssignablePrediction {
  id: string;
  eventKey: string;
  category: PredictionCategory;
  difficulty: PredictionDifficulty;
  rewardPoints: number;
  teamCode: string | null;
  opponentCode: string | null;
  playerName: string | null;
}

/**
 * Selects 3–5 active predictions per user deterministically:
 * - Different users receive varied combinations of the same match pool.
 * - Balanced across categories (avoids repeating the same category when alternatives exist).
 * - Prioritizes favorite teams/players if supplied.
 * - Stable across page refreshes for the same user + match cycle.
 */
export function assignPredictionsForUser(params: {
  userId: string;
  matchKey: string;
  pool: AssignablePrediction[];
  targetCount?: number;
  favoriteTeams?: string[];
  favoritePlayers?: string[];
}): AssignablePrediction[] {
  const targetCount = Math.min(5, Math.max(3, params.targetCount ?? 4));
  const favTeams = new Set((params.favoriteTeams ?? []).map((t) => t.toUpperCase()));
  const favPlayers = new Set((params.favoritePlayers ?? []).map((p) => p.toLowerCase()));

  if (params.pool.length <= targetCount) {
    return [...params.pool];
  }

  const scored = params.pool.map((item) => {
    const hashScore = (stableHash(`${params.userId}:${params.matchKey}:${item.id}`) % 1000) / 1000;
    const teamBoost =
      (item.teamCode && favTeams.has(item.teamCode.toUpperCase())) ||
      (item.opponentCode && favTeams.has(item.opponentCode.toUpperCase()))
        ? 0.5
        : 0;
    const playerBoost =
      item.playerName && favPlayers.has(item.playerName.toLowerCase()) ? 0.6 : 0;
    return { item, score: hashScore + teamBoost + playerBoost };
  });

  scored.sort((a, b) => b.score - a.score);

  // Pass 1: pick one per distinct category for balanced diversity
  const picked: AssignablePrediction[] = [];
  const usedIds = new Set<string>();
  const usedCategories = new Set<PredictionCategory>();

  for (const s of scored) {
    if (picked.length >= targetCount) break;
    if (usedCategories.has(s.item.category)) continue;
    picked.push(s.item);
    usedIds.add(s.item.id);
    usedCategories.add(s.item.category);
  }

  // Pass 2: fill remaining slots up to targetCount
  for (const s of scored) {
    if (picked.length >= targetCount) break;
    if (usedIds.has(s.item.id)) continue;
    picked.push(s.item);
    usedIds.add(s.item.id);
  }

  return picked;
}

export interface SettlementBall {
  innings: number;
  over: number;
  legal: boolean;
  runsOffBat: number;
  totalRuns: number;
  isWicket: boolean;
  wicketType?: string | null;
  batter: string;
  bowler: string;
}

export interface SettlementMatchFacts {
  status: string;
  innings: number;
  balls: SettlementBall[];
  inn1Runs: number;
  inn1Wickets: number;
  inn2Runs: number;
  inn2Wickets: number;
  teamA: string;
  teamB: string;
  winner: string | null;
  marginType?: "runs" | "wickets" | "tie" | null;
  marginValue?: number | null;
  isAbandoned?: boolean;
}

export interface SettlementEvaluation {
  outcome: "settled" | "void";
  winningOptionKey: string | null;
  evidence: Record<string, unknown>;
  detail: string;
}

/**
 * Pure deterministic settlement evaluator grounded strictly in official ball-by-ball
 * and match facts (never AI!). Returns null if the event is not yet complete.
 */
export function evaluatePredictionSettlement(
  rule: Record<string, unknown>,
  facts: SettlementMatchFacts,
): SettlementEvaluation | null {
  const ruleType = String(rule.type ?? "");
  const isFinished = facts.status === "completed";
  const isAbandoned = Boolean(facts.isAbandoned) || facts.status === "abandoned" || facts.status === "cancelled";

  if (isAbandoned) {
    return {
      outcome: "void",
      winningOptionKey: null,
      evidence: { status: facts.status },
      detail: "Match abandoned/cancelled — prediction voided fairly.",
    };
  }

  const innings = Number(rule.innings ?? 1);
  const innBalls = facts.balls.filter((b) => b.innings === innings);

  if (ruleType === "sum_total_runs_in_over") {
    const over = Number(rule.over);
    const overBalls = innBalls.filter((b) => b.over === over);
    const legalCount = overBalls.filter((b) => b.legal).length;
    if (legalCount < 6 && !isFinished && facts.innings <= innings) return null;
    if (legalCount < 6) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { legalCount, over },
        detail: `Over ${over} did not complete (only ${legalCount} legal balls).`,
      };
    }
    const total = overBalls.reduce((s, b) => s + b.totalRuns, 0);
    const lowMax = Number(rule.lowMax ?? 5);
    const midMax = Number(rule.midMax ?? 10);
    const key = total <= lowMax ? "low" : total <= midMax ? "mid" : "high";
    return {
      outcome: "settled",
      winningOptionKey: key,
      evidence: { over, totalRuns: total },
      detail: `Over ${over} finished with ${total} run${total === 1 ? "" : "s"}.`,
    };
  }

  if (ruleType === "any_wicket_in_over") {
    const over = Number(rule.over);
    const overBalls = innBalls.filter((b) => b.over === over);
    const hasWicket = overBalls.some((b) => b.isWicket);
    const legalCount = overBalls.filter((b) => b.legal).length;
    if (hasWicket) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { over, wicket: true },
        detail: `Wicket fell in Over ${over}.`,
      };
    }
    if (legalCount >= 6) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { over, wicket: false },
        detail: `No wicket fell in Over ${over}.`,
      };
    }
    if (isFinished || facts.innings > innings) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { over, legalCount },
        detail: `Over ${over} ended incomplete without a wicket.`,
      };
    }
    return null;
  }

  if (ruleType === "any_six_in_over") {
    const over = Number(rule.over);
    const overBalls = innBalls.filter((b) => b.over === over);
    const hasSix = overBalls.some((b) => b.runsOffBat === 6);
    const legalCount = overBalls.filter((b) => b.legal).length;
    if (hasSix) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { over, six: true },
        detail: `A six was hit in Over ${over}.`,
      };
    }
    if (legalCount >= 6) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { over, six: false },
        detail: `No six was hit in Over ${over}.`,
      };
    }
    if (isFinished || facts.innings > innings) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { over, legalCount },
        detail: `Over ${over} ended incomplete without a six.`,
      };
    }
    return null;
  }

  if (ruleType === "any_boundary_in_over") {
    const over = Number(rule.over);
    const overBalls = innBalls.filter((b) => b.over === over);
    const hasBoundary = overBalls.some((b) => b.runsOffBat === 4 || b.runsOffBat === 6);
    const legalCount = overBalls.filter((b) => b.legal).length;
    if (hasBoundary) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { over, boundary: true },
        detail: `Boundary hit in Over ${over}.`,
      };
    }
    if (legalCount >= 6) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { over, boundary: false },
        detail: `No boundary hit in Over ${over}.`,
      };
    }
    if (isFinished || facts.innings > innings) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { over, legalCount },
        detail: `Over ${over} ended incomplete without a boundary.`,
      };
    }
    return null;
  }

  if (ruleType === "bowler_wicket_in_over") {
    const over = Number(rule.over);
    const bowler = String(rule.bowler ?? "");
    const overBalls = innBalls.filter((b) => b.over === over);
    if (overBalls.length === 0) {
      if (isFinished || facts.innings > innings) {
        return {
          outcome: "void",
          winningOptionKey: null,
          evidence: { over, bowler },
          detail: `Over ${over} was not bowled.`,
        };
      }
      return null;
    }
    const bowledByTarget = overBalls.filter((b) => b.bowler === bowler);
    if (bowledByTarget.length === 0 && (overBalls.filter((b) => b.legal).length >= 6 || isFinished)) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { over, bowler, reason: "different_bowler" },
        detail: `${bowler} did not bowl Over ${over} — voided.`,
      };
    }
    const tookWicket = bowledByTarget.some(
      (b) => b.isWicket && (b.wicketType ?? "").toLowerCase() !== "runout",
    );
    if (tookWicket) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { over, bowler, tookWicket: true },
        detail: `${bowler} took a wicket in Over ${over}.`,
      };
    }
    if (overBalls.filter((b) => b.legal).length >= 6) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { over, bowler, tookWicket: false },
        detail: `${bowler} went wicketless in Over ${over}.`,
      };
    }
    if (isFinished || facts.innings > innings) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { over, bowler },
        detail: `Over ${over} ended incomplete.`,
      };
    }
    return null;
  }

  if (ruleType === "batter_reaches_runs") {
    const batter = String(rule.batter ?? "");
    const targetRuns = Number(rule.targetRuns ?? 50);
    const batBalls = innBalls.filter((b) => b.batter === batter);
    const runs = batBalls.reduce((s, b) => s + b.runsOffBat, 0);
    if (runs >= targetRuns) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { batter, runs, targetRuns },
        detail: `${batter} reached ${runs} runs (target ${targetRuns}).`,
      };
    }
    const dismissed = innBalls.some((b) => b.isWicket && b.batter === batter);
    if (dismissed || isFinished || facts.innings > innings) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { batter, runs, targetRuns, dismissed },
        detail: `${batter} finished on ${runs} runs (short of ${targetRuns}).`,
      };
    }
    return null;
  }

  if (ruleType === "wickets_in_over_range") {
    const startOver = Number(rule.startOver ?? 1);
    const endOver = Number(rule.endOver ?? 6);
    const endBalls = innBalls.filter((b) => b.over === endOver).filter((b) => b.legal).length;
    const innDone = isFinished || facts.innings > innings;
    if (endBalls < 6 && !innDone) return null;
    const wkts = innBalls
      .filter((b) => b.over >= startOver && b.over <= endOver && b.isWicket)
      .length;
    const key = wkts === 0 ? "0" : wkts <= 2 ? "1-2" : "3+";
    return {
      outcome: "settled",
      winningOptionKey: key,
      evidence: { startOver, endOver, wickets: wkts },
      detail: `${wkts} wicket${wkts === 1 ? "" : "s"} fell in Overs ${startOver}–${endOver}.`,
    };
  }

  if (ruleType === "boundaries_in_over_range") {
    const startOver = Number(rule.startOver ?? 16);
    const endOver = Number(rule.endOver ?? 20);
    const innDone = isFinished || facts.innings > innings;
    const endBalls = innBalls.filter((b) => b.over === endOver).filter((b) => b.legal).length;
    if (endBalls < 6 && !innDone) return null;
    const boundaries = innBalls.filter(
      (b) =>
        b.over >= startOver &&
        b.over <= endOver &&
        (b.runsOffBat === 4 || b.runsOffBat === 6),
    ).length;
    const lowMax = Number(rule.lowMax ?? 3);
    const midMax = Number(rule.midMax ?? 8);
    const key = boundaries <= lowMax ? "low" : boundaries <= midMax ? "mid" : "high";
    return {
      outcome: "settled",
      winningOptionKey: key,
      evidence: { startOver, endOver, boundaries },
      detail: `${boundaries} boundaries hit in Overs ${startOver}–${endOver}.`,
    };
  }

  if (ruleType === "innings_total_gte") {
    const threshold = Number(rule.threshold ?? 160);
    const currentRuns = innings === 1 ? facts.inn1Runs : facts.inn2Runs;
    const innDone = isFinished || facts.innings > innings;
    if (currentRuns >= threshold) {
      return {
        outcome: "settled",
        winningOptionKey: "yes",
        evidence: { innings, runs: currentRuns, threshold },
        detail: `Innings ${innings} crossed ${threshold} (${currentRuns}).`,
      };
    }
    if (innDone) {
      return {
        outcome: "settled",
        winningOptionKey: "no",
        evidence: { innings, runs: currentRuns, threshold },
        detail: `Innings ${innings} finished on ${currentRuns} (under ${threshold}).`,
      };
    }
    return null;
  }

  if (ruleType === "team_wins_match") {
    if (!isFinished) return null;
    const targetTeam = String(rule.targetTeam ?? "");
    if (!facts.winner) {
      return {
        outcome: "void",
        winningOptionKey: null,
        evidence: { result: "tie" },
        detail: "Match ended in a tie — prediction voided.",
      };
    }
    const won = facts.winner === targetTeam;
    return {
      outcome: "settled",
      winningOptionKey: won ? "yes" : "no",
      evidence: { winner: facts.winner, targetTeam },
      detail: `${facts.winner} won the match.`,
    };
  }

  if (ruleType === "match_winning_margin") {
    if (!isFinished) return null;
    if (facts.winner === facts.teamB && facts.marginType === "wickets" && facts.marginValue != null) {
      const key = facts.marginValue <= 4 ? "narrow_wickets" : "big_wickets";
      return {
        outcome: "settled",
        winningOptionKey: key,
        evidence: { winner: facts.winner, marginType: "wickets", marginValue: facts.marginValue },
        detail: `${facts.teamB} won by ${facts.marginValue} wicket${facts.marginValue === 1 ? "" : "s"}.`,
      };
    }
    return {
      outcome: "settled",
      winningOptionKey: "defended",
      evidence: { winner: facts.winner, marginType: facts.marginType, marginValue: facts.marginValue },
      detail: facts.winner
        ? `${facts.winner} defended / won.`
        : "Match ended in a tie.",
    };
  }

  return null;
}
