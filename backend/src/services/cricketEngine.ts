import type { ExtraType } from "../types";
import { computeRunRate, formatOvers, isLegalDelivery } from "./cricket";
import { getSquadForInternationalTeam } from "./internationalTeams";

export type MatchPhase = "powerplay" | "middle" | "death";

export type WicketType =
  | "bowled"
  | "caught"
  | "lbw"
  | "stumped"
  | "hit wicket"
  | "run out"
  | "obstructing the field"
  | "hit the ball twice"
  | "timed out"
  | "retired out";

export const BOWLER_CREDITED_DISMISSALS = new Set<string>([
  "bowled",
  "caught",
  "lbw",
  "stumped",
  "hit wicket",
]);

export const WIDE_ALLOWED_DISMISSALS = new Set<string>([
  "stumped",
  "run out",
  "hit wicket",
  "obstructing the field",
]);

export const NO_BALL_ALLOWED_DISMISSALS = new Set<string>([
  "run out",
  "obstructing the field",
  "hit the ball twice",
]);

export const FREE_HIT_ALLOWED_DISMISSALS = NO_BALL_ALLOWED_DISMISSALS;

export const SQUADS = {
  IND: {
    batters: [
      "Rohit Sharma",
      "Yashasvi Jaiswal",
      "Virat Kohli",
      "Suryakumar Yadav",
      "Rishabh Pant",
      "Hardik Pandya",
      "Ravindra Jadeja",
      "Axar Patel",
      "Kuldeep Yadav",
      "Jasprit Bumrah",
      "Arshdeep Singh",
    ],
    bowlers: [
      "Jasprit Bumrah",
      "Arshdeep Singh",
      "Hardik Pandya",
      "Kuldeep Yadav",
      "Axar Patel",
      "Ravindra Jadeja",
    ],
  },
  AUS: {
    batters: [
      "Travis Head",
      "Mitchell Marsh",
      "Steve Smith",
      "Glenn Maxwell",
      "Marcus Stoinis",
      "Tim David",
      "Josh Inglis",
      "Pat Cummins",
      "Mitchell Starc",
      "Adam Zampa",
      "Josh Hazlewood",
    ],
    bowlers: [
      "Mitchell Starc",
      "Josh Hazlewood",
      "Pat Cummins",
      "Adam Zampa",
      "Glenn Maxwell",
      "Marcus Stoinis",
    ],
  },
} as const;

export function getSquadForTeam(team: string): {
  batters: readonly string[];
  bowlers: readonly string[];
} {
  return getSquadForInternationalTeam(team);
}

export function getMatchPhase(legalBallsBeforeBall: number, oversLimit = 20): MatchPhase {
  const overNumber = Math.floor(Math.max(0, legalBallsBeforeBall) / 6) + 1;
  if (oversLimit >= 20) {
    if (overNumber <= 6) return "powerplay";
    if (overNumber <= 15) return "middle";
    return "death";
  }
  const ppEnd = Math.max(1, Math.round(oversLimit * 0.3));
  const midEnd = Math.max(ppEnd, Math.round(oversLimit * 0.75));
  if (overNumber <= ppEnd) return "powerplay";
  if (overNumber <= midEnd) return "middle";
  return "death";
}

export function getMaxFieldersOutsideCircle(phase: MatchPhase): number {
  return phase === "powerplay" ? 2 : 5;
}

export function getMaxLegalBallsPerBowler(oversLimit: number): number {
  // Standard T20 (20 overs) -> 4 overs (24 legal balls) per bowler.
  const maxOvers = Math.max(1, Math.ceil(oversLimit / 5));
  return maxOvers * 6;
}

export function isBowlerCreditedWicket(wicketType?: string | null): boolean {
  if (!wicketType) return false;
  return BOWLER_CREDITED_DISMISSALS.has(wicketType.toLowerCase());
}

export function isDismissalAllowed(
  extraType: ExtraType,
  isFreeHit: boolean,
  wicketType: string,
): boolean {
  const kind = wicketType.toLowerCase();
  if (extraType === "wide") return WIDE_ALLOWED_DISMISSALS.has(kind);
  if (extraType === "noball") return NO_BALL_ALLOWED_DISMISSALS.has(kind);
  if (isFreeHit) return FREE_HIT_ALLOWED_DISMISSALS.has(kind);
  return true;
}

