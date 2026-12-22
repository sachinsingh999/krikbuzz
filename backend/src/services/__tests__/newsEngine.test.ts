import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildMatchCompletedNewsDrafts,
  createEmptyHistoricalSnapshot,
  detectBallMilestones,
  type NewsBallInput,
} from "../newsEngine";
import { areNewsNumbersGrounded } from "../newsService";
import { computePostMatchReport, type ReportBallRow } from "../postMatchEngine";

function makeNewsBall(
  seq: number,
  overrides: Partial<NewsBallInput> & Pick<NewsBallInput, "innings" | "over_number" | "batter" | "bowler">,
): NewsBallInput {
  const runsOffBat = overrides.runs_off_bat ?? 0;
  const extras = overrides.extras ?? 0;
  const extraType = overrides.extra_type ?? "none";
  const legal = overrides.legal ?? (extraType !== "wide" && extraType !== "noball");
  return {
    seq,
    innings: overrides.innings,
    over_number: overrides.over_number,
    ball_in_over: overrides.ball_in_over ?? ((seq - 1) % 6) + 1,
    legal,
    runs_off_bat: runsOffBat,
    extras,
    extra_type: extraType,
    total_runs: overrides.total_runs ?? runsOffBat + extras,
    is_wicket: overrides.is_wicket ?? false,
    wicket_type: overrides.wicket_type ?? null,
    batter: overrides.batter,
    bowler: overrides.bowler,
    score_runs: overrides.score_runs ?? 0,
    score_wickets: overrides.score_wickets ?? 0,
    score_overs: overrides.score_overs ?? "0.0",
  };
}

