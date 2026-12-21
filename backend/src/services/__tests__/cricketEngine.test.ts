import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  applyDelivery,
  computeMatchResult,
  createInningsState,
  getMatchPhase,
  getMaxFieldersOutsideCircle,
  getMaxLegalBallsPerBowler,
  pickNextBowler,
  SQUADS,
} from "../cricketEngine";
import { bucketForRuns, scorePrediction } from "../predictions";

function freshInnings(innings: 1 | 2 = 1, oversLimit = 20, target: number | null = null) {
  return createInningsState({
    innings,
    oversLimit,
    target,
    battingOrder: innings === 1 ? SQUADS.IND.batters : SQUADS.AUS.batters,
    bowlingPool: innings === 1 ? SQUADS.AUS.bowlers : SQUADS.IND.bowlers,
  });
}

describe("CricketEngine T20 rules", () => {
  it("completes an over after exactly 6 legal balls (ignoring wides & no-balls)", () => {
    let state = freshInnings();
    const seq = [
      { runsOffBat: 1, extraType: "none" as const },
      { runsOffBat: 4, extraType: "none" as const },
      { runsOffBat: 0, extraType: "wide" as const, extras: 1 },
      { runsOffBat: 0, extraType: "none" as const },
      { runsOffBat: 0, extraType: "noball" as const, extras: 1 },
      { runsOffBat: 6, extraType: "none" as const },
      { runsOffBat: 2, extraType: "none" as const },
      { runsOffBat: 0, extraType: "none" as const, isWicket: true, wicketType: "bowled" },
    ];
    let last = applyDelivery(state, seq[0]);
    for (const d of seq) {
      last = applyDelivery(state, d);
      state = last.nextState;
    }
    assert.equal(last.delivery.score.legalBalls, 6);
    assert.equal(last.delivery.score.overs, "1.0");
    assert.equal(last.delivery.score.runs, 15);
    assert.equal(last.delivery.score.wickets, 1);
    assert.equal(last.delivery.overCompleted, true);
  });

  it("handles wide without consuming legal ball or incrementing partnership balls", () => {
    const start = freshInnings();
    const res = applyDelivery(start, { runsOffBat: 0, extraType: "wide", extras: 1 });
    assert.equal(res.delivery.legal, false);
    assert.equal(res.delivery.totalRuns, 1);
    assert.equal(res.nextState.legalBalls, 0);
    assert.equal(res.nextState.partnershipBalls, 0);
    assert.equal(res.nextState.partnershipRuns, 1);
  });

  it("activates free hit on no-ball, keeps it alive on wide, clears on legal ball", () => {
    let state = freshInnings();
    const nb = applyDelivery(state, { runsOffBat: 4, extraType: "noball", extras: 1 });
    assert.equal(nb.delivery.totalRuns, 5);
    assert.equal(nb.nextState.isFreeHit, true);

    const wd = applyDelivery(nb.nextState, { runsOffBat: 0, extraType: "wide", extras: 1 });
    assert.equal(wd.nextState.isFreeHit, true);

    // Ordinary caught/bowled/lbw MUST be prevented on free hit!
    const fhCaught = applyDelivery(wd.nextState, {
      runsOffBat: 0,
      extraType: "none",
      isWicket: true,
      wicketType: "caught",
    });
    assert.equal(fhCaught.delivery.isWicket, false);
    assert.equal(fhCaught.nextState.isFreeHit, false);
  });

  it("allows run out on free hit and does NOT credit bowler with wicket", () => {
    const state = { ...freshInnings(), isFreeHit: true };
    const ro = applyDelivery(state, {
      runsOffBat: 0,
      extraType: "none",
      isWicket: true,
      wicketType: "run out",
    });
    assert.equal(ro.delivery.isWicket, true);
    assert.equal(ro.delivery.bowlerCreditedWicket, false);
    assert.equal(ro.nextState.wickets, 1);
  });

  it("rotates strike on odd completed runs and at end of over", () => {
    const start = freshInnings();
    const opener1 = start.striker;
    const opener2 = start.nonStriker;

    // 1 run swaps strike
    const b1 = applyDelivery(start, { runsOffBat: 1, extraType: "none" });
    assert.equal(b1.nextState.striker, opener2);
    assert.equal(b1.nextState.nonStriker, opener1);

    // Normal boundary 4 does NOT swap strike
    const b2 = applyDelivery(b1.nextState, { runsOffBat: 4, extraType: "none" });
    assert.equal(b2.nextState.striker, opener2);

    // Finish over with dots -> end of over swaps strike back to opener1
    let st = b2.nextState;
    for (let i = 0; i < 4; i++) {
      st = applyDelivery(st, { runsOffBat: 0, extraType: "none" }).nextState;
    }
    assert.equal(st.striker, opener1);
    assert.equal(st.nonStriker, opener2);
  });

  it("prevents dismissed batters from returning", () => {
    const start = freshInnings();
    const dismissedBatter = start.striker;
    const afterOut = applyDelivery(start, {
      runsOffBat: 0,
      extraType: "none",
      isWicket: true,
      wicketType: "caught",
    });
    assert.equal(afterOut.nextState.dismissed.includes(dismissedBatter), true);
    assert.notEqual(afterOut.nextState.striker, dismissedBatter);
    assert.notEqual(afterOut.nextState.nonStriker, dismissedBatter);
  });

  it("enforces bowler max 4 overs (24 legal balls) and no consecutive overs", () => {
    assert.equal(getMaxLegalBallsPerBowler(20), 24);
    let state = freshInnings();
    const firstBowler = state.currentBowler;

    // Bowl 1 full maiden over (6 dots)
    let res = applyDelivery(state, { runsOffBat: 0, extraType: "none" });
    for (let i = 0; i < 6; i++) {
      res = applyDelivery(state, { runsOffBat: 0, extraType: "none" });
      state = res.nextState;
    }
    assert.equal(res.delivery.maidenOver, true);
    assert.equal(state.maidenOvers[firstBowler], 1);
    assert.notEqual(state.currentBowler, firstBowler);

    // Max out bowler quota and confirm pickNextBowler skips them
    const maxed = {
      ...state,
      lastBowler: null,
      bowlerLegalBalls: { [firstBowler]: 24 },
    };
    assert.notEqual(pickNextBowler(maxed), firstBowler);
  });

  it("tracks T20 phases and fielding restrictions", () => {
    assert.equal(getMatchPhase(0, 20), "powerplay");
    assert.equal(getMaxFieldersOutsideCircle("powerplay"), 2);
    assert.equal(getMatchPhase(36, 20), "middle");
    assert.equal(getMaxFieldersOutsideCircle("middle"), 5);
    assert.equal(getMatchPhase(90, 20), "death");
    assert.equal(getMaxFieldersOutsideCircle("death"), 5);
  });

  it("ends innings immediately on 120 legal balls, 10 wickets, or chase target reached", () => {
    // 1. Target reached mid-over
    const chase = createInningsState({
      innings: 2,
      oversLimit: 20,
      target: 100,
      battingOrder: SQUADS.AUS.batters,
      bowlingPool: SQUADS.IND.bowlers,
    });
    const almostThere = { ...chase, runs: 96, legalBalls: 50 };
    const winBall = applyDelivery(almostThere, { runsOffBat: 4, extraType: "none" });
    assert.equal(winBall.delivery.inningsCompleted, true);
    assert.equal(winBall.nextState.endReason, "target_reached");

    // 2. All out on 10th wicket
    const nineDown = { ...freshInnings(), wickets: 9, nextBatterIndex: 11 };
    const allOut = applyDelivery(nineDown, {
      runsOffBat: 0,
      extraType: "none",
      isWicket: true,
      wicketType: "lbw",
    });
    assert.equal(allOut.delivery.inningsCompleted, true);
    assert.equal(allOut.nextState.endReason, "all_out");

    // 3. 120 legal balls
    const lastBall = { ...freshInnings(), legalBalls: 119 };
    const finished = applyDelivery(lastBall, { runsOffBat: 1, extraType: "none" });
    assert.equal(finished.delivery.inningsCompleted, true);
    assert.equal(finished.nextState.endReason, "overs_complete");
  });

  it("computes correct match winner and margins", () => {
    assert.equal(
      computeMatchResult({ teamA: "IND", inn1Runs: 166, teamB: "AUS", inn2Runs: 167, inn2Wickets: 4 }).summary,
      "AUS won by 6 wickets",
    );
    assert.equal(
      computeMatchResult({ teamA: "IND", inn1Runs: 166, teamB: "AUS", inn2Runs: 150, inn2Wickets: 8 }).summary,
      "IND won by 16 runs",
    );
    assert.equal(
      computeMatchResult({ teamA: "IND", inn1Runs: 166, teamB: "AUS", inn2Runs: 166, inn2Wickets: 8 }).summary,
      "Match tied",
    );
  });

  it("scores Krikbuzz prediction buckets accurately (10 exact / 3 adjacent / 0)", () => {
    assert.equal(bucketForRuns(5), "0-5");
    assert.equal(bucketForRuns(6), "6-10");
    assert.equal(bucketForRuns(11), "11+");
    assert.equal(scorePrediction("0-5", 4), 10);
    assert.equal(scorePrediction("6-10", 4), 3);
    assert.equal(scorePrediction("11+", 4), 0);
  });
});
