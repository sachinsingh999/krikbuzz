import assert from "node:assert/strict";
import test from "node:test";
import {
  applyFormResult,
  computeCumulativeNrr,
  computePointsAndTokens,
  effectiveLegalBallsForNrr,
  generateRoundRobinCycle,
  sortAndRankStandings,
} from "../standingsEngine";

test("points system: 2 win, 0 loss, 1 tie/no-result, 2/0 Super Over", () => {
  const win = computePointsAndTokens({
    teamA: "IND",
    teamB: "AUS",
    inn1Runs: 180,
    inn1Wickets: 5,
    inn1LegalBalls: 120,
    inn2Runs: 160,
    inn2Wickets: 8,
    inn2LegalBalls: 120,
    oversLimit: 20,
  });
  assert.equal(win.outcome, "team_a");
  assert.equal(win.teamAPoints, 2);
  assert.equal(win.teamBPoints, 0);
  assert.equal(win.includeInNrr, true);

  const tie = computePointsAndTokens({
    teamA: "IND",
    teamB: "AUS",
    inn1Runs: 170,
    inn1Wickets: 6,
    inn1LegalBalls: 120,
    inn2Runs: 170,
    inn2Wickets: 7,
    inn2LegalBalls: 120,
    oversLimit: 20,
  });
  assert.equal(tie.outcome, "tie");
  assert.equal(tie.teamAPoints, 1);
  assert.equal(tie.teamBPoints, 1);

  const superOver = computePointsAndTokens({
    teamA: "ENG",
    teamB: "NZ",
    inn1Runs: 170,
    inn1Wickets: 6,
    inn1LegalBalls: 120,
    inn2Runs: 170,
    inn2Wickets: 7,
    inn2LegalBalls: 120,
    oversLimit: 20,
    winner: "ENG",
    decidedBySuperOver: true,
  });
  assert.equal(superOver.outcome, "team_a");
  assert.equal(superOver.teamAPoints, 2);
  assert.equal(superOver.teamBPoints, 0);

  const nr = computePointsAndTokens({
    teamA: "PAK",
    teamB: "SL",
    inn1Runs: 80,
    inn1Wickets: 2,
    inn1LegalBalls: 50,
    inn2Runs: 0,
    inn2Wickets: 0,
    inn2LegalBalls: 0,
    oversLimit: 20,
    isNoResult: true,
  });
  assert.equal(nr.outcome, "no_result");
  assert.equal(nr.teamAPoints, 1);
  assert.equal(nr.teamBPoints, 1);
  assert.equal(nr.includeInNrr, false);
});

test("all-out teams use full allocated overs for cumulative NRR", () => {
  assert.equal(effectiveLegalBallsForNrr(90, 10, 20), 120);
  assert.equal(effectiveLegalBallsForNrr(90, 7, 20), 90);
  assert.equal(computeCumulativeNrr({ runsFor: 0, legalBallsFor: 0, runsAgainst: 0, legalBallsAgainst: 0 }), 0);

  // Match 1: 180 in 20 ov vs 120 all out in 15 ov (counts as 20 ov) => 9.000 - 6.000 = +3.000
  const nrr = computeCumulativeNrr({
    runsFor: 180,
    legalBallsFor: 120,
    runsAgainst: 120,
    legalBallsAgainst: effectiveLegalBallsForNrr(90, 10, 20),
  });
  assert.equal(nrr, 3);
});

test("ranking tiebreakers: points DESC -> wins DESC -> NRR DESC -> teamCode ASC", () => {
  const base = {
    membership: "full" as const,
    enabled: true,
    played: 4,
    tied: 0,
    noResult: 0,
    runsFor: 0,
    legalBallsFor: 0,
    oversFor: "0.0",
    runsAgainst: 0,
    legalBallsAgainst: 0,
    oversAgainst: "0.0",
    winPct: 0,
    lastFive: [] as Array<"W" | "L" | "T" | "NR">,
    streak: { type: "" as const, count: 0, label: "—" },
  };
  const ranked = sortAndRankStandings([
    { ...base, teamCode: "ZIM", teamName: "Zimbabwe", won: 2, lost: 2, points: 4, nrr: 0.5 },
    { ...base, teamCode: "AUS", teamName: "Australia", won: 2, lost: 2, points: 4, nrr: 0.5 },
    { ...base, teamCode: "IND", teamName: "India", won: 3, lost: 1, points: 6, nrr: 0.1 },
    { ...base, teamCode: "ENG", teamName: "England", won: 2, lost: 2, points: 4, nrr: 1.2 },
  ]);
  assert.deepEqual(
    ranked.map((r) => `${r.rank}:${r.teamCode}`),
    ["1:IND", "2:ENG", "3:AUS", "4:ZIM"],
  );
});

test("form tracks last 5 results and streaks accurately", () => {
  const r1 = applyFormResult({
    lastFive: ["W", "L", "W", "W", "W"],
    streakType: "W",
    streakCount: 3,
    token: "W",
  });
  assert.deepEqual(r1.lastFive, ["L", "W", "W", "W", "W"]);
  assert.equal(r1.streakType, "W");
  assert.equal(r1.streakCount, 4);

  const r2 = applyFormResult({
    lastFive: r1.lastFive,
    streakType: r1.streakType,
    streakCount: r1.streakCount,
    token: "L",
  });
  assert.deepEqual(r2.lastFive, ["W", "W", "W", "W", "L"]);
  assert.equal(r2.streakType, "L");
  assert.equal(r2.streakCount, 1);
});

test("round-robin cycle generates all 66 unique matchups for 12 teams", () => {
  const teams12 = ["IND", "AUS", "ENG", "PAK", "NZ", "SA", "SL", "BAN", "AFG", "WI", "ZIM", "IRE"];
  const cycle = generateRoundRobinCycle(teams12);
  assert.equal(cycle.length, 66);
  const seen = new Set<string>();
  for (const pair of cycle) {
    assert.notEqual(pair.teamA, pair.teamB);
    const key = [pair.teamA, pair.teamB].sort().join("::");
    assert.ok(!seen.has(key), `duplicate matchup ${key}`);
    seen.add(key);
  }
  assert.equal(seen.size, 66);
});
