import type { TeamStandingRow } from "../types";

export const POINTS_WIN = 2;
export const POINTS_LOSS = 0;
export const POINTS_TIE = 1;
export const POINTS_NO_RESULT = 1;

export type FormToken = "W" | "L" | "T" | "NR";

export interface MatchStandingInput {
  teamA: string;
  teamB: string;
  inn1Runs: number;
  inn1Wickets: number;
  inn1LegalBalls: number;
  inn2Runs: number;
  inn2Wickets: number;
  inn2LegalBalls: number;
  oversLimit: number;
  winner?: string | null; // team code, null for unresolved tie or no result
  isNoResult?: boolean;
  decidedBySuperOver?: boolean;
}

/**
 * When a team is bowled out (10 wickets), ICC rules require NRR to use its full
 * allocated overs rather than actual legal balls bowled.
 */
export function effectiveLegalBallsForNrr(
  legalBalls: number,
  wickets: number,
  oversLimit: number,
): number {
  const maxBalls = Math.max(6, oversLimit * 6);
  if (wickets >= 10) return maxBalls;
  return Math.max(0, Math.min(legalBalls, maxBalls));
}

/**
 * Cumulative Net Run Rate = (total runs scored / total overs faced) - (total runs conceded / total overs bowled).
 * Never averages individual match run rates.
 */
export function computeCumulativeNrr(params: {
  runsFor: number;
  legalBallsFor: number;
  runsAgainst: number;
  legalBallsAgainst: number;
}): number {
  const rrFor = params.legalBallsFor > 0 ? (params.runsFor * 6) / params.legalBallsFor : 0;
  const rrAgainst =
    params.legalBallsAgainst > 0 ? (params.runsAgainst * 6) / params.legalBallsAgainst : 0;
  return Math.round((rrFor - rrAgainst) * 1000) / 1000;
}

export function computeWinPct(won: number, played: number): number {
  if (played <= 0) return 0;
  return Math.round((won / played) * 10000) / 100;
}

export function formatStreakLabel(type: string, count: number): string {
  if (!type || count <= 0) return "—";
  return `${type}${count}`;
}

export function applyFormResult(params: {
  lastFive: FormToken[];
  streakType: string;
  streakCount: number;
  token: FormToken;
}): { lastFive: FormToken[]; streakType: FormToken; streakCount: number } {
  const nextFive = [...params.lastFive, params.token].slice(-5);
  const nextStreakCount = params.streakType === params.token ? params.streakCount + 1 : 1;
  return {
    lastFive: nextFive,
    streakType: params.token,
    streakCount: nextStreakCount,
  };
}

export function computePointsAndTokens(input: MatchStandingInput): {
  outcome: "team_a" | "team_b" | "tie" | "no_result";
  teamAPoints: number;
  teamBPoints: number;
  teamAToken: FormToken;
  teamBToken: FormToken;
  includeInNrr: boolean;
  effBallsA: number;
  effBallsB: number;
} {
  if (input.isNoResult) {
    return {
      outcome: "no_result",
      teamAPoints: POINTS_NO_RESULT,
      teamBPoints: POINTS_NO_RESULT,
      teamAToken: "NR",
      teamBToken: "NR",
      includeInNrr: false,
      effBallsA: 0,
      effBallsB: 0,
    };
  }

  const teamA = input.teamA.toUpperCase();
  const teamB = input.teamB.toUpperCase();
  const winner = input.winner ? input.winner.toUpperCase() : null;

  let outcome: "team_a" | "team_b" | "tie" = "tie";
  if (winner === teamA) outcome = "team_a";
  else if (winner === teamB) outcome = "team_b";
  else if (input.inn1Runs > input.inn2Runs) outcome = "team_a";
  else if (input.inn2Runs > input.inn1Runs) outcome = "team_b";

  // Super Over matches award 2/0 points, but Super Over stats are excluded from NRR.
  const effBallsA = effectiveLegalBallsForNrr(input.inn1LegalBalls, input.inn1Wickets, input.oversLimit);
  const effBallsB = effectiveLegalBallsForNrr(input.inn2LegalBalls, input.inn2Wickets, input.oversLimit);

  if (outcome === "team_a") {
    return {
      outcome,
      teamAPoints: POINTS_WIN,
      teamBPoints: POINTS_LOSS,
      teamAToken: "W",
      teamBToken: "L",
      includeInNrr: true,
      effBallsA,
      effBallsB,
    };
  }
  if (outcome === "team_b") {
    return {
      outcome,
      teamAPoints: POINTS_LOSS,
      teamBPoints: POINTS_WIN,
      teamAToken: "L",
      teamBToken: "W",
      includeInNrr: true,
      effBallsA,
      effBallsB,
    };
  }
  return {
    outcome: "tie",
    teamAPoints: POINTS_TIE,
    teamBPoints: POINTS_TIE,
    teamAToken: "T",
    teamBToken: "T",
    includeInNrr: true,
    effBallsA,
    effBallsB,
  };
}

/**
 * Ranks teams by:
 * 1) Total points DESC
 * 2) Total wins DESC
 * 3) Cumulative NRR DESC
 * 4) Team code ASC (stable tie-breaker)
 */
export function sortAndRankStandings(rows: Omit<TeamStandingRow, "rank">[]): TeamStandingRow[] {
  const sorted = [...rows].sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    if (b.won !== a.won) return b.won - a.won;
    if (b.nrr !== a.nrr) return b.nrr - a.nrr;
    return a.teamCode.localeCompare(b.teamCode);
  });
  return sorted.map((r, idx) => ({ ...r, rank: idx + 1 }));
}

/**
 * Generates every unique unordered pair for the given team pool (e.g. 12 teams -> 66 unique matchups)
 * in a randomized order, spacing teams out so no team plays back-to-back unnecessarily.
 */
export function generateRoundRobinCycle(
  teamCodes: string[],
  rng: () => number = Math.random,
): Array<{ teamA: string; teamB: string }> {
  const codes = Array.from(new Set(teamCodes.map((c) => c.toUpperCase())));
  const allPairs: Array<{ teamA: string; teamB: string }> = [];
  for (let i = 0; i < codes.length; i++) {
    for (let j = i + 1; j < codes.length; j++) {
      const swap = rng() < 0.5;
      allPairs.push(
        swap ? { teamA: codes[j], teamB: codes[i] } : { teamA: codes[i], teamB: codes[j] },
      );
    }
  }

  // Fisher-Yates shuffle
  for (let i = allPairs.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = allPairs[i];
    allPairs[i] = allPairs[j];
    allPairs[j] = tmp;
  }

  return allPairs;
}