export interface InningsEngineState {
  innings: 1 | 2;
  oversLimit: number;
  battingOrder: readonly string[];
  bowlingPool: readonly string[];
  target: number | null;
  runs: number;
  wickets: number;
  legalBalls: number;
  striker: string;
  nonStriker: string;
  nextBatterIndex: number;
  dismissed: string[];
  currentBowler: string;
  lastBowler: string | null;
  bowlerLegalBalls: Record<string, number>;
  overRunsChargedToBowler: number;
  maidenOvers: Record<string, number>;
  isFreeHit: boolean;
  partnershipRuns: number;
  partnershipBalls: number;
  completed: boolean;
  endReason: "all_out" | "overs_complete" | "target_reached" | null;
}

export interface DeliveryInput {
  runsOffBat: number;
  extraType?: ExtraType;
  extras?: number;
  /** Runs physically completed between the wickets (drives strike rotation). */
  completedRuns?: number;
  isWicket?: boolean;
  wicketType?: string;
  batter?: string;
  bowler?: string;
}

export interface AppliedDeliveryResult {
  nextState: InningsEngineState;
  delivery: {
    innings: 1 | 2;
    over: number;
    ballInOver: number;
    legal: boolean;
    batter: string;
    nonStriker: string;
    bowler: string;
    runsOffBat: number;
    extras: number;
    extraType: ExtraType;
    completedRuns: number;
    totalRuns: number;
    isWicket: boolean;
    wicketType: string | null;
    bowlerCreditedWicket: boolean;
    wasFreeHit: boolean;
    nextIsFreeHit: boolean;
    phase: MatchPhase;
    overCompleted: boolean;
    maidenOver: boolean;
    inningsCompleted: boolean;
    score: {
      runs: number;
      wickets: number;
      legalBalls: number;
      overs: string;
      runRate: number;
    };
  };
}

export function createInningsState(params: {
  innings: 1 | 2;
  battingOrder: readonly string[];
  bowlingPool: readonly string[];
  oversLimit?: number;
  target?: number | null;
}): InningsEngineState {
  const oversLimit = params.oversLimit ?? 20;
  return {
    innings: params.innings,
    oversLimit,
    battingOrder: params.battingOrder,
    bowlingPool: params.bowlingPool,
    target: params.target ?? null,
    runs: 0,
    wickets: 0,
    legalBalls: 0,
    striker: params.battingOrder[0] ?? "Batter 1",
    nonStriker: params.battingOrder[1] ?? "Batter 2",
    nextBatterIndex: 2,
    dismissed: [],
    currentBowler: params.bowlingPool[0] ?? "Bowler 1",
    lastBowler: null,
    bowlerLegalBalls: {},
    overRunsChargedToBowler: 0,
    maidenOvers: {},
    isFreeHit: false,
    partnershipRuns: 0,
    partnershipBalls: 0,
    completed: false,
    endReason: null,
  };
}

export function pickNextBowler(
  state: InningsEngineState,
  pool: readonly string[] = state.bowlingPool,
): string {
  const maxLegal = getMaxLegalBallsPerBowler(state.oversLimit);
  // Prefer bowlers under quota who did not bowl the immediately preceding over.
  const eligible = pool.filter(
    (name) =>
      name !== state.lastBowler && (state.bowlerLegalBalls[name] ?? 0) < maxLegal,
  );
  if (eligible.length > 0) {
    // Rotate evenly: pick the eligible bowler with the fewest legal balls bowled so far.
    return [...eligible].sort(
      (a, b) => (state.bowlerLegalBalls[a] ?? 0) - (state.bowlerLegalBalls[b] ?? 0),
    )[0];
  }
  // Fallback for ultra-short custom tests with tiny bowling pools
  const underQuota = pool.filter((name) => (state.bowlerLegalBalls[name] ?? 0) < maxLegal);
  if (underQuota.length > 0) return underQuota[0];
  return pool.find((name) => name !== state.lastBowler) ?? pool[0] ?? state.currentBowler;
}

function getNextEligibleBatter(
  battingOrder: readonly string[],
  startIndex: number,
  dismissed: Set<string>,
  activeNames: Set<string>,
): { batter: string | null; nextIndex: number } {
  let idx = startIndex;
  while (idx < battingOrder.length) {
    const candidate = battingOrder[idx];
    idx += 1;
    if (!dismissed.has(candidate) && !activeNames.has(candidate)) {
      return { batter: candidate, nextIndex: idx };
    }
  }
  return { batter: null, nextIndex: idx };
}

