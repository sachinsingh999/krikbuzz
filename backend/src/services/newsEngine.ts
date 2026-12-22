import type { ExtraType, NewsCategory, PostMatchReport } from "../types";
import { computeRunRate, formatOvers } from "./cricket";
import { isBowlerCreditedWicket } from "./cricketEngine";
import { getTeamByCode } from "./internationalTeams";

export interface NewsBallInput {
  seq: number;
  innings: number;
  over_number: number;
  ball_in_over: number;
  legal: boolean;
  runs_off_bat: number;
  extras: number;
  extra_type: ExtraType;
  total_runs: number;
  is_wicket: boolean;
  wicket_type: string | null;
  batter: string;
  bowler: string;
  score_runs: number;
  score_wickets: number;
  score_overs: string;
}

export interface CareerPlayerRecord {
  name: string;
  team: string;
  runs: number;
  wickets: number;
  centuries: number;
  fifties: number;
  sixes: number;
  potmAwards: number;
  bestBattingRuns: number;
  bestBattingBalls: number;
  bestBowlingWickets: number;
  bestBowlingRuns: number;
}

export interface HistoricalRecordsSnapshot {
  completedMatchesCount: number;
  topRunScorer: { name: string; team: string; runs: number } | null;
  topWicketTaker: { name: string; team: string; wickets: number } | null;
  mostCenturies: { name: string; team: string; count: number } | null;
  mostFifties: { name: string; team: string; count: number } | null;
  mostSixes: { name: string; team: string; count: number } | null;
  mostPotm: { name: string; team: string; count: number } | null;
  fastestFifty: { name: string; team: string; balls: number } | null;
  fastestCentury: { name: string; team: string; balls: number } | null;
  bestBowlingFigures: { name: string; team: string; wickets: number; runs: number } | null;
  highestTeamTotal: { team: string; runs: number; wickets: number; matchId: string } | null;
  highestSuccessfulChase: { team: string; target: number; runs: number; matchId: string } | null;
  longestWinningStreak: { team: string; streak: number } | null;
  playerPersonalBests: Map<
    string,
    { bestRuns: number; bestBowlWkts: number; bestBowlRuns: number }
  >;
}

export interface NewsDraft {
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
}