describe("newsEngine milestone & record detection", () => {
  it("detects half-century threshold crossing (48 -> 54) ONCE and does not duplicate on 55", () => {
    const balls: NewsBallInput[] = [];
    // Rohit hits eight 6s = 48 runs
    for (let i = 1; i <= 8; i++) {
      balls.push(
        makeNewsBall(i, {
          innings: 1,
          over_number: Math.ceil(i / 6),
          batter: "Rohit Sharma",
          bowler: "Mitchell Starc",
          runs_off_bat: 6,
        }),
      );
    }
    // Ball 9: 6 runs -> crosses 48 -> 54!
    balls.push(
      makeNewsBall(9, {
        innings: 1,
        over_number: 2,
        batter: "Rohit Sharma",
        bowler: "Mitchell Starc",
        runs_off_bat: 6,
      }),
    );

    const hist = createEmptyHistoricalSnapshot();
    hist.completedMatchesCount = 5;
    hist.fastestFifty = { name: "Virat Kohli", team: "IND", balls: 15 };

    const draftsAt54 = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "demo-cycle-001",
      loopCount: 1,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
      historical: hist,
    });

    const fifty = draftsAt54.find((d) => d.milestoneType === "bat_50");
    assert.ok(fifty, "expected bat_50 when crossing 48 -> 54");
    assert.equal(fifty.eventKey, "demo-cycle-001:i1:bat_50:Rohit Sharma");

    // Because 9 balls < 15 balls historical best, fastest_fifty MUST trigger!
    const fastest = draftsAt54.find((d) => d.milestoneType === "fastest_fifty");
    assert.ok(fastest, "expected fastest_fifty record");
    assert.equal(fastest.category, "record");

    // Ball 10: 1 run -> 54 -> 55 (MUST NOT re-trigger bat_50!)
    balls.push(
      makeNewsBall(10, {
        innings: 1,
        over_number: 2,
        batter: "Rohit Sharma",
        bowler: "Mitchell Starc",
        runs_off_bat: 1,
      }),
    );
    const draftsAt55 = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "demo-cycle-001",
      loopCount: 1,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
      historical: hist,
    });
    assert.equal(draftsAt55.find((d) => d.milestoneType === "bat_50"), undefined);
  });

  it("detects three consecutive boundaries and six sixes in an over", () => {
    const balls: NewsBallInput[] = [];
    for (let i = 1; i <= 6; i++) {
      balls.push(
        makeNewsBall(i, {
          innings: 1,
          over_number: 1,
          ball_in_over: i,
          batter: "Suryakumar Yadav",
          bowler: "Pat Cummins",
          runs_off_bat: 6,
        }),
      );
      if (i === 3) {
        const d3 = detectBallMilestones({
          matchId: "demo",
          matchCycleId: "c1",
          loopCount: 1,
          oversLimit: 20,
          battingTeam: "IND",
          bowlingTeam: "AUS",
          inningsBalls: [...balls],
        });
        assert.ok(d3.some((d) => d.milestoneType === "three_consecutive_boundaries"));
      }
    }

    const d6 = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c1",
      loopCount: 1,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
    });
    assert.ok(d6.some((d) => d.milestoneType === "six_sixes_over"));
  });

  it("detects hat-trick, 3w haul, and wicket maiden — excluding run-outs from bowler credit", () => {
    const balls: NewsBallInput[] = [
      makeNewsBall(1, { innings: 2, over_number: 1, ball_in_over: 1, batter: "Travis Head", bowler: "Rashid Khan", runs_off_bat: 0 }),
      makeNewsBall(2, { innings: 2, over_number: 1, ball_in_over: 2, batter: "Mitchell Marsh", bowler: "Rashid Khan", runs_off_bat: 0 }),
      makeNewsBall(3, { innings: 2, over_number: 1, ball_in_over: 3, batter: "Steve Smith", bowler: "Rashid Khan", runs_off_bat: 0 }),
      makeNewsBall(4, { innings: 2, over_number: 1, ball_in_over: 4, batter: "Glenn Maxwell", bowler: "Rashid Khan", is_wicket: true, wicket_type: "bowled" }),
      makeNewsBall(5, { innings: 2, over_number: 1, ball_in_over: 5, batter: "Marcus Stoinis", bowler: "Rashid Khan", is_wicket: true, wicket_type: "lbw" }),
      makeNewsBall(6, { innings: 2, over_number: 1, ball_in_over: 6, batter: "Tim David", bowler: "Rashid Khan", is_wicket: true, wicket_type: "caught" }),
    ];

    const drafts = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c2",
      loopCount: 2,
      oversLimit: 20,
      battingTeam: "AUS",
      bowlingTeam: "AFG",
      inningsBalls: balls,
    });

    assert.ok(drafts.some((d) => d.milestoneType === "hat_trick"));
    assert.ok(drafts.some((d) => d.milestoneType === "bowl_3w"));
    assert.ok(drafts.some((d) => d.milestoneType === "wicket_maiden"));
    assert.ok(drafts.some((d) => d.milestoneType === "batting_collapse"));

    // Replace middle wicket with run out -> MUST NOT detect hat-trick or 3w!
    const withRunOut = balls.map((b, i) => (i === 4 ? { ...b, wicket_type: "run out" } : b));
    const draftsRunOut = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c2",
      loopCount: 2,
      oversLimit: 20,
      battingTeam: "AUS",
      bowlingTeam: "AFG",
      inningsBalls: withRunOut,
    });
    assert.equal(draftsRunOut.find((d) => d.milestoneType === "hat_trick"), undefined);
    assert.equal(draftsRunOut.find((d) => d.milestoneType === "bowl_3w"), undefined);
  });

  it("detects team 100 crossing, strong powerplay, and match-completed articles", () => {
    const balls: NewsBallInput[] = [];
    // 6 overs, 11 runs each? No, 10x6s in over 1-2 = 60, plus 4s to reach 100
    let seq = 1;
    for (let ov = 1; ov <= 6; ov++) {
      for (let bi = 1; bi <= 6; bi++) {
        balls.push(
          makeNewsBall(seq++, {
            innings: 1,
            over_number: ov,
            ball_in_over: bi,
            batter: "Rohit Sharma",
            bowler: ov % 2 === 0 ? "Pat Cummins" : "Mitchell Starc",
            runs_off_bat: bi === 1 ? 4 : 2, // 14 runs/over -> 84 in PP
          }),
        );
      }
    }
    const ppDrafts = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c3",
      loopCount: 3,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
    });
    assert.ok(ppDrafts.some((d) => d.milestoneType === "strong_powerplay"));

    // Push past 100 on next 4 balls
    const hist = createEmptyHistoricalSnapshot();
    hist.completedMatchesCount = 2;
    hist.highestTeamTotal = { team: "ENG", runs: 95, wickets: 4, matchId: "old-1" };

    balls.push(
      makeNewsBall(seq++, { innings: 1, over_number: 7, ball_in_over: 1, batter: "Rohit Sharma", bowler: "Adam Zampa", runs_off_bat: 6 }),
      makeNewsBall(seq++, { innings: 1, over_number: 7, ball_in_over: 2, batter: "Rohit Sharma", bowler: "Adam Zampa", runs_off_bat: 6 }),
    );
    // 84 -> 90 -> 96 crosses historical best (95)!
    const recordDrafts = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c3",
      loopCount: 3,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
      historical: hist,
    });
    assert.ok(recordDrafts.some((d) => d.milestoneType === "highest_team_total"));

    // 96 -> 102 crosses team 100!
    balls.push(
      makeNewsBall(seq++, { innings: 1, over_number: 7, ball_in_over: 3, batter: "Rohit Sharma", bowler: "Adam Zampa", runs_off_bat: 6 }),
    );
    const hundredDrafts = detectBallMilestones({
      matchId: "demo",
      matchCycleId: "c3",
      loopCount: 3,
      oversLimit: 20,
      battingTeam: "IND",
      bowlingTeam: "AUS",
      inningsBalls: balls,
      historical: hist,
    });
    assert.ok(hundredDrafts.some((d) => d.milestoneType === "team_100"));

    // Match completion news drafts
    const reportBalls: ReportBallRow[] = [
      { seq: 1, innings: 1, over_number: 1, ball_in_over: 1, legal: true, runs_off_bat: 6, extras: 0, extra_type: "none", total_runs: 6, is_wicket: false, wicket_type: null, batter: "Rohit Sharma", bowler: "Mitchell Starc" },
      { seq: 2, innings: 2, over_number: 1, ball_in_over: 1, legal: true, runs_off_bat: 4, extras: 0, extra_type: "none", total_runs: 4, is_wicket: false, wicket_type: null, batter: "Travis Head", bowler: "Jasprit Bumrah" },
    ];
    const report = computePostMatchReport({
      matchId: "demo",
      archiveMatchId: "demo-match-003",
      loopCount: 3,
      title: "IND vs AUS",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      completedAt: "2026-12-22T12:00:00.000Z",
      balls: reportBalls,
    });
    const finalNews = buildMatchCompletedNewsDrafts(report);
    assert.ok(finalNews.some((d) => d.eventKey === "demo-cycle-003:match_final"));
    assert.ok(finalNews.some((d) => d.eventKey === "demo-cycle-003:potm"));
  });

  it("rejects ungrounded numbers in AI news enrichment", () => {
    const sample = { headline: "Rohit scores 54", stats: { runs: 54, balls: 28 } };
    assert.equal(areNewsNumbersGrounded("Rohit hit 54 off 28 deliveries.", sample), true);
    assert.equal(areNewsNumbersGrounded("Rohit hit 142 off 28 deliveries in front of 90000.", sample), false);
  });
});
