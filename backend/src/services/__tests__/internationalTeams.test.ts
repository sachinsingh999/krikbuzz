import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  generateFixtureQueue,
  getSquadForInternationalTeam,
  getTeamByCode,
  INTERNATIONAL_TEAMS,
  listInternationalTeams,
  pickNextFixture,
  setTeamEnabledState,
  simulateToss,
} from "../internationalTeams";

function makeSeededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("internationalTeams & match rotation", () => {
  it("includes all 12 ICC full members plus 8 associate teams with valid Playing XIs", () => {
    const teams = listInternationalTeams();
    assert.equal(teams.length, 20);

    const requiredFull = ["IND", "AUS", "ENG", "PAK", "NZ", "SA", "SL", "BAN", "AFG", "WI", "ZIM", "IRE"];
    const requiredAssoc = ["NEP", "NED", "SCO", "USA", "CAN", "UAE", "OMA", "NAM"];
    const codes = new Set(teams.map((t) => t.code));

    for (const c of requiredFull) {
      assert.ok(codes.has(c), `missing full member ${c}`);
      assert.equal(getTeamByCode(c).membership, "full");
    }
    for (const c of requiredAssoc) {
      assert.ok(codes.has(c), `missing associate ${c}`);
      assert.equal(getTeamByCode(c).membership, "associate");
    }

    for (const team of teams) {
      assert.equal(team.players.length, 11, `${team.code} must have 11 players`);
      assert.ok(team.captain, `${team.code} must have a captain`);
      assert.ok(team.wicketkeeper, `${team.code} must have a wicketkeeper`);
      assert.ok(team.homeVenues.length >= 1, `${team.code} must have at least 1 venue`);
      const squad = getSquadForInternationalTeam(team.code);
      assert.equal(squad.batters.length, 11);
      assert.ok(squad.bowlers.length >= 5, `${team.code} must have >= 5 eligible bowlers`);
    }
  });

  it("never pairs a team against itself and never repeats the immediately previous matchup", () => {
    const rng = makeSeededRng(12345);
    const queue = generateFixtureQueue({
      count: 40,
      initialPrevious: { teamA: "IND", teamB: "AUS" },
      rng,
    });

    assert.equal(queue.length, 40);
    let prev = { teamA: "IND", teamB: "AUS" };

    for (const fix of queue) {
      assert.notEqual(fix.teamA, fix.teamB, "team cannot play itself");
      const prevKey = [prev.teamA, prev.teamB].sort().join("::");
      const currKey = [fix.teamA, fix.teamB].sort().join("::");
      assert.notEqual(currKey, prevKey, "must not immediately repeat previous matchup");
      assert.ok(fix.venue.length > 0, "fixture must have a venue");
      prev = fix;
    }
  });

  it("rotates fairly so every one of the 20 teams gets to play within 10 matches", () => {
    const rng = makeSeededRng(7);
    const queue = generateFixtureQueue({ count: 10, rng });
    const played = new Set<string>();
    for (const fix of queue) {
      played.add(fix.teamA);
      played.add(fix.teamB);
    }
    assert.equal(played.size, INTERNATIONAL_TEAMS.length);
  });

  it("simulates a valid toss producing distinct battingFirst and bowlingFirst", () => {
    const rng = makeSeededRng(99);
    const toss = simulateToss("ENG", "PAK", rng);
    assert.ok(toss.winner === "ENG" || toss.winner === "PAK");
    assert.ok(toss.decision === "bat" || toss.decision === "bowl");
    assert.notEqual(toss.battingFirst, toss.bowlingFirst);
    assert.ok(toss.summary.includes(toss.decision));
  });

  it("supports single-step pickNextFixture with squad isolation", () => {
    const next = pickNextFixture({
      previousMatchup: { teamA: "IND", teamB: "AUS" },
      rng: makeSeededRng(55),
    });
    assert.notEqual(next.teamA, next.teamB);
    const sqA = getSquadForInternationalTeam(next.teamA);
    const sqB = getSquadForInternationalTeam(next.teamB);
    const overlap = sqA.batters.filter((n) => sqB.batters.includes(n));
    assert.equal(overlap.length, 0, "opposing squads should have zero player overlap");
  });

  it("excludes disabled teams from fixture generation and keeps a balanced queue of 5", () => {
    setTeamEnabledState("OMA", false);
    setTeamEnabledState("CAN", false);
    try {
      const queue = generateFixtureQueue({
        count: 5,
        eligibleCodes: ["IND", "AUS", "ENG", "PAK", "NZ", "SA"],
        rng: makeSeededRng(2026),
      });
      assert.equal(queue.length, 5);
      for (const fix of queue) {
        assert.notEqual(fix.teamA, "OMA");
        assert.notEqual(fix.teamB, "OMA");
        assert.notEqual(fix.teamA, "CAN");
        assert.notEqual(fix.teamB, "CAN");
        assert.ok(["IND", "AUS", "ENG", "PAK", "NZ", "SA"].includes(fix.teamA));
        assert.ok(["IND", "AUS", "ENG", "PAK", "NZ", "SA"].includes(fix.teamB));
      }
    } finally {
      setTeamEnabledState("OMA", true);
      setTeamEnabledState("CAN", true);
    }
  });

  it("prevents disabling teams below the minimum pool of 2", () => {
    const allCodes = listInternationalTeams().map((t) => t.code);
    const toDisable = allCodes.slice(2);
    try {
      for (const code of toDisable) setTeamEnabledState(code, false);
      assert.throws(
        () => setTeamEnabledState(allCodes[0], false),
        /At least 2 international teams must remain enabled/,
      );
    } finally {
      for (const code of toDisable) setTeamEnabledState(code, true);
    }
  });
});