function teamName(code: string | null | undefined): string {
  if (!code) return "";
  return getTeamByCode(code).name;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function createEmptyHistoricalSnapshot(): HistoricalRecordsSnapshot {
  return {
    completedMatchesCount: 0,
    topRunScorer: null,
    topWicketTaker: null,
    mostCenturies: null,
    mostFifties: null,
    mostSixes: null,
    mostPotm: null,
    fastestFifty: null,
    fastestCentury: null,
    bestBowlingFigures: null,
    highestTeamTotal: null,
    highestSuccessfulChase: null,
    longestWinningStreak: null,
    playerPersonalBests: new Map(),
  };
}

/**
 * Pure threshold-crossing milestone detector evaluated on the latest delivery
 * using the full innings delivery sequence up to (and including) that ball.
 */
export function detectBallMilestones(params: {
  matchId: string;
  matchCycleId: string;
  loopCount: number;
  oversLimit: number;
  battingTeam: string;
  bowlingTeam: string;
  inningsBalls: NewsBallInput[]; // ordered by seq ASC, ending with the triggering ball
  historical?: HistoricalRecordsSnapshot;
}): NewsDraft[] {
  const {
    matchId,
    matchCycleId,
    loopCount,
    oversLimit,
    battingTeam,
    bowlingTeam,
    inningsBalls,
    historical,
  } = params;

  if (inningsBalls.length === 0) return [];
  const last = inningsBalls[inningsBalls.length - 1];
  const prevBalls = inningsBalls.slice(0, -1);
  const inn = last.innings;
  const batName = teamName(battingTeam);
  const bowlName = teamName(bowlingTeam);
  const drafts: NewsDraft[] = [];
  const keyPrefix = `${matchCycleId}:i${inn}`;

  // Aggregate batter stats before and after triggering ball
  let batPrevRuns = 0;
  let batRuns = 0;
  let batBalls = 0;
  let batFours = 0;
  let batSixes = 0;
  const batterBallHistory: NewsBallInput[] = [];

  // Aggregate bowler stats before and after triggering ball
  let bowlPrevWkts = 0;
  let bowlWkts = 0;
  let bowlRuns = 0;
  let bowlLegalBalls = 0;
  const bowlerBallHistory: NewsBallInput[] = [];

  // Team & partnership aggregates
  let teamPrevRuns = 0;
  let teamRuns = 0;
  let teamWickets = 0;
  let teamLegalBalls = 0;
  let partnershipPrevRuns = 0;
  let partnershipRuns = 0;
  let partnershipBalls = 0;
  const partnershipBatters: string[] = [];

  // Over aggregates for triggering over
  const overBalls = inningsBalls.filter((b) => Number(b.over_number) === Number(last.over_number));
  let overLegalBalls = 0;
  let overSixes = 0;
  let overBowlerRuns = 0;
  let overCreditedWkts = 0;

  for (let idx = 0; idx < inningsBalls.length; idx++) {
    const b = inningsBalls[idx];
    const isLast = idx === inningsBalls.length - 1;
    const batOff = Number(b.runs_off_bat);
    const tot = Number(b.total_runs);
    const isLegal = Boolean(b.legal);
    const isWkt = Boolean(b.is_wicket);
    const creditedWkt = isWkt && isBowlerCreditedWicket(b.wicket_type);

    if (!isLast) teamPrevRuns += tot;
    teamRuns += tot;
    if (isLegal) teamLegalBalls += 1;
    if (isWkt) teamWickets += 1;

    if (b.batter === last.batter) {
      if (!isLast) batPrevRuns += batOff;
      batRuns += batOff;
      if (b.extra_type !== "wide") batBalls += 1;
      if (batOff === 4) batFours += 1;
      if (batOff === 6) batSixes += 1;
      batterBallHistory.push(b);
    }

    if (b.bowler === last.bowler) {
      if (!isLast && creditedWkt) bowlPrevWkts += 1;
      if (creditedWkt) bowlWkts += 1;
      if (isLegal) bowlLegalBalls += 1;
      if (b.extra_type === "wide" || b.extra_type === "noball") {
        bowlRuns += tot;
      } else if (b.extra_type !== "bye" && b.extra_type !== "legbye") {
        bowlRuns += batOff;
      }
      bowlerBallHistory.push(b);
    }

    // Track current active partnership (reset after each wicket)
    if (isWkt) {
      if (isLast) {
        partnershipPrevRuns = partnershipRuns;
        partnershipRuns += tot;
        if (isLegal) partnershipBalls += 1;
        if (!partnershipBatters.includes(b.batter)) partnershipBatters.push(b.batter);
      } else {
        partnershipPrevRuns = 0;
        partnershipRuns = 0;
        partnershipBalls = 0;
        partnershipBatters.length = 0;
      }
    } else {
      if (!isLast) partnershipPrevRuns = partnershipRuns;
      partnershipRuns += tot;
      if (isLegal) partnershipBalls += 1;
      if (!partnershipBatters.includes(b.batter)) partnershipBatters.push(b.batter);
    }
  }

  for (const ob of overBalls) {
    if (ob.legal) overLegalBalls += 1;
    if (Number(ob.runs_off_bat) === 6) overSixes += 1;
    if (ob.extra_type === "wide" || ob.extra_type === "noball") {
      overBowlerRuns += Number(ob.total_runs);
    } else if (ob.extra_type !== "bye" && ob.extra_type !== "legbye") {
      overBowlerRuns += Number(ob.runs_off_bat);
    }
    if (ob.is_wicket && isBowlerCreditedWicket(ob.wicket_type)) overCreditedWkts += 1;
  }

  const batSR = batBalls > 0 ? round1((batRuns / batBalls) * 100) : 0;
  const bowlOvers = formatOvers(bowlLegalBalls);
  const bowlEcon = bowlLegalBalls > 0 ? round2((bowlRuns * 6) / bowlLegalBalls) : 0;
  const hasBaseline = Boolean(historical && historical.completedMatchesCount > 0);
  const pb = historical?.playerPersonalBests.get(last.batter);
  const bowlPb = historical?.playerPersonalBests.get(last.bowler);

  const pushDraft = (d: Omit<NewsDraft, "matchId" | "archiveMatchId" | "matchCycleId" | "loopCount" | "triggerSeq">) => {
    drafts.push({
      ...d,
      matchId,
      archiveMatchId: null,
      matchCycleId,
      loopCount,
      triggerSeq: last.seq,
    });
  };

  // --- 1. BATTING MILESTONES (threshold crossings: e.g. 48 -> 54 fires 50 once!) ---
  const batThresholds = [
    { target: 200, type: "bat_200", label: "double century", priority: 4 },
    { target: 150, type: "bat_150", label: "150", priority: 4 },
    { target: 100, type: "bat_100", label: "century", priority: 4 },
    { target: 50, type: "bat_50", label: "half-century", priority: 3 },
  ];
  for (const th of batThresholds) {
    if (batPrevRuns < th.target && batRuns >= th.target) {
      pushDraft({
        eventKey: `${keyPrefix}:${th.type}:${last.batter}`,
        headline:
          th.target === 100
            ? `${last.batter} smashes a century off ${batBalls} balls against ${bowlName}`
            : th.target === 50
              ? `${last.batter} brings up a half-century against ${bowlName}`
              : `${last.batter} powers past ${th.target} for ${batName}`,
        summary: `${last.batter} reached ${batRuns}${last.is_wicket ? "" : "*"} off ${batBalls} balls (${batFours} fours, ${batSixes} sixes, SR ${batSR}) with ${batName} at ${teamRuns}/${teamWickets}.`,
        body: `${last.batter} reached a landmark ${th.label} for ${batName} against ${bowlName}, moving to ${batRuns}${last.is_wicket ? "" : "*"} from ${batBalls} deliveries at a strike rate of ${batSR}. The innings includes ${batFours} fours and ${batSixes} sixes, taking ${batName} to ${teamRuns}/${teamWickets} in ${formatOvers(teamLegalBalls)} overs.`,
        category: "batting",
        milestoneType: th.type,
        priority: th.priority,
        playerName: last.batter,
        teamCode: battingTeam,
        opponentCode: bowlingTeam,
        stats: { runs: batRuns, balls: batBalls, fours: batFours, sixes: batSixes, strikeRate: batSR, teamScore: `${teamRuns}/${teamWickets}` },
      });

      // Fastest fifty / century in stored Krikbuzz Live simulation history
      if (hasBaseline && th.target === 50 && historical?.fastestFifty && batBalls < historical.fastestFifty.balls) {
        pushDraft({
          eventKey: `${keyPrefix}:fastest_fifty:${last.batter}`,
          headline: `Fastest Krikbuzz Live fifty! ${last.batter} reaches 50 in ${batBalls} balls`,
          summary: `${last.batter} broke the stored Krikbuzz Live simulation record of ${historical.fastestFifty.balls} balls (previously held by ${historical.fastestFifty.name}).`,
          body: `In a Krikbuzz Live simulation record, ${last.batter} (${batName}) brought up a half-century in just ${batBalls} deliveries against ${bowlName}, surpassing the previous stored best of ${historical.fastestFifty.balls} balls by ${historical.fastestFifty.name} (${teamName(historical.fastestFifty.team)}). Note: this is a Krikbuzz Live simulation record across stored matches.`,
          category: "record",
          milestoneType: "fastest_fifty",
          priority: 4,
          playerName: last.batter,
          teamCode: battingTeam,
          opponentCode: bowlingTeam,
          stats: { balls: batBalls, previousRecord: historical.fastestFifty.balls, previousHolder: historical.fastestFifty.name, scope: "simulation_record" },
        });
      }
      if (hasBaseline && th.target === 100 && historical?.fastestCentury && batBalls < historical.fastestCentury.balls) {
        pushDraft({
          eventKey: `${keyPrefix}:fastest_century:${last.batter}`,
          headline: `Fastest Krikbuzz Live century! ${last.batter} hits 100 in ${batBalls} balls`,
          summary: `${last.batter} eclipsed the stored simulation mark of ${historical.fastestCentury.balls} balls (${historical.fastestCentury.name}).`,
          body: `In a Krikbuzz Live simulation record, ${last.batter} (${batName}) reached three figures in just ${batBalls} balls against ${bowlName}, breaking the previous best of ${historical.fastestCentury.balls} balls set by ${historical.fastestCentury.name} (${teamName(historical.fastestCentury.team)}).`,
          category: "record",
          milestoneType: "fastest_century",
          priority: 4,
          playerName: last.batter,
          teamCode: battingTeam,
          opponentCode: bowlingTeam,
          stats: { balls: batBalls, previousRecord: historical.fastestCentury.balls, previousHolder: historical.fastestCentury.name, scope: "simulation_record" },
        });
      }
      break; // Emit only the highest newly crossed batting milestone on a single ball
    }
  }

  // Personal best batting score in stored history (only when meaningfully >= 30 and crossing prior PB)
  if (hasBaseline && pb && pb.bestRuns >= 30 && batPrevRuns <= pb.bestRuns && batRuns > pb.bestRuns) {
    pushDraft({
      eventKey: `${keyPrefix}:pb_bat:${last.batter}`,
      headline: `${last.batter} sets new Krikbuzz Live personal best (${batRuns}*)`,
      summary: `${last.batter} surpassed their previous stored high of ${pb.bestRuns} runs while batting for ${batName} against ${bowlName}.`,
      body: `${last.batter} moved past their previous Krikbuzz Live simulation best of ${pb.bestRuns} runs to reach ${batRuns}${last.is_wicket ? "" : "*"} off ${batBalls} balls against ${bowlName}.`,
      category: "record",
      milestoneType: "personal_best_batting",
      priority: 3,
      playerName: last.batter,
      teamCode: battingTeam,
      opponentCode: bowlingTeam,
      stats: { runs: batRuns, balls: batBalls, previousBest: pb.bestRuns, scope: "simulation_record" },
    });
  }

  // Three consecutive boundaries by the same batter (once per streak)
  if (
    batterBallHistory.length >= 3 &&
    (Number(last.runs_off_bat) === 4 || Number(last.runs_off_bat) === 6)
  ) {
    const last3 = batterBallHistory.slice(-3);
    const allBoundaries = last3.every(
      (b) => Number(b.runs_off_bat) === 4 || Number(b.runs_off_bat) === 6,
    );
    const before3 = batterBallHistory[batterBallHistory.length - 4];
    const prevWasBoundary =
      before3 && (Number(before3.runs_off_bat) === 4 || Number(before3.runs_off_bat) === 6);
    if (allBoundaries && !prevWasBoundary) {
      pushDraft({
        eventKey: `${keyPrefix}:hat_boundaries:${last.batter}:${last.seq}`,
        headline: `${last.batter} hammers three consecutive boundaries`,
        summary: `Back-to-back-to-back boundaries take ${last.batter} to ${batRuns}* (${batBalls}) for ${batName}.`,
        body: `${last.batter} shifted the momentum in ${batName}'s innings by striking three consecutive boundaries (${last3.map((x) => x.runs_off_bat).join(", ")}) to reach ${batRuns} off ${batBalls} deliveries (SR ${batSR}).`,
        category: "batting",
        milestoneType: "three_consecutive_boundaries",
        priority: 2,
        playerName: last.batter,
        teamCode: battingTeam,
        opponentCode: bowlingTeam,
        stats: { runs: batRuns, balls: batBalls, strikeRate: batSR },
      });
    }
  }

  // Six sixes in an over
  if (overLegalBalls === 6 && overSixes >= 6 && Number(last.runs_off_bat) === 6) {
    pushDraft({
      eventKey: `${keyPrefix}:six_sixes:ov${last.over_number}`,
      headline: `Six sixes in Over ${last.over_number}! ${last.batter} lights up ${batName} innings`,
      summary: `An extraordinary over ${last.over_number} produced six maximums against ${last.bowler}.`,
      body: `${batName} hammered six sixes in over ${last.over_number} off ${last.bowler} (${bowlName}), capped by ${last.batter}'s maximum to move the team total to ${teamRuns}/${teamWickets}.`,
      category: "batting",
      milestoneType: "six_sixes_over",
      priority: 4,
      playerName: last.batter,
      teamCode: battingTeam,
      opponentCode: bowlingTeam,
      stats: { over: last.over_number, sixes: overSixes, bowler: last.bowler, teamScore: `${teamRuns}/${teamWickets}` },
    });
  }

  // Partnership 50 & 100
  if (!last.is_wicket || partnershipRuns >= 50) {
    const partnerThresholds = [
      { target: 100, type: "partnership_100", priority: 3 },
      { target: 50, type: "partnership_50", priority: 2 },
    ];
    for (const pt of partnerThresholds) {
      if (partnershipPrevRuns < pt.target && partnershipRuns >= pt.target) {
        const pairLabel =
          partnershipBatters.length >= 2
            ? `${partnershipBatters[0]} & ${partnershipBatters[1]}`
            : partnershipBatters[0] ?? batName;
        pushDraft({
          eventKey: `${keyPrefix}:${pt.type}:w${teamWickets}:${partnershipBatters.join("-")}`,
          headline: `${pt.target}-run stand for ${batName}: ${pairLabel}`,
          summary: `${pairLabel} added ${partnershipRuns} runs from ${partnershipBalls} legal balls to power ${batName} to ${teamRuns}/${teamWickets}.`,
          body: `${pairLabel} brought up a vital ${pt.target}-run partnership for ${batName} against ${bowlName}, accumulating ${partnershipRuns} runs off ${partnershipBalls} deliveries with the team at ${teamRuns}/${teamWickets} (${formatOvers(teamLegalBalls)} ov).`,
          category: "batting",
          milestoneType: pt.type,
          priority: pt.priority,
          playerName: partnershipBatters[0] ?? last.batter,
          teamCode: battingTeam,
          opponentCode: bowlingTeam,
          stats: { partnershipRuns, partnershipBalls, partners: pairLabel, teamScore: `${teamRuns}/${teamWickets}` },
        });
        break;
      }
    }
  }

  // --- 2. BOWLING MILESTONES (credited wickets only!) ---
  const creditedNow = Boolean(last.is_wicket && isBowlerCreditedWicket(last.wicket_type));
  if (creditedNow) {
    const wktMilestones = [
      { target: 5, type: "bowl_5w", label: "five-wicket haul", priority: 4 },
      { target: 4, type: "bowl_4w", label: "four-wicket haul", priority: 3 },
      { target: 3, type: "bowl_3w", label: "three-wicket haul", priority: 2 },
    ];
    for (const wm of wktMilestones) {
      if (bowlPrevWkts < wm.target && bowlWkts >= wm.target) {
        pushDraft({
          eventKey: `${keyPrefix}:${wm.type}:${last.bowler}`,
          headline: `${last.bowler} claims a ${wm.label} against ${batName}`,
          summary: `${last.bowler} (${bowlName}) has ${bowlWkts}/${bowlRuns} in ${bowlOvers} overs (Econ ${bowlEcon.toFixed(2)}).`,
          body: `${last.bowler} ripped through ${batName}'s batting lineup to complete a ${wm.label}, dismissing ${last.batter} (${last.wicket_type ?? "out"}) to move to figures of ${bowlWkts}/${bowlRuns} from ${bowlOvers} overs at an economy of ${bowlEcon.toFixed(2)}.`,
          category: "bowling",
          milestoneType: wm.type,
          priority: wm.priority,
          playerName: last.bowler,
          teamCode: bowlingTeam,
          opponentCode: battingTeam,
          stats: { wickets: bowlWkts, runsConceded: bowlRuns, overs: bowlOvers, economy: bowlEcon },
        });
        break;
      }
    }

    // Hat-trick: 3 consecutive bowler-credited wickets by the same bowler!
    if (bowlerBallHistory.length >= 3) {
      const last3Bowl = bowlerBallHistory.slice(-3);
      if (last3Bowl.every((b) => b.is_wicket && isBowlerCreditedWicket(b.wicket_type))) {
        pushDraft({
          eventKey: `${keyPrefix}:hat_trick:${last.bowler}:${last.seq}`,
          headline: `HAT-TRICK! ${last.bowler} dismisses three in a row against ${batName}`,
          summary: `${last.bowler} dismissed ${last3Bowl.map((x) => x.batter).join(", ")} on consecutive deliveries.`,
          body: `${last.bowler} (${bowlName}) achieved a remarkable hat-trick against ${batName}, removing ${last3Bowl.map((x) => `${x.batter} (${x.wicket_type ?? "out"})`).join(", ")} on three straight deliveries to stand at ${bowlWkts}/${bowlRuns} (${bowlOvers} ov).`,
          category: "bowling",
          milestoneType: "hat_trick",
          priority: 4,
          playerName: last.bowler,
          teamCode: bowlingTeam,
          opponentCode: battingTeam,
          stats: { wickets: bowlWkts, runsConceded: bowlRuns, overs: bowlOvers, economy: bowlEcon },
        });
      }
    }

    // Personal best bowling figures
    if (
      hasBaseline &&
      bowlPb &&
      bowlPb.bestBowlWkts >= 2 &&
      (bowlWkts > bowlPb.bestBowlWkts ||
        (bowlWkts === bowlPb.bestBowlWkts && bowlRuns < bowlPb.bestBowlRuns)) &&
      !(bowlPrevWkts > bowlPb.bestBowlWkts)
    ) {
      pushDraft({
        eventKey: `${keyPrefix}:pb_bowl:${last.bowler}`,
        headline: `${last.bowler} registers new Krikbuzz Live best figures (${bowlWkts}/${bowlRuns})`,
        summary: `${last.bowler} bettered their previous stored mark of ${bowlPb.bestBowlWkts}/${bowlPb.bestBowlRuns}.`,
        body: `${last.bowler} (${bowlName}) improved on their previous Krikbuzz Live simulation best bowling figures of ${bowlPb.bestBowlWkts}/${bowlPb.bestBowlRuns} with ${bowlWkts}/${bowlRuns} from ${bowlOvers} overs against ${batName}.`,
        category: "record",
        milestoneType: "personal_best_bowling",
        priority: 3,
        playerName: last.bowler,
        teamCode: bowlingTeam,
        opponentCode: battingTeam,
        stats: { wickets: bowlWkts, runsConceded: bowlRuns, overs: bowlOvers, previousWkts: bowlPb.bestBowlWkts, previousRuns: bowlPb.bestBowlRuns, scope: "simulation_record" },
      });
    }
  }

  // Wicket maiden (completed 6-legal-ball over, 0 bowler runs charged, >= 1 credited wicket)
  if (last.legal && overLegalBalls === 6 && overBowlerRuns === 0 && overCreditedWkts >= 1) {
    pushDraft({
      eventKey: `${keyPrefix}:wkt_maiden:ov${last.over_number}:${last.bowler}`,
      headline: `Wicket maiden! ${last.bowler} stifles ${batName} in Over ${last.over_number}`,
      summary: `${last.bowler} conceded 0 runs and took ${overCreditedWkts} wicket${overCreditedWkts === 1 ? "" : "s"} in over ${last.over_number}.`,
      body: `${last.bowler} (${bowlName}) bowled a clinical wicket maiden in over ${last.over_number} against ${batName}, keeping the batters scoreless while claiming ${overCreditedWkts} wicket${overCreditedWkts === 1 ? "" : "s"} (${bowlWkts}/${bowlRuns} in ${bowlOvers} ov overall).`,
      category: "bowling",
      milestoneType: "wicket_maiden",
      priority: 3,
      playerName: last.bowler,
      teamCode: bowlingTeam,
      opponentCode: battingTeam,
      stats: { over: last.over_number, wicketsInOver: overCreditedWkts, figures: `${bowlWkts}/${bowlRuns}` },
    });
  }

  // --- 3. TEAM ACHIEVEMENTS & MATCH EVENTS ---
  const teamMilestones = [250, 200, 150, 100];
  for (const tm of teamMilestones) {
    if (teamPrevRuns < tm && teamRuns >= tm) {
      pushDraft({
        eventKey: `${keyPrefix}:team_${tm}`,
        headline: `${batName} cross ${tm} in ${formatOvers(teamLegalBalls)} overs vs ${bowlName}`,
        summary: `${batName} are ${teamRuns}/${teamWickets} at a run rate of ${computeRunRate(teamRuns, teamLegalBalls).toFixed(2)}.`,
        body: `${batName} raised their ${tm} against ${bowlName} in innings ${inn}, reaching ${teamRuns}/${teamWickets} in ${formatOvers(teamLegalBalls)} overs (CRR ${computeRunRate(teamRuns, teamLegalBalls).toFixed(2)}).`,
        category: "team",
        milestoneType: `team_${tm}`,
        priority: tm >= 200 ? 3 : 2,
        playerName: null,
        teamCode: battingTeam,
        opponentCode: bowlingTeam,
        stats: { runs: teamRuns, wickets: teamWickets, overs: formatOvers(teamLegalBalls) },
      });
      break;
    }
  }

  // Strong powerplay (over 6 completed with >= 60 runs)
  const ppEnd = oversLimit >= 20 ? 6 : Math.max(1, Math.round(oversLimit * 0.3));
  if (last.legal && Number(last.over_number) === ppEnd && overLegalBalls === 6 && teamRuns >= 60) {
    pushDraft({
      eventKey: `${keyPrefix}:strong_powerplay`,
      headline: `Blazing powerplay: ${batName} race to ${teamRuns}/${teamWickets} after ${ppEnd} overs`,
      summary: `${batName} averaged ${(teamRuns / ppEnd).toFixed(2)} runs per over during the powerplay against ${bowlName}.`,
      body: `${batName} seized early control against ${bowlName}, finishing the ${ppEnd}-over powerplay on ${teamRuns}/${teamWickets} at a blistering run rate of ${computeRunRate(teamRuns, teamLegalBalls).toFixed(2)}.`,
      category: "team",
      milestoneType: "strong_powerplay",
      priority: 2,
      playerName: null,
      teamCode: battingTeam,
      opponentCode: bowlingTeam,
      stats: { runs: teamRuns, wickets: teamWickets, overs: formatOvers(teamLegalBalls) },
    });
  }

  // Batting collapse (3 wickets within last 12 legal balls)
  if (last.is_wicket) {
    const legalWindowStartIdx = Math.max(
      0,
      prevBalls.length - 18,
    );
    let legalSeen = last.legal ? 1 : 0;
    let wktsInWindow = 1;
    for (let i = prevBalls.length - 1; i >= legalWindowStartIdx && legalSeen <= 12; i--) {
      const b = prevBalls[i];
      if (b.is_wicket) wktsInWindow += 1;
      if (b.legal) legalSeen += 1;
    }
    if (wktsInWindow === 3) {
      pushDraft({
        eventKey: `${keyPrefix}:collapse:w${teamWickets}`,
        headline: `Batting collapse! ${batName} lose 3 wickets inside two overs`,
        summary: `${batName} slipped to ${teamRuns}/${teamWickets} (${formatOvers(teamLegalBalls)} ov) as ${bowlName} struck rapidly.`,
        body: `Momentum swung dramatically toward ${bowlName} after ${batName} lost three wickets within a two-over burst, dropping to ${teamRuns}/${teamWickets} in ${formatOvers(teamLegalBalls)} overs.`,
        category: "team",
        milestoneType: "batting_collapse",
        priority: 3,
        playerName: last.bowler,
        teamCode: bowlingTeam,
        opponentCode: battingTeam,
        stats: { score: `${teamRuns}/${teamWickets}`, overs: formatOvers(teamLegalBalls), wicketsInBurst: 3 },
      });
    }
  }

  // Highest team total in stored Krikbuzz Live simulation history
  if (
    hasBaseline &&
    historical?.highestTeamTotal &&
    teamPrevRuns <= historical.highestTeamTotal.runs &&
    teamRuns > historical.highestTeamTotal.runs
  ) {
    pushDraft({
      eventKey: `${keyPrefix}:highest_team_total`,
      headline: `New Krikbuzz Live record! ${batName} post highest team total (${teamRuns}/${teamWickets})`,
      summary: `${batName} surpassed the previous stored total of ${historical.highestTeamTotal.runs} (${teamName(historical.highestTeamTotal.team)}).`,
      body: `${batName} set a new Krikbuzz Live simulation record for the highest team total, moving past ${historical.highestTeamTotal.runs} runs (previously by ${teamName(historical.highestTeamTotal.team)}) to reach ${teamRuns}/${teamWickets} against ${bowlName}.`,
      category: "record",
      milestoneType: "highest_team_total",
      priority: 4,
      playerName: null,
      teamCode: battingTeam,
      opponentCode: bowlingTeam,
      stats: { runs: teamRuns, wickets: teamWickets, previousRecord: historical.highestTeamTotal.runs, scope: "simulation_record" },
    });
  }

  return drafts;
}

/**
 * Generates deterministic factual articles for match completion, POTM, and verified historical records.
 */
export function buildMatchCompletedNewsDrafts(
  report: PostMatchReport,
  historical?: HistoricalRecordsSnapshot,
): NewsDraft[] {
  const drafts: NewsDraft[] = [];
  const { result, playerOfTheMatch: potm, loopCount, archiveMatchId, matchId } = report;
  const matchCycleId = `${matchId}-cycle-${String(loopCount).padStart(3, "0")}`;
  const teamAName = teamName(result.teamA.team);
  const teamBName = teamName(result.teamB.team);
  const winnerName = result.winner ? teamName(result.winner) : null;
  const loserCode =
    result.winner === result.teamA.team
      ? result.teamB.team
      : result.winner === result.teamB.team
        ? result.teamA.team
        : null;

  const isLastBallWin =
    !result.isTie &&
    result.winType === "wickets" &&
    result.teamB.legalBalls >= report.oversLimit * 6 - 1;
  const isDominantWin =
    !result.isTie &&
    ((result.winType === "runs" && result.winMarginValue >= 40) ||
      (result.winType === "wickets" && result.winMarginValue >= 8));

  const headlinePrefix = result.isTie
    ? `Match tied! ${teamAName} and ${teamBName} finish level`
    : isLastBallWin
      ? `Last-ball thriller! ${winnerName} beat ${teamName(loserCode)} by ${result.margin}`
      : isDominantWin
        ? `Dominant win: ${winnerName} crush ${teamName(loserCode)} by ${result.margin}`
        : `${winnerName} beat ${teamName(loserCode)} by ${result.margin}`;

  drafts.push({
    eventKey: `${matchCycleId}:match_final`,
    headline: `${headlinePrefix} (Match #${loopCount})`,
    summary: report.summary.text,
    body: `${report.summary.text}\n\n${report.summary.highlights.map((h) => `• ${h}`).join("\n")}`,
    category: "report",
    milestoneType: result.isTie
      ? "match_tied"
      : isLastBallWin
        ? "last_ball_victory"
        : isDominantWin
          ? "dominant_victory"
          : "match_result",
    priority: isLastBallWin || result.isTie ? 4 : 3,
    matchId,
    archiveMatchId,
    matchCycleId,
    loopCount,
    triggerSeq: null,
    playerName: potm?.name ?? null,
    teamCode: result.winner ?? result.teamA.team,
    opponentCode: loserCode ?? result.teamB.team,
    stats: {
      teamA: `${result.teamA.team} ${result.teamA.runs}/${result.teamA.wickets} (${result.teamA.overs})`,
      teamB: `${result.teamB.team} ${result.teamB.runs}/${result.teamB.wickets} (${result.teamB.overs})`,
      result: result.summary,
      boundaries: result.totals.boundaries,
      extras: result.totals.extras,
    },
  });

  if (potm) {
    drafts.push({
      eventKey: `${matchCycleId}:potm`,
      headline: `${potm.name} named Player of the Match in Match #${loopCount}`,
      summary: potm.reason,
      body: `${potm.name} (${teamName(potm.team)}) earned Player of the Match honours in ${teamAName} vs ${teamBName} with a transparent impact rating of ${potm.impactScore.toFixed(1)}. ${potm.reason}`,
      category: "report",
      milestoneType: "potm_announcement",
      priority: 3,
      matchId,
      archiveMatchId,
      matchCycleId,
      loopCount,
      triggerSeq: null,
      playerName: potm.name,
      teamCode: potm.team,
      opponentCode: potm.team === result.teamA.team ? result.teamB.team : result.teamA.team,
      stats: {
        impactScore: potm.impactScore,
        batting: potm.batting
          ? `${potm.batting.runs}${potm.batting.out ? "" : "*"} (${potm.batting.ballsFaced})`
          : null,
        bowling: potm.bowling
          ? `${potm.bowling.wickets}/${potm.bowling.runsConceded} (${potm.bowling.overs} ov)`
          : null,
      },
    });
  }

  // Announce verified Krikbuzz Live simulation historical records from PostMatchReport
  for (const hr of report.historicalRecords) {
    if (!hr.isNewRecord) continue;
    drafts.push({
      eventKey: `${matchCycleId}:hist_${hr.id}`,
      headline: `New Krikbuzz Live record: ${hr.label} (${hr.value})`,
      summary: hr.detail,
      body: `${hr.detail} Verified across ${hr.comparedCount} stored completed matches in Krikbuzz Live simulation history (not real-world international cricket records).`,
      category: "record",
      milestoneType: `record_${hr.id}`,
      priority: 4,
      matchId,
      archiveMatchId,
      matchCycleId,
      loopCount,
      triggerSeq: null,
      playerName: null,
      teamCode: result.winner ?? result.teamA.team,
      opponentCode: loserCode ?? result.teamB.team,
      stats: {
        record: hr.label,
        value: hr.value,
        comparedMatches: hr.comparedCount,
        scope: "simulation_record",
      },
    });
  }

  // Flag high successful chase (>= 190 target chased)
  if (result.winType === "wickets" && result.teamA.runs + 1 >= 190) {
    drafts.push({
      eventKey: `${matchCycleId}:high_chase`,
      headline: `Stunning chase! ${teamBName} hunt down ${result.teamA.runs + 1} against ${teamAName}`,
      summary: `${teamBName} reached ${result.teamB.runs}/${result.teamB.wickets} (${result.teamB.overs} ov) to win by ${result.margin}.`,
      body: `${teamBName} pulled off a high-scoring T20 run chase of ${result.teamA.runs + 1} against ${teamAName}, finishing on ${result.teamB.runs}/${result.teamB.wickets} in ${result.teamB.overs} overs to seal victory by ${result.margin}.`,
      category: "team",
      milestoneType: "high_chase_victory",
      priority: 3,
      matchId,
      archiveMatchId,
      matchCycleId,
      loopCount,
      triggerSeq: null,
      playerName: potm?.name ?? null,
      teamCode: result.teamB.team,
      opponentCode: result.teamA.team,
      stats: { target: result.teamA.runs + 1, chased: result.teamB.runs, margin: result.margin },
    });
  }

  // Suppress unused warning when historical is passed for future extensions
  void historical;

  return drafts;
}