/**
 * Pure T20 delivery transition function.
 * Enforces legal vs. extra balls, free hits, valid dismissals, strike rotation,
 * bowler quotas/consecutive-over rule, maidens, partnerships, and chase completion.
 */
export function applyDelivery(
  state: InningsEngineState,
  input: DeliveryInput,
): AppliedDeliveryResult {
  const extraType: ExtraType = input.extraType ?? "none";
  const legal = isLegalDelivery(extraType);
  const defaultExtras = extraType === "wide" || extraType === "noball" ? 1 : 0;
  const extras = Math.max(0, input.extras ?? defaultExtras);
  const runsOffBat =
    extraType === "wide" || extraType === "bye" || extraType === "legbye"
      ? 0
      : Math.max(0, input.runsOffBat);
  const totalRuns = runsOffBat + extras;
  const wasFreeHit = state.isFreeHit;
  const phase = getMatchPhase(state.legalBalls, state.oversLimit);

  // Completed runs between wickets (drives strike rotation; boundaries/sixes do not cross).
  let completedRuns = input.completedRuns;
  if (completedRuns === undefined) {
    if (extraType === "bye" || extraType === "legbye") {
      completedRuns = extras;
    } else if (extraType === "wide") {
      completedRuns = Math.max(0, extras - 1);
    } else if (extraType === "noball") {
      completedRuns = runsOffBat === 4 || runsOffBat === 6 ? 0 : runsOffBat;
    } else {
      completedRuns = runsOffBat === 4 || runsOffBat === 6 ? 0 : runsOffBat;
    }
  }

  // Enforce legal dismissal rules on wides, no-balls, and free hits.
  let isWicket = Boolean(input.isWicket);
  let wicketType: string | null = isWicket ? (input.wicketType ?? "caught").toLowerCase() : null;
  if (isWicket && wicketType && !isDismissalAllowed(extraType, wasFreeHit, wicketType)) {
    isWicket = false;
    wicketType = null;
  }

  const bowlerCreditedWicket = isWicket && isBowlerCreditedWicket(wicketType);

  const over = Math.floor(state.legalBalls / 6) + 1;
  const ballInOver = legal ? (state.legalBalls % 6) + 1 : state.legalBalls % 6;

  // Respect explicit batter/bowler overrides (for admin/deterministic API calls)
  // only if batter hasn't already been dismissed.
  const dismissedSet = new Set(state.dismissed);
  const striker =
    input.batter && !dismissedSet.has(input.batter) ? input.batter : state.striker;
  const nonStriker =
    state.nonStriker !== striker
      ? state.nonStriker
      : (state.battingOrder.find((n) => n !== striker && !dismissedSet.has(n)) ?? state.nonStriker);
  const bowler = input.bowler ?? state.currentBowler;

  const nextRuns = state.runs + totalRuns;
  const nextWickets = Math.min(10, state.wickets + (isWicket ? 1 : 0));
  const nextLegalBalls = state.legalBalls + (legal ? 1 : 0);

  // Free hit activation & persistence:
  // - No-ball activates free hit for next delivery.
  // - Wide keeps existing free hit active.
  // - Legal delivery consumes free hit.
  let nextIsFreeHit = state.isFreeHit;
  if (extraType === "noball") {
    nextIsFreeHit = true;
  } else if (extraType === "wide") {
    nextIsFreeHit = state.isFreeHit;
  } else if (legal) {
    nextIsFreeHit = false;
  }

  // Runs charged to bowler (byes & leg-byes excluded).
  const runsChargedToBowler =
    extraType === "bye" || extraType === "legbye" ? 0 : totalRuns;
  const nextOverRunsCharged = state.overRunsChargedToBowler + runsChargedToBowler;

  const nextBowlerLegalBalls = { ...state.bowlerLegalBalls };
  if (legal) {
    nextBowlerLegalBalls[bowler] = (nextBowlerLegalBalls[bowler] ?? 0) + 1;
  }

  // Strike rotation & wicket replacement
  let nextStriker = striker;
  let nextNonStriker = nonStriker;
  let nextBatterIndex = state.nextBatterIndex;
  let nextPartnershipRuns = state.partnershipRuns + totalRuns;
  let nextPartnershipBalls = state.partnershipBalls + (extraType === "wide" ? 0 : 1);
  let noEligibleBatter = false;

  if (isWicket) {
    dismissedSet.add(striker);
    const active = new Set([nonStriker]);
    const incoming = getNextEligibleBatter(
      state.battingOrder,
      nextBatterIndex,
      dismissedSet,
      active,
    );
    nextBatterIndex = incoming.nextIndex;
    nextPartnershipRuns = 0;
    nextPartnershipBalls = 0;

    if (!incoming.batter) {
      noEligibleBatter = true;
    } else if (wicketType === "caught") {
      // Caught: incoming batter takes striker's end (prior to end-of-over swap).
      nextStriker = incoming.batter;
      nextNonStriker = nonStriker;
    } else if (completedRuns % 2 === 1) {
      nextStriker = nonStriker;
      nextNonStriker = incoming.batter;
    } else {
      nextStriker = incoming.batter;
      nextNonStriker = nonStriker;
    }
  } else if (completedRuns % 2 === 1) {
    nextStriker = nonStriker;
    nextNonStriker = striker;
  }

  const overCompleted = legal && nextLegalBalls > 0 && nextLegalBalls % 6 === 0;
  const nextMaidenOvers = { ...state.maidenOvers };
  let maidenOver = false;
  let nextLastBowler = state.lastBowler;
  let nextCurrentBowler = bowler;
  let finalOverRunsCharged = nextOverRunsCharged;

  if (overCompleted) {
    // End of over swaps strike.
    const tmp = nextStriker;
    nextStriker = nextNonStriker;
    nextNonStriker = tmp;

    if (nextOverRunsCharged === 0) {
      maidenOver = true;
      nextMaidenOvers[bowler] = (nextMaidenOvers[bowler] ?? 0) + 1;
    }
    finalOverRunsCharged = 0;
    nextLastBowler = bowler;
  }

  const maxLegalBalls = state.oversLimit * 6;
  const targetReached =
    state.innings === 2 && state.target !== null && nextRuns >= state.target;

  let endReason: InningsEngineState["endReason"] = null;
  if (targetReached) {
    endReason = "target_reached";
  } else if (nextWickets >= 10 || noEligibleBatter) {
    endReason = "all_out";
  } else if (nextLegalBalls >= maxLegalBalls) {
    endReason = "overs_complete";
  }

  const inningsCompleted = endReason !== null;

  const intermediateState: InningsEngineState = {
    ...state,
    runs: nextRuns,
    wickets: nextWickets,
    legalBalls: nextLegalBalls,
    striker: nextStriker,
    nonStriker: nextNonStriker,
    nextBatterIndex,
    dismissed: Array.from(dismissedSet),
    currentBowler: nextCurrentBowler,
    lastBowler: nextLastBowler,
    bowlerLegalBalls: nextBowlerLegalBalls,
    overRunsChargedToBowler: finalOverRunsCharged,
    maidenOvers: nextMaidenOvers,
    isFreeHit: nextIsFreeHit,
    partnershipRuns: nextPartnershipRuns,
    partnershipBalls: nextPartnershipBalls,
    completed: inningsCompleted,
    endReason,
  };

  if (overCompleted && !inningsCompleted) {
    intermediateState.currentBowler = pickNextBowler(intermediateState);
  }

  return {
    nextState: intermediateState,
    delivery: {
      innings: state.innings,
      over,
      ballInOver,
      legal,
      batter: striker,
      nonStriker,
      bowler,
      runsOffBat,
      extras,
      extraType,
      completedRuns,
      totalRuns,
      isWicket,
      wicketType,
      bowlerCreditedWicket,
      wasFreeHit,
      nextIsFreeHit,
      phase,
      overCompleted,
      maidenOver,
      inningsCompleted,
      score: {
        runs: nextRuns,
        wickets: nextWickets,
        legalBalls: nextLegalBalls,
        overs: formatOvers(nextLegalBalls),
        runRate: computeRunRate(nextRuns, nextLegalBalls),
      },
    },
  };
}

