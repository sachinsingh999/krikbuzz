import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  computeHistoricalRecords,
  computePostMatchReport,
  type ReportBallRow,
} from "../postMatchEngine";
import { areReportNumbersGrounded } from "../postMatchService";

function makeBall(
  seq: number,
  overrides: Partial<ReportBallRow> & Pick<ReportBallRow, "innings" | "over_number" | "batter" | "bowler">,
): ReportBallRow {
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
  };
}

describe("postMatchEngine", () => {
  it("computes match result, totals, POTM, awards, and records accurately", () => {
    const balls: ReportBallRow[] = [];
    let seq = 1;

    // Innings 1 (IND): 2 overs
    // Over 1 by Starc: Rohit hits 4, 6, 4, 1, Kohli 2, 1 (18 runs)
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 4 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 6 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 4 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 1 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Virat Kohli", bowler: "Mitchell Starc", runs_off_bat: 2 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Virat Kohli", bowler: "Mitchell Starc", runs_off_bat: 1 }));

    // Over 2 by Hazlewood: 6 balls including a wide and a bye and a caught wicket (1+1+1+0+4+1+0 = 8)
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Rohit Sharma", bowler: "Josh Hazlewood", extra_type: "wide", extras: 1, total_runs: 1 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Rohit Sharma", bowler: "Josh Hazlewood", extra_type: "bye", extras: 1, total_runs: 1 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Rohit Sharma", bowler: "Josh Hazlewood", runs_off_bat: 1 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Virat Kohli", bowler: "Josh Hazlewood", runs_off_bat: 0 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Virat Kohli", bowler: "Josh Hazlewood", runs_off_bat: 4 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Virat Kohli", bowler: "Josh Hazlewood", runs_off_bat: 1 }));
    balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Rohit Sharma", bowler: "Josh Hazlewood", is_wicket: true, wicket_type: "caught" }));

    // Innings 2 (AUS): Bumrah bowls 2 tight overs (maiden over 1 + 2 wickets in over 2)
    // Over 1 (Bumrah): 6 dots (maiden!)
    for (let i = 0; i < 6; i++) {
      balls.push(makeBall(seq++, { innings: 2, over_number: 1, batter: "Travis Head", bowler: "Jasprit Bumrah", runs_off_bat: 0 }));
    }
    // Over 2 (Bumrah): 2 wickets + 4 singles + 1 run out (run out NOT credited to bowler!)
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Travis Head", bowler: "Jasprit Bumrah", is_wicket: true, wicket_type: "bowled" }));
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Mitchell Marsh", bowler: "Jasprit Bumrah", runs_off_bat: 1 }));
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Steve Smith", bowler: "Jasprit Bumrah", is_wicket: true, wicket_type: "lbw" }));
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Glenn Maxwell", bowler: "Jasprit Bumrah", runs_off_bat: 2 }));
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Glenn Maxwell", bowler: "Jasprit Bumrah", runs_off_bat: 1 }));
    balls.push(makeBall(seq++, { innings: 2, over_number: 2, batter: "Mitchell Marsh", bowler: "Jasprit Bumrah", is_wicket: true, wicket_type: "run out" }));

    const report = computePostMatchReport({
      matchId: "demo",
      archiveMatchId: "demo-match-099",
      loopCount: 99,
      title: "IND vs AUS",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      completedAt: "2026-12-22T10:00:00.000Z",
      balls,
      historicalMatches: [],
    });

    assert.equal(report.result.winner, "IND");
    assert.equal(report.result.winType, "runs");
    assert.equal(report.result.teamA.runs, 26);
    assert.equal(report.result.teamB.runs, 4);
    assert.equal(report.result.winMarginValue, 22);
    assert.equal(report.result.summary, "IND won by 22 runs");
    assert.equal(report.result.totals.fours, 3);
    assert.equal(report.result.totals.sixes, 1);
    assert.equal(report.result.totals.boundaries, 4);
    assert.equal(report.result.totals.extras, 2);
    assert.equal(report.result.totals.wickets, 4);

    // Bumrah took 2 credited wickets (run out NOT credited), 1 maiden, 2.0 overs, 4 runs
    const topWkt = report.awards.find((a) => a.id === "highest_wicket_taker");
    assert.ok(topWkt);
    assert.equal(topWkt.winners[0].name, "Jasprit Bumrah");
    assert.equal(topWkt.winners[0].valueLabel, "2/4");

    // Best economy (min 2 overs) qualifies only Bumrah (2.0 ov)
    const bestEcon = report.awards.find((a) => a.id === "best_economy");
    assert.ok(bestEcon);
    assert.equal(bestEcon.winners[0].name, "Jasprit Bumrah");
    assert.equal(bestEcon.winners[0].valueLabel, "2.00");

    // Most economical completed over should be Bumrah's maiden (0 runs, completed)
    const mostEconOver = report.records.find((r) => r.id === "most_economical_over");
    assert.ok(mostEconOver);
    assert.equal(mostEconOver.value, "0 runs");

    // Best batting SR (min 10 balls): nobody faced 10 balls -> omitted!
    assert.equal(report.awards.find((a) => a.id === "best_strike_rate"), undefined);

    // No historical matches -> historicalRecords MUST be empty (never invent all-time records!)
    assert.equal(report.historicalRecords.length, 0);

    // Bumrah is POTM with huge bowling + maiden + winning-side impact
    assert.equal(report.playerOfTheMatch?.name, "Jasprit Bumrah");
    assert.equal(report.summary.source, "deterministic");
  });

  it("handles tied awards fairly and excludes incomplete overs from most economical over", () => {
    const balls: ReportBallRow[] = [];
    let seq = 1;

    // Two batters both score exactly 20 off 12 balls (tied runs, tied SR, tied 4s)
    for (let i = 0; i < 6; i++) {
      balls.push(makeBall(seq++, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Pat Cummins", runs_off_bat: i < 2 ? 4 : 1 }));
    }
    for (let i = 0; i < 6; i++) {
      balls.push(makeBall(seq++, { innings: 1, over_number: 2, batter: "Rohit Sharma", bowler: "Adam Zampa", runs_off_bat: 2 }));
    }
    // Rohit: 24 (12), 2 fours. Make Kohli match 24 (12), 2 fours in Innings 1 over 3-4:
    for (let i = 0; i < 6; i++) {
      balls.push(makeBall(seq++, { innings: 1, over_number: 3, batter: "Virat Kohli", bowler: "Pat Cummins", runs_off_bat: i < 2 ? 4 : 1 }));
    }
    for (let i = 0; i < 6; i++) {
      balls.push(makeBall(seq++, { innings: 1, over_number: 4, batter: "Virat Kohli", bowler: "Adam Zampa", runs_off_bat: 2 }));
    }

    // Incomplete over in innings 2 (only 1 legal ball, 0 runs) -> MUST NOT beat completed overs!
    balls.push(makeBall(seq++, { innings: 2, over_number: 1, batter: "Travis Head", bowler: "Hardik Pandya", runs_off_bat: 0 }));

    const report = computePostMatchReport({
      matchId: "demo",
      archiveMatchId: "demo-match-100",
      loopCount: 100,
      title: "IND vs AUS",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      completedAt: "2026-12-22T10:05:00.000Z",
      balls,
    });

    const topScorer = report.awards.find((a) => a.id === "highest_run_scorer");
    assert.ok(topScorer);
    assert.equal(topScorer.tied, true);
    assert.deepEqual(
      topScorer.winners.map((w) => w.name),
      ["Rohit Sharma", "Virat Kohli"],
    );

    const mostEconOver = report.records.find((r) => r.id === "most_economical_over");
    assert.ok(mostEconOver);
    // Completed overs in inn 1 had 12 runs; incomplete 0-run over by Hardik Pandya MUST be excluded!
    assert.equal(mostEconOver.value, "12 runs");
    assert.ok(!mostEconOver.detail.includes("Hardik Pandya"));

    // No wickets taken -> highest wicket taker omitted
    assert.equal(report.awards.find((a) => a.id === "highest_wicket_taker"), undefined);
    // No sixes hit -> most sixes omitted
    assert.equal(report.awards.find((a) => a.id === "most_sixes"), undefined);
    // Nobody has both meaningful batting & bowling -> best all-rounder omitted
    assert.equal(report.awards.find((a) => a.id === "best_all_rounder"), undefined);
  });

  it("handles tied matches cleanly and verifies historical records only against stored matches", () => {
    const balls: ReportBallRow[] = [
      makeBall(1, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 4 }),
      makeBall(2, { innings: 2, over_number: 1, batter: "Travis Head", bowler: "Jasprit Bumrah", runs_off_bat: 4 }),
    ];

    const tieReport = computePostMatchReport({
      matchId: "demo",
      archiveMatchId: null,
      loopCount: 1,
      title: "IND vs AUS",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      completedAt: "2026-12-22T10:10:00.000Z",
      balls,
    });
    assert.equal(tieReport.result.isTie, true);
    assert.equal(tieReport.result.winner, null);
    assert.equal(tieReport.result.summary, "Match tied");

    // Verify historical comparison when beating prior run-win margin
    const histNewHigh = computeHistoricalRecords({
      teamA: "IND",
      teamB: "AUS",
      inn1Runs: 200,
      inn2Runs: 150,
      inn2Wickets: 8,
      winner: "IND",
      winType: "runs",
      winMarginValue: 50,
      historicalMatches: [
        { id: "m1", teamA: "IND", teamB: "AUS", inn1Runs: 180, inn2Runs: 165, inn2Wickets: 7 },
        { id: "m2", teamA: "IND", teamB: "AUS", inn1Runs: 160, inn2Runs: 161, inn2Wickets: 4 },
      ],
    });
    const runWinRec = histNewHigh.find((r) => r.id === "biggest_run_win");
    assert.ok(runWinRec);
    assert.equal(runWinRec.isNewRecord, true);
    assert.equal(runWinRec.comparedCount, 2);

    // Verify historical chase record when NOT beating prior best target
    const histChase = computeHistoricalRecords({
      teamA: "IND",
      teamB: "AUS",
      inn1Runs: 150,
      inn2Runs: 151,
      inn2Wickets: 5,
      winner: "AUS",
      winType: "wickets",
      winMarginValue: 5,
      historicalMatches: [
        { id: "m3", teamA: "IND", teamB: "AUS", inn1Runs: 190, inn2Runs: 191, inn2Wickets: 3 },
      ],
    });
    const chaseRec = histChase.find((r) => r.id === "biggest_successful_chase");
    assert.ok(chaseRec);
    assert.equal(chaseRec.isNewRecord, false);
    assert.equal(chaseRec.value, "Target 191");
  });

  it("rejects ungrounded numbers in AI post-match summaries", () => {
    const balls: ReportBallRow[] = [
      makeBall(1, { innings: 1, over_number: 1, batter: "Rohit Sharma", bowler: "Mitchell Starc", runs_off_bat: 6 }),
      makeBall(2, { innings: 2, over_number: 1, batter: "Travis Head", bowler: "Jasprit Bumrah", runs_off_bat: 4 }),
    ];
    const report = computePostMatchReport({
      matchId: "demo",
      archiveMatchId: "demo-match-101",
      loopCount: 101,
      title: "IND vs AUS",
      teamA: "IND",
      teamB: "AUS",
      oversLimit: 20,
      completedAt: "2026-12-22T10:15:00.000Z",
      balls,
    });
    const { summary: _s, ...base } = report;

    assert.equal(
      areReportNumbersGrounded("IND won by 2 runs after scoring 6 and holding AUS to 4.", base),
      true,
    );
    assert.equal(
      areReportNumbersGrounded("IND smashed 199 runs in front of 50000 fans.", base),
      false,
    );
  });
});
