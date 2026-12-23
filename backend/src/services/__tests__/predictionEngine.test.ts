import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  assignPredictionsForUser,
  DIFFICULTY_POINTS,
  evaluatePredictionSettlement,
  generateEligiblePredictions,
  getFormatConfig,
  type MatchPredictionContext,
} from "../predictionEngine";

function baseCtx(overrides: Partial<MatchPredictionContext> = {}): MatchPredictionContext {
  return {
    matchId: "demo",
    loopCount: 10,
    status: "live",
    format: "T20",
    oversLimit: 20,
    innings: 1,
    battingTeam: "IND",
    bowlingTeam: "AUS",
    runs: 42,
    wickets: 1,
    legalBalls: 24, // 4.0 overs
    target: null,
    batters: [
      { name: "Virat Kohli", runs: 35, ballsFaced: 18, out: false },
      { name: "Rohit Sharma", runs: 12, ballsFaced: 10, out: true },
    ],
    bowlers: [{ name: "Mitchell Starc", wickets: 1, legalBalls: 12 }],
    activeBowler: "Mitchell Starc",
    ...overrides,
  };
}

describe("predictionEngine", () => {
  it("adapts format config cleanly for T10, T20, ODI, and Test", () => {
    assert.equal(getFormatConfig("T10", 10).powerplayEndOver, 3);
    assert.equal(getFormatConfig("T20", 20).powerplayEndOver, 6);
    assert.equal(getFormatConfig("ODI", 50).powerplayEndOver, 10);
    assert.equal(getFormatConfig("TEST", 90).powerplayEndOver, 0);
  });

  it("generates milestone, powerplay, bowler, team total, and next-over questions only when eligible", () => {
    const preds = generateEligiblePredictions(baseCtx());
    const ids = new Set(preds.map((p) => p.templateId));

    assert.ok(ids.has("next_over_runs"));
    assert.ok(ids.has("next_over_wicket"));
    assert.ok(ids.has("next_over_six"));
    assert.ok(ids.has("next_over_boundary"));
    assert.ok(ids.has("powerplay_wickets"));
    assert.ok(ids.has("batter_fifty"));
    assert.ok(ids.has("bowler_next_wicket"));
    assert.ok(ids.has("team_total_target"));

    // All rewards strictly follow 10 / 20 / 30 / 50 mapping
    for (const p of preds) {
      assert.equal(p.rewardPoints, DIFFICULTY_POINTS[p.difficulty]);
      assert.ok(p.options.length >= 2);
      const uniqueKeys = new Set(p.options.map((o) => o.optionKey));
      assert.equal(uniqueKeys.size, p.options.length);
    }
  });

  it("blocks milestone for dismissed batters, powerplay after PP, next over at end, and completed matches", () => {
    const dismissedFifty = generateEligiblePredictions(
      baseCtx({
        legalBalls: 72, // 12.0 overs (past powerplay)
        batters: [
          { name: "Virat Kohli", runs: 42, ballsFaced: 25, out: true }, // OUT!
          { name: "Rishabh Pant", runs: 80, ballsFaced: 42, out: false }, // Century eligible
        ],
      }),
    );
    assert.ok(!dismissedFifty.some((p) => p.templateId === "batter_fifty"));
    assert.ok(dismissedFifty.some((p) => p.templateId === "batter_century" && p.playerName === "Rishabh Pant"));
    assert.ok(!dismissedFifty.some((p) => p.templateId === "powerplay_wickets"));

    const finalOver = generateEligiblePredictions(
      baseCtx({ legalBalls: 117 }), // 19.3 overs, only 3 balls left
    );
    assert.ok(!finalOver.some((p) => p.templateId === "next_over_runs"));

    assert.equal(generateEligiblePredictions(baseCtx({ status: "completed" })).length, 0);
    assert.equal(generateEligiblePredictions(baseCtx({ status: "abandoned" })).length, 0);
  });

  it("generates chase winner and winning margin in late 2nd innings", () => {
    const chase = generateEligiblePredictions(
      baseCtx({
        innings: 2,
        target: 185,
        runs: 140,
        wickets: 4,
        legalBalls: 96, // 16.0 overs (24 balls remaining)
        battingTeam: "AUS",
        bowlingTeam: "IND",
      }),
    );
    assert.ok(chase.some((p) => p.templateId === "chase_winner"));
    assert.ok(chase.some((p) => p.templateId === "winning_margin"));
    assert.ok(chase.some((p) => p.templateId === "death_overs_boundaries"));
  });

  it("distributes personalized, balanced, stable 3–5 picks per user", () => {
    const pool = generateEligiblePredictions(baseCtx()).map((p, idx) => ({
      id: `pred-${idx}`,
      eventKey: p.eventKey,
      category: p.category,
      difficulty: p.difficulty,
      rewardPoints: p.rewardPoints,
      teamCode: p.teamCode,
      opponentCode: p.opponentCode,
      playerName: p.playerName,
    }));

    const userA1 = assignPredictionsForUser({ userId: "user-alpha", matchKey: "demo:10", pool, targetCount: 4 });
    const userA2 = assignPredictionsForUser({ userId: "user-alpha", matchKey: "demo:10", pool, targetCount: 4 });
    assert.deepEqual(userA1.map((x) => x.id), userA2.map((x) => x.id)); // stable across refreshes
    assert.equal(userA1.length, 4);

    // Balanced categories (no duplicates while distinct categories exist)
    const cats = new Set(userA1.map((x) => x.category));
    assert.ok(cats.size >= 3);

    // Favorite player boost puts Virat Kohli's milestone pick into assignment
    const fav = assignPredictionsForUser({
      userId: "user-beta",
      matchKey: "demo:10",
      pool,
      targetCount: 4,
      favoritePlayers: ["Virat Kohli"],
    });
    assert.ok(fav.some((x) => x.playerName === "Virat Kohli"));
  });

  it("settles next-over runs, wickets, six, fifty, chase winner, and voids abandoned matches deterministically", () => {
    const balls = [
      { innings: 1, over: 5, legal: true, runsOffBat: 4, totalRuns: 4, isWicket: false, batter: "Virat Kohli", bowler: "Pat Cummins" },
      { innings: 1, over: 5, legal: true, runsOffBat: 6, totalRuns: 6, isWicket: false, batter: "Virat Kohli", bowler: "Pat Cummins" },
      { innings: 1, over: 5, legal: true, runsOffBat: 1, totalRuns: 1, isWicket: false, batter: "Virat Kohli", bowler: "Pat Cummins" },
      { innings: 1, over: 5, legal: true, runsOffBat: 0, totalRuns: 0, isWicket: true, wicketType: "bowled", batter: "Rishabh Pant", bowler: "Pat Cummins" },
      { innings: 1, over: 5, legal: true, runsOffBat: 0, totalRuns: 0, isWicket: false, batter: "Hardik Pandya", bowler: "Pat Cummins" },
      { innings: 1, over: 5, legal: true, runsOffBat: 1, totalRuns: 1, isWicket: false, batter: "Hardik Pandya", bowler: "Pat Cummins" },
    ];
    const facts = {
      status: "live",
      innings: 1,
      balls,
      inn1Runs: 12,
      inn1Wickets: 1,
      inn2Runs: 0,
      inn2Wickets: 0,
      teamA: "IND",
      teamB: "AUS",
      winner: null,
    };

    const runsRes = evaluatePredictionSettlement(
      { type: "sum_total_runs_in_over", innings: 1, over: 5, lowMax: 5, midMax: 10 },
      facts,
    );
    assert.equal(runsRes?.outcome, "settled");
    assert.equal(runsRes?.winningOptionKey, "high");

    const wktRes = evaluatePredictionSettlement(
      { type: "any_wicket_in_over", innings: 1, over: 5 },
      facts,
    );
    assert.equal(wktRes?.winningOptionKey, "yes");

    const sixRes = evaluatePredictionSettlement(
      { type: "any_six_in_over", innings: 1, over: 5 },
      facts,
    );
    assert.equal(sixRes?.winningOptionKey, "yes");

    // Void on abandoned match
    const voidRes = evaluatePredictionSettlement(
      { type: "any_six_in_over", innings: 1, over: 6 },
      { ...facts, status: "abandoned", isAbandoned: true },
    );
    assert.equal(voidRes?.outcome, "void");
    assert.equal(voidRes?.winningOptionKey, null);

    // Batter fifty check
    const fiftyShort = evaluatePredictionSettlement(
      { type: "batter_reaches_runs", innings: 1, batter: "Rishabh Pant", targetRuns: 50 },
      facts,
    );
    assert.equal(fiftyShort?.outcome, "settled");
    assert.equal(fiftyShort?.winningOptionKey, "no");

    // Chase winner
    const chaseRes = evaluatePredictionSettlement(
      { type: "team_wins_match", targetTeam: "AUS" },
      { ...facts, status: "completed", winner: "AUS" },
    );
    assert.equal(chaseRes?.outcome, "settled");
    assert.equal(chaseRes?.winningOptionKey, "yes");
  });
});