export function replayInningsState(params: {
  innings: 1 | 2;
  battingOrder: readonly string[];
  bowlingPool: readonly string[];
  oversLimit: number;
  target: number | null;
  history: DeliveryInput[];
}): InningsEngineState {
  let state = createInningsState({
    innings: params.innings,
    battingOrder: params.battingOrder,
    bowlingPool: params.bowlingPool,
    oversLimit: params.oversLimit,
    target: params.target,
  });
  for (const ball of params.history) {
    state = applyDelivery(state, ball).nextState;
  }
  return state;
}

export function computeMatchResult(params: {
  teamA: string;
  inn1Runs: number;
  teamB: string;
  inn2Runs: number;
  inn2Wickets: number;
}): { winner: string | null; margin: string; summary: string } {
  const { teamA, inn1Runs, teamB, inn2Runs, inn2Wickets } = params;
  if (inn2Runs > inn1Runs) {
    const wicketsLeft = Math.max(0, 10 - inn2Wickets);
    const label = wicketsLeft === 1 ? "wicket" : "wickets";
    return {
      winner: teamB,
      margin: `${wicketsLeft} ${label}`,
      summary: `${teamB} won by ${wicketsLeft} ${label}`,
    };
  }
  if (inn1Runs > inn2Runs) {
    const runDiff = inn1Runs - inn2Runs;
    const label = runDiff === 1 ? "run" : "runs";
    return {
      winner: teamA,
      margin: `${runDiff} ${label}`,
      summary: `${teamA} won by ${runDiff} ${label}`,
    };
  }
  return {
    winner: null,
    margin: "tie",
    summary: "Match tied",
  };
}

/**
 * Generates a realistic delivery weighted by match phase (powerplay / middle / death)
 * and free-hit rules.
 */
export function generatePhaseAwareDelivery(
  state: InningsEngineState,
  ratings?: { batRating?: number; bowlRating?: number },
): DeliveryInput {
  const phase = getMatchPhase(state.legalBalls, state.oversLimit);
  const r = Math.random();
  const batFactor = Math.max(0.7, Math.min(1.25, ratings?.batRating ?? 1.0));
  const bowlFactor = Math.max(0.75, Math.min(1.25, ratings?.bowlRating ?? 1.0));
  const edge = Math.max(0.75, Math.min(1.3, batFactor / bowlFactor));

  // Phase-specific base weights: [dot, 1, 2, 3, 4, 6, wide, noball, bye/lb, wicket]
  const raw =
    phase === "powerplay"
      ? [0.28, 0.28, 0.08, 0.01, 0.16, 0.07, 0.035, 0.015, 0.015, 0.055]
      : phase === "middle"
        ? [0.26, 0.38, 0.10, 0.02, 0.10, 0.04, 0.025, 0.01, 0.015, 0.05]
        : [0.20, 0.24, 0.09, 0.01, 0.16, 0.13, 0.04, 0.02, 0.02, 0.09];

  // Gently modulate boundaries & wickets by player-specific ratings, then normalize.
  const scaled = [
    raw[0] / edge,
    raw[1],
    raw[2],
    raw[3],
    raw[4] * edge,
    raw[5] * edge,
    raw[6],
    raw[7],
    raw[8],
    raw[9] / edge,
  ];
  const total = scaled.reduce((sum, w) => sum + w, 0);
  const weights = scaled.map((w) => w / total);

  let acc = 0;
  const hit = (i: number) => {
    acc += weights[i];
    return r < acc;
  };

  if (hit(0)) return { runsOffBat: 0, extraType: "none" };
  if (hit(1)) return { runsOffBat: 1, extraType: "none" };
  if (hit(2)) return { runsOffBat: 2, extraType: "none" };
  if (hit(3)) return { runsOffBat: 3, extraType: "none" };
  if (hit(4)) return { runsOffBat: 4, extraType: "none" };
  if (hit(5)) return { runsOffBat: 6, extraType: "none" };
  if (hit(6)) return { runsOffBat: 0, extraType: "wide", extras: 1, completedRuns: 0 };
  if (hit(7)) {
    const bat = Math.random() < 0.35 ? 1 : Math.random() < 0.2 ? 4 : 0;
    return { runsOffBat: bat, extraType: "noball", extras: 1 };
  }
  if (hit(8)) {
    const kind: ExtraType = Math.random() < 0.5 ? "bye" : "legbye";
    const runs = Math.random() < 0.25 ? 2 : 1;
    return { runsOffBat: 0, extraType: kind, extras: runs, completedRuns: runs };
  }

  // Wicket delivery — respect free hit!
  if (state.isFreeHit) {
    return Math.random() < 0.2
      ? { runsOffBat: 0, extraType: "none", isWicket: true, wicketType: "run out" }
      : { runsOffBat: Math.random() < 0.5 ? 4 : 6, extraType: "none" };
  }

  const wicketPool: WicketType[] = ["caught", "caught", "bowled", "lbw", "run out", "stumped"];
  const wkt = wicketPool[Math.floor(Math.random() * wicketPool.length)];
  return { runsOffBat: 0, extraType: "none", isWicket: true, wicketType: wkt };
}
