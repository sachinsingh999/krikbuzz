import type {
  ExtraType,
  HistoricalRecordItem,
  MatchAward,
  MatchAwardWinner,
  MatchRecordItem,
  PlayerOfTheMatch,
  PostMatchPlayerBatting,
  PostMatchPlayerBowling,
  PostMatchReport,
} from "../types";
import { computeRunRate, formatOvers } from "./cricket";
import { computeMatchResult, isBowlerCreditedWicket } from "./cricketEngine";

export interface ReportBallRow {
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
}

export interface HistoricalCompletedMatch {
  id: string;
  teamA: string;
  teamB: string;
  inn1Runs: number;
  inn2Runs: number;
  inn2Wickets: number;
}

export interface ComputePostMatchInput {
  matchId: string;
  archiveMatchId: string | null;
  loopCount: number;
  title: string;
  teamA: string;
  teamB: string;
  oversLimit: number;
  completedAt: string;
  balls: ReportBallRow[];
  historicalMatches?: HistoricalCompletedMatch[];
}

interface InternalPlayer {
  name: string;
  team: string;
  batting: {
    runs: number;
    ballsFaced: number;
    fours: number;
    sixes: number;
    out: boolean;
    dismissal: string | null;
  } | null;
  bowling: {
    legalBalls: number;
    maidens: number;
    runsConceded: number;
    wickets: number;
    dots: number;
    wides: number;
    noballs: number;
  } | null;
}

interface OverAggregate {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  over: number;
  bowler: string;
  legalBalls: number;
  teamRuns: number;
  bowlerRuns: number;
  wickets: number;
  extras: number;
}

interface PartnershipSegment {
  innings: number;
  battingTeam: string;
  runs: number;
  legalBalls: number;
  battersFaced: string[];
  broken: boolean;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function formatBatting(
  b: NonNullable<InternalPlayer["batting"]>,
): PostMatchPlayerBatting {
  const strikeRate = b.ballsFaced > 0 ? round1((b.runs / b.ballsFaced) * 100) : 0;
  return {
    runs: b.runs,
    ballsFaced: b.ballsFaced,
    fours: b.fours,
    sixes: b.sixes,
    strikeRate,
    out: b.out,
    dismissal: b.dismissal,
  };
}

function formatBowling(
  bw: NonNullable<InternalPlayer["bowling"]>,
): PostMatchPlayerBowling {
  const economy = bw.legalBalls > 0 ? round2((bw.runsConceded * 6) / bw.legalBalls) : 0;
  return {
    legalBalls: bw.legalBalls,
    overs: formatOvers(bw.legalBalls),
    maidens: bw.maidens,
    runsConceded: bw.runsConceded,
    wickets: bw.wickets,
    economy,
    dots: bw.dots,
    wides: bw.wides,
    noballs: bw.noballs,
  };
}

function getOrCreatePlayer(
  map: Map<string, InternalPlayer>,
  name: string,
  team: string,
): InternalPlayer {
  const key = `${team}::${name}`;
  let existing = map.get(key);
  if (!existing) {
    existing = { name, team, batting: null, bowling: null };
    map.set(key, existing);
  }
  return existing;
}

function selectTiedWinners<T>(
  items: T[],
  getScore: (item: T) => number,
  mode: "max" | "min",
  toWinner: (item: T) => MatchAwardWinner,
): { winners: MatchAwardWinner[]; tied: boolean } | null {
  if (items.length === 0) return null;
  let best = getScore(items[0]);
  for (const item of items) {
    const val = getScore(item);
    if (mode === "max" ? val > best : val < best) {
      best = val;
    }
  }
  const matched = items.filter((item) => Math.abs(getScore(item) - best) < 1e-6);
  const winners = matched
    .map(toWinner)
    .sort((a, b) => a.name.localeCompare(b.name));
  return { winners, tied: winners.length > 1 };
}

function computePlayerImpact(params: {
  player: InternalPlayer;
  winner: string | null;
  winType: "runs" | "wickets" | "tie";
  winMarginValue: number;
  teamTotals: Record<string, number>;
  inn2Batters: Set<string>;
}): PlayerOfTheMatch {
  const { player, winner, winType, winMarginValue, teamTotals, inn2Batters } = params;
  const bat = player.batting ? formatBatting(player.batting) : null;
  const bowl = player.bowling ? formatBowling(player.bowling) : null;

  let battingPoints = 0;
  let bowlingPoints = 0;
  let bonusPoints = 0;

  if (bat) {
    battingPoints += bat.runs * 1.0 + bat.fours * 0.5 + bat.sixes * 1.0;
    if (bat.runs >= 50) battingPoints += 10;
    else if (bat.runs >= 30) battingPoints += 5;

    if (bat.ballsFaced >= 10) {
      if (bat.strikeRate >= 170) battingPoints += 10;
      else if (bat.strikeRate >= 140) battingPoints += 6;
      else if (bat.strikeRate >= 120) battingPoints += 3;
      else if (bat.strikeRate < 100) battingPoints -= 4;
    }
  }

  if (bowl) {
    bowlingPoints += bowl.wickets * 20 + bowl.maidens * 8 + bowl.dots * 0.5;
    if (bowl.wickets >= 4) bowlingPoints += 12;
    else if (bowl.wickets >= 3) bowlingPoints += 7;
    else if (bowl.wickets >= 2) bowlingPoints += 3;

    if (bowl.legalBalls >= 12) {
      if (bowl.economy <= 6.0) bowlingPoints += 10;
      else if (bowl.economy <= 7.5) bowlingPoints += 6;
      else if (bowl.economy <= 9.0) bowlingPoints += 2;
      else if (bowl.economy >= 11.0) bowlingPoints -= 4;
    }
  }

  // All-round contribution synergy
  if (bat && bowl && bat.runs >= 15 && bowl.wickets >= 1) {
    bonusPoints += 8;
  }

  const rawTotal = battingPoints + bowlingPoints + bonusPoints;
  let winningTeamBonus = 0;
  const isWinner = winner !== null && player.team === winner;

  if (isWinner && rawTotal >= 15) {
    winningTeamBonus += 6;
    // Pressure chase contribution
    const teamTotal = teamTotals[player.team] ?? 0;
    if (
      winType === "wickets" &&
      bat &&
      inn2Batters.has(player.name) &&
      (winMarginValue <= 3 || (teamTotal > 0 && bat.runs / teamTotal >= 0.25))
    ) {
      bonusPoints += 4;
    }
    // Pressure defense contribution
    if (
      winType === "runs" &&
      bowl &&
      winMarginValue <= 15 &&
      bowl.wickets >= 2
    ) {
      bonusPoints += 4;
    }
  }

  const impactScore = round1(battingPoints + bowlingPoints + bonusPoints + winningTeamBonus);

  const parts: string[] = [];
  if (bat && (bat.runs > 0 || bat.ballsFaced > 0)) {
    parts.push(`${bat.runs}${bat.out ? "" : "*"} (${bat.ballsFaced}) at SR ${bat.strikeRate}`);
  }
  if (bowl && (bowl.wickets > 0 || bowl.legalBalls >= 6)) {
    parts.push(`${bowl.wickets}/${bowl.runsConceded} (${bowl.overs} ov, econ ${bowl.economy.toFixed(2)})`);
  }
  const roleLead =
    isWinner && bat && bowl && bat.runs >= 15 && bowl.wickets >= 1
      ? "Match-winning all-round effort"
      : isWinner
        ? "Match-winning contribution"
        : bat && bowl && bat.runs >= 15 && bowl.wickets >= 1
          ? "Standout all-round performance"
          : "Highest overall match impact";

  const reason =
    parts.length > 0
      ? `${roleLead}: ${parts.join(" and ")} for ${player.team}.`
      : `${roleLead} for ${player.team}.`;

  return {
    name: player.name,
    team: player.team,
    impactScore,
    breakdown: {
      battingPoints: round1(battingPoints),
      bowlingPoints: round1(bowlingPoints),
      bonusPoints: round1(bonusPoints),
      winningTeamBonus: round1(winningTeamBonus),
    },
    batting: bat,
    bowling: bowl,
    reason,
  };
}

export function computeHistoricalRecords(params: {
  teamA: string;
  teamB: string;
  inn1Runs: number;
  inn2Runs: number;
  inn2Wickets: number;
  winner: string | null;
  winType: "runs" | "wickets" | "tie";
  winMarginValue: number;
  historicalMatches: HistoricalCompletedMatch[];
}): HistoricalRecordItem[] {
  const {
    teamA,
    teamB,
    inn1Runs,
    inn2Runs,
    winner,
    winType,
    winMarginValue,
    historicalMatches,
  } = params;

  if (historicalMatches.length === 0) return [];

  const records: HistoricalRecordItem[] = [];

  // Biggest run win across stored completed matches
  const runWins = historicalMatches
    .filter((m) => m.inn1Runs > m.inn2Runs)
    .map((m) => ({
      team: m.teamA,
      opponent: m.teamB,
      margin: m.inn1Runs - m.inn2Runs,
      id: m.id,
    }));
  if (winType === "runs" && runWins.length > 0) {
    const prevBest = Math.max(...runWins.map((w) => w.margin));
    const isNewRecord = winMarginValue > prevBest;
    const totalCompared = runWins.length + 1;
    records.push({
      id: "biggest_run_win",
      label: "Largest Run Win",
      value: isNewRecord
        ? `${winMarginValue} ${winMarginValue === 1 ? "run" : "runs"}`
        : `${prevBest} ${prevBest === 1 ? "run" : "runs"}`,
      detail: isNewRecord
        ? `New high across ${totalCompared} run-win matches (prev: ${prevBest} runs).`
        : `This match: ${winMarginValue} runs (${winner} beat ${teamB}). Best stored: ${prevBest} runs.`,
      comparedCount: totalCompared,
      isNewRecord,
      scope: "history",
    });
  }

  // Biggest successful chase (innings 2 win)
  const chases = historicalMatches
    .filter((m) => m.inn2Runs > m.inn1Runs)
    .map((m) => ({
      team: m.teamB,
      target: m.inn1Runs + 1,
      chased: m.inn2Runs,
      id: m.id,
    }));
  if (winType === "wickets" && chases.length > 0) {
    const prevBestTarget = Math.max(...chases.map((c) => c.target));
    const thisTarget = inn1Runs + 1;
    const isNewRecord = thisTarget > prevBestTarget;
    const totalCompared = chases.length + 1;
    records.push({
      id: "biggest_successful_chase",
      label: "Highest Successful Chase",
      value: isNewRecord ? `${inn2Runs} (target ${thisTarget})` : `Target ${prevBestTarget}`,
      detail: isNewRecord
        ? `New high across ${totalCompared} successful chases (prev target: ${prevBestTarget}).`
        : `This match chased ${thisTarget} (${teamB} ${inn2Runs}). Best stored target: ${prevBestTarget}.`,
      comparedCount: totalCompared,
      isNewRecord,
      scope: "history",
    });
  }

  // Biggest wicket win across stored completed matches
  const wicketWins = historicalMatches
    .filter((m) => m.inn2Runs > m.inn1Runs)
    .map((m) => ({
      margin: Math.max(0, 10 - m.inn2Wickets),
    }));
  if (winType === "wickets" && wicketWins.length > 0) {
    const prevBestWkts = Math.max(...wicketWins.map((w) => w.margin));
    const isNewRecord = winMarginValue > prevBestWkts;
    const totalCompared = wicketWins.length + 1;
    records.push({
      id: "biggest_wicket_win",
      label: "Largest Wicket Win",
      value: isNewRecord
        ? `${winMarginValue} ${winMarginValue === 1 ? "wicket" : "wickets"}`
        : `${prevBestWkts} ${prevBestWkts === 1 ? "wicket" : "wickets"}`,
      detail: isNewRecord
        ? `New high across ${totalCompared} chase victories (prev: ${prevBestWkts} wickets).`
        : `This match: ${winMarginValue} wickets (${teamB} beat ${teamA}). Best stored: ${prevBestWkts} wickets.`,
      comparedCount: totalCompared,
      isNewRecord,
      scope: "history",
    });
  }

  return records;
}

export function buildDeterministicMatchSummary(report: Omit<PostMatchReport, "summary">): {
  text: string;
  highlights: string[];
  source: "deterministic";
} {
  const { result, playerOfTheMatch, awards, records } = report;
  const inn1Text = `${result.teamA.team} posted ${result.teamA.runs}/${result.teamA.wickets} (${result.teamA.overs} ov)`;
  const inn2Text = `${result.teamB.team} replied with ${result.teamB.runs}/${result.teamB.wickets} (${result.teamB.overs} ov)`;

  let text = `${inn1Text} and ${inn2Text}. `;
  if (result.isTie) {
    text += `The match finished in a tie with scores level at ${result.teamA.runs}.`;
  } else if (result.winType === "wickets") {
    text += `${result.winner} chased down the target to win by ${result.margin}.`;
  } else {
    text += `${result.winner} defended their total to win by ${result.margin}.`;
  }

  if (playerOfTheMatch) {
    text += ` ${playerOfTheMatch.name} (${playerOfTheMatch.team}) was named Player of the Match.`;
  }

  const highlights: string[] = [];
  if (playerOfTheMatch) {
    highlights.push(
      `Player of the Match — ${playerOfTheMatch.name} (${playerOfTheMatch.team}): ${playerOfTheMatch.reason}`,
    );
  }

  const topScorer = awards.find((a) => a.id === "highest_run_scorer");
  const topWicket = awards.find((a) => a.id === "highest_wicket_taker");
  const bestPartnership = records.find((r) => r.id === "highest_partnership");
  const highOver = records.find((r) => r.id === "highest_scoring_over");

  if (topScorer && highlights.length < 3) {
    const names = topScorer.winners.map((w) => `${w.name} (${w.valueLabel})`).join(", ");
    highlights.push(`Highest Run Scorer: ${names}.`);
  }
  if (topWicket && highlights.length < 3) {
    const names = topWicket.winners.map((w) => `${w.name} (${w.valueLabel})`).join(", ");
    highlights.push(`Highest Wicket Taker: ${names}.`);
  }
  if (bestPartnership && highlights.length < 3) {
    highlights.push(`Highest Partnership: ${bestPartnership.value} (${bestPartnership.detail}).`);
  }
  if (highOver && highlights.length < 3) {
    highlights.push(`Highest-Scoring Over: ${highOver.value} (${highOver.detail}).`);
  }

  return { text, highlights: highlights.slice(0, 3), source: "deterministic" };
}

export function computePostMatchReport(input: ComputePostMatchInput): PostMatchReport {
  const {
    matchId,
    archiveMatchId,
    loopCount,
    title,
    teamA,
    teamB,
    oversLimit,
    completedAt,
    balls,
    historicalMatches = [],
  } = input;

  const sortedBalls = [...balls].sort((a, b) => a.seq - b.seq);
  const ppEndOver = oversLimit >= 20 ? 6 : Math.max(1, Math.round(oversLimit * 0.3));

  const players = new Map<string, InternalPlayer>();
  const innTotals = {
    1: { runs: 0, wickets: 0, legalBalls: 0, ppRuns: 0, ppWickets: 0 },
    2: { runs: 0, wickets: 0, legalBalls: 0, ppRuns: 0, ppWickets: 0 },
  };
  let totalFours = 0;
  let totalSixes = 0;
  let totalExtras = 0;
  let totalDots = 0;
  const inn2Batters = new Set<string>();

  const overMap = new Map<string, OverAggregate>();
  const partnerships: PartnershipSegment[] = [];
  let currentPartnership: PartnershipSegment | null = null;
  let lastInnings = 0;

  for (const r of sortedBalls) {
    const inn: 1 | 2 = r.innings === 2 ? 2 : 1;
    const battingTeam = inn === 1 ? teamA : teamB;
    const bowlingTeam = inn === 1 ? teamB : teamA;
    const batRuns = Number(r.runs_off_bat);
    const exRuns = Number(r.extras);
    const totRuns = Number(r.total_runs);
    const isLegal = Boolean(r.legal);
    const isWkt = Boolean(r.is_wicket);
    const overNum = Number(r.over_number);

    if (inn !== lastInnings) {
      if (currentPartnership && (currentPartnership.runs > 0 || currentPartnership.legalBalls > 0)) {
        partnerships.push(currentPartnership);
      }
      currentPartnership = {
        innings: inn,
        battingTeam,
        runs: 0,
        legalBalls: 0,
        battersFaced: [],
        broken: false,
      };
      lastInnings = inn;
    }

    if (inn === 2) inn2Batters.add(r.batter);

    innTotals[inn].runs += totRuns;
    if (isLegal) innTotals[inn].legalBalls += 1;
    if (isWkt) innTotals[inn].wickets += 1;
    if (overNum <= ppEndOver) {
      innTotals[inn].ppRuns += totRuns;
      if (isWkt) innTotals[inn].ppWickets += 1;
    }

    if (batRuns === 4) totalFours += 1;
    if (batRuns === 6) totalSixes += 1;
    totalExtras += exRuns;
    if (isLegal && totRuns === 0 && !isWkt) totalDots += 1;

    // Batter stats
    const batPlayer = getOrCreatePlayer(players, r.batter, battingTeam);
    if (!batPlayer.batting) {
      batPlayer.batting = { runs: 0, ballsFaced: 0, fours: 0, sixes: 0, out: false, dismissal: null };
    }
    batPlayer.batting.runs += batRuns;
    if (r.extra_type !== "wide") batPlayer.batting.ballsFaced += 1;
    if (batRuns === 4) batPlayer.batting.fours += 1;
    if (batRuns === 6) batPlayer.batting.sixes += 1;
    if (isWkt) {
      batPlayer.batting.out = true;
      const wt = r.wicket_type ?? "out";
      batPlayer.batting.dismissal =
        wt === "run out" ? "run out" : `${wt} b ${r.bowler}`;
    }

    // Bowler stats
    const bowlPlayer = getOrCreatePlayer(players, r.bowler, bowlingTeam);
    if (!bowlPlayer.bowling) {
      bowlPlayer.bowling = {
        legalBalls: 0,
        maidens: 0,
        runsConceded: 0,
        wickets: 0,
        dots: 0,
        wides: 0,
        noballs: 0,
      };
    }
    let bowlerCharged = 0;
    if (isLegal) bowlPlayer.bowling.legalBalls += 1;
    if (r.extra_type === "wide") {
      bowlPlayer.bowling.wides += 1;
      bowlPlayer.bowling.runsConceded += totRuns;
      bowlerCharged = totRuns;
    } else if (r.extra_type === "noball") {
      bowlPlayer.bowling.noballs += 1;
      bowlPlayer.bowling.runsConceded += totRuns;
      bowlerCharged = totRuns;
    } else if (r.extra_type === "bye" || r.extra_type === "legbye") {
      // Byes and leg-byes are NOT charged to the bowler.
    } else {
      bowlPlayer.bowling.runsConceded += batRuns;
      bowlerCharged = batRuns;
    }
    if (isLegal && bowlerCharged === 0) bowlPlayer.bowling.dots += 1;
    if (isWkt && isBowlerCreditedWicket(r.wicket_type)) {
      bowlPlayer.bowling.wickets += 1;
    }

    // Over aggregate
    const overKey = `${inn}:${overNum}`;
    const oa = overMap.get(overKey) ?? {
      innings: inn,
      battingTeam,
      bowlingTeam,
      over: overNum,
      bowler: r.bowler,
      legalBalls: 0,
      teamRuns: 0,
      bowlerRuns: 0,
      wickets: 0,
      extras: 0,
    };
    if (isLegal) oa.legalBalls += 1;
    oa.teamRuns += totRuns;
    oa.bowlerRuns += bowlerCharged;
    if (isWkt) oa.wickets += 1;
    oa.extras += exRuns;
    overMap.set(overKey, oa);

    // Partnership segment
    if (currentPartnership) {
      currentPartnership.runs += totRuns;
      if (isLegal) currentPartnership.legalBalls += 1;
      if (!currentPartnership.battersFaced.includes(r.batter)) {
        currentPartnership.battersFaced.push(r.batter);
      }
      if (isWkt) {
        currentPartnership.broken = true;
        partnerships.push(currentPartnership);
        currentPartnership = {
          innings: inn,
          battingTeam,
          runs: 0,
          legalBalls: 0,
          battersFaced: [],
          broken: false,
        };
      }
    }
  }

  if (currentPartnership && (currentPartnership.runs > 0 || currentPartnership.legalBalls > 0)) {
    partnerships.push(currentPartnership);
  }

  // Maiden overs (6 legal balls, 0 runs charged to bowler)
  const overs = Array.from(overMap.values());
  for (const oa of overs) {
    if (oa.legalBalls >= 6 && oa.bowlerRuns === 0) {
      const bowlPlayer = getOrCreatePlayer(players, oa.bowler, oa.bowlingTeam);
      if (bowlPlayer.bowling) bowlPlayer.bowling.maidens += 1;
    }
  }

  // Match Result
  const computedRes = computeMatchResult({
    teamA,
    inn1Runs: innTotals[1].runs,
    teamB,
    inn2Runs: innTotals[2].runs,
    inn2Wickets: innTotals[2].wickets,
  });

  const winType: "runs" | "wickets" | "tie" =
    computedRes.winner === null
      ? "tie"
      : computedRes.winner === teamB
        ? "wickets"
        : "runs";
  const winMarginValue =
    winType === "runs"
      ? innTotals[1].runs - innTotals[2].runs
      : winType === "wickets"
        ? Math.max(0, 10 - innTotals[2].wickets)
        : 0;

  const teamTotals: Record<string, number> = {
    [teamA]: innTotals[1].runs,
    [teamB]: innTotals[2].runs,
  };

  // Player of the Match
  const allPlayers = Array.from(players.values());
  const candidates = allPlayers
    .map((player) =>
      computePlayerImpact({
        player,
        winner: computedRes.winner,
        winType,
        winMarginValue,
        teamTotals,
        inn2Batters,
      }),
    )
    .sort((a, b) => {
      if (Math.abs(b.impactScore - a.impactScore) > 1e-6) return b.impactScore - a.impactScore;
      const aWin = computedRes.winner !== null && a.team === computedRes.winner ? 1 : 0;
      const bWin = computedRes.winner !== null && b.team === computedRes.winner ? 1 : 0;
      if (bWin !== aWin) return bWin - aWin;
      const aRaw = (a.batting?.runs ?? 0) + (a.bowling?.wickets ?? 0) * 20;
      const bRaw = (b.batting?.runs ?? 0) + (b.bowling?.wickets ?? 0) * 20;
      if (bRaw !== aRaw) return bRaw - aRaw;
      return a.name.localeCompare(b.name);
    });
  const playerOfTheMatch = candidates[0] ?? null;

  // Match Awards (fair tie handling + omit when none qualify)
  const awards: MatchAward[] = [];
  const batters = allPlayers
    .filter((p): p is InternalPlayer & { batting: NonNullable<InternalPlayer["batting"]> } => p.batting !== null)
    .map((p) => ({ name: p.name, team: p.team, stat: formatBatting(p.batting) }));
  const bowlers = allPlayers
    .filter((p): p is InternalPlayer & { bowling: NonNullable<InternalPlayer["bowling"]> } => p.bowling !== null)
    .map((p) => ({ name: p.name, team: p.team, stat: formatBowling(p.bowling) }));

  // 1. Highest Run Scorer
  const topRunRes = selectTiedWinners(
    batters.filter((b) => b.stat.runs > 0),
    (b) => b.stat.runs,
    "max",
    (b) => ({
      name: b.name,
      team: b.team,
      valueLabel: `${b.stat.runs} (${b.stat.ballsFaced})`,
      detail: `SR ${b.stat.strikeRate.toFixed(1)} · ${b.stat.fours} fours · ${b.stat.sixes} sixes`,
      numericValue: b.stat.runs,
    }),
  );
  if (topRunRes) {
    awards.push({
      id: "highest_run_scorer",
      title: "Highest Run Scorer",
      tied: topRunRes.tied,
      winners: topRunRes.winners,
    });
  }

  // 2. Highest Wicket Taker (bowler-credited only, min 1)
  const topWktRes = selectTiedWinners(
    bowlers.filter((bw) => bw.stat.wickets >= 1),
    (bw) => bw.stat.wickets,
    "max",
    (bw) => ({
      name: bw.name,
      team: bw.team,
      valueLabel: `${bw.stat.wickets}/${bw.stat.runsConceded}`,
      detail: `${bw.stat.overs} ov · Econ ${bw.stat.economy.toFixed(2)}`,
      numericValue: bw.stat.wickets,
    }),
  );
  if (topWktRes) {
    awards.push({
      id: "highest_wicket_taker",
      title: "Highest Wicket Taker",
      tied: topWktRes.tied,
      winners: topWktRes.winners,
    });
  }

  // 3. Best Batting Strike Rate (min 10 balls faced)
  const bestSrRes = selectTiedWinners(
    batters.filter((b) => b.stat.ballsFaced >= 10),
    (b) => b.stat.strikeRate,
    "max",
    (b) => ({
      name: b.name,
      team: b.team,
      valueLabel: `${b.stat.strikeRate.toFixed(1)}`,
      detail: `${b.stat.runs} (${b.stat.ballsFaced})`,
      numericValue: b.stat.strikeRate,
    }),
  );
  if (bestSrRes) {
    awards.push({
      id: "best_strike_rate",
      title: "Best Batting Strike Rate",
      subtitle: "Min 10 balls faced",
      tied: bestSrRes.tied,
      winners: bestSrRes.winners,
    });
  }

  // 4. Best Bowling Economy (min 2 overs = 12 legal balls)
  const bestEconRes = selectTiedWinners(
    bowlers.filter((bw) => bw.stat.legalBalls >= 12),
    (bw) => bw.stat.economy,
    "min",
    (bw) => ({
      name: bw.name,
      team: bw.team,
      valueLabel: `${bw.stat.economy.toFixed(2)}`,
      detail: `${bw.stat.overs} ov · ${bw.stat.wickets}/${bw.stat.runsConceded}`,
      numericValue: bw.stat.economy,
    }),
  );
  if (bestEconRes) {
    awards.push({
      id: "best_economy",
      title: "Best Bowling Economy",
      subtitle: "Min 2 overs bowled",
      tied: bestEconRes.tied,
      winners: bestEconRes.winners,
    });
  }

  // 5. Most Fours
  const most4sRes = selectTiedWinners(
    batters.filter((b) => b.stat.fours >= 1),
    (b) => b.stat.fours,
    "max",
    (b) => ({
      name: b.name,
      team: b.team,
      valueLabel: `${b.stat.fours} ${b.stat.fours === 1 ? "four" : "fours"}`,
      detail: `${b.stat.runs} (${b.stat.ballsFaced})`,
      numericValue: b.stat.fours,
    }),
  );
  if (most4sRes) {
    awards.push({
      id: "most_fours",
      title: "Most Fours",
      tied: most4sRes.tied,
      winners: most4sRes.winners,
    });
  }

  // 6. Most Sixes
  const most6sRes = selectTiedWinners(
    batters.filter((b) => b.stat.sixes >= 1),
    (b) => b.stat.sixes,
    "max",
    (b) => ({
      name: b.name,
      team: b.team,
      valueLabel: `${b.stat.sixes} ${b.stat.sixes === 1 ? "six" : "sixes"}`,
      detail: `${b.stat.runs} (${b.stat.ballsFaced})`,
      numericValue: b.stat.sixes,
    }),
  );
  if (most6sRes) {
    awards.push({
      id: "most_sixes",
      title: "Most Sixes",
      tied: most6sRes.tied,
      winners: most6sRes.winners,
    });
  }

  // 7. Best All-Rounder (meaningful batting + bowling contribution)
  const qualifiedAllRounders = candidates.filter(
    (c) =>
      c.batting !== null &&
      c.bowling !== null &&
      ((c.batting.runs >= 15 && c.bowling.wickets >= 1) ||
        (c.batting.runs >= 10 && c.bowling.wickets >= 2)),
  );
  const bestArRes = selectTiedWinners(
    qualifiedAllRounders,
    (c) => round1(c.breakdown.battingPoints + c.breakdown.bowlingPoints),
    "max",
    (c) => ({
      name: c.name,
      team: c.team,
      valueLabel: `${round1(c.breakdown.battingPoints + c.breakdown.bowlingPoints)} pts`,
      detail: `${c.batting!.runs} (${c.batting!.ballsFaced}) & ${c.bowling!.wickets}/${c.bowling!.runsConceded}`,
      numericValue: round1(c.breakdown.battingPoints + c.breakdown.bowlingPoints),
    }),
  );
  if (bestArRes) {
    awards.push({
      id: "best_all_rounder",
      title: "Best All-Rounder",
      subtitle: "Batting & bowling impact",
      tied: bestArRes.tied,
      winners: bestArRes.winners,
    });
  }

  // Match Records & Highlights (single-match scope)
  const records: MatchRecordItem[] = [];

  if (partnerships.length > 0) {
    const bestP = [...partnerships].sort((a, b) =>
      b.runs !== a.runs ? b.runs - a.runs : a.legalBalls - b.legalBalls,
    )[0];
    if (bestP.runs > 0) {
      const battersText =
        bestP.battersFaced.length >= 2
          ? `${bestP.battersFaced[0]} & ${bestP.battersFaced[1]}`
          : bestP.battersFaced[0] ?? bestP.battingTeam;
      records.push({
        id: "highest_partnership",
        label: "Highest Partnership",
        value: `${bestP.runs} runs (${bestP.legalBalls} balls)`,
        detail: `${bestP.battingTeam} · ${battersText}${bestP.broken ? "" : " (unbroken)"}`,
        scope: "match",
      });
    }
  }

  if (batters.length > 0) {
    const bestBat = [...batters].sort((a, b) =>
      b.stat.runs !== a.stat.runs ? b.stat.runs - a.stat.runs : a.stat.ballsFaced - b.stat.ballsFaced,
    )[0];
    if (bestBat.stat.runs > 0) {
      records.push({
        id: "best_batting_performance",
        label: "Best Batting Performance",
        value: `${bestBat.stat.runs}${bestBat.stat.out ? "" : "*"} (${bestBat.stat.ballsFaced})`,
        detail: `${bestBat.name} (${bestBat.team}) · SR ${bestBat.stat.strikeRate.toFixed(1)}`,
        scope: "match",
      });
    }
  }

  const wktBowlers = bowlers.filter((bw) => bw.stat.wickets >= 1);
  if (wktBowlers.length > 0) {
    const bestBowl = [...wktBowlers].sort((a, b) =>
      b.stat.wickets !== a.stat.wickets
        ? b.stat.wickets - a.stat.wickets
        : a.stat.runsConceded - b.stat.runsConceded,
    )[0];
    records.push({
      id: "best_bowling_figures",
      label: "Best Bowling Figures",
      value: `${bestBowl.stat.wickets}/${bestBowl.stat.runsConceded} (${bestBowl.stat.overs} ov)`,
      detail: `${bestBowl.name} (${bestBowl.team}) · Econ ${bestBowl.stat.economy.toFixed(2)}`,
      scope: "match",
    });
  }

  const ppCandidates = [
    { team: teamA, runs: innTotals[1].ppRuns, wickets: innTotals[1].ppWickets, legalBalls: innTotals[1].legalBalls },
    { team: teamB, runs: innTotals[2].ppRuns, wickets: innTotals[2].ppWickets, legalBalls: innTotals[2].legalBalls },
  ].filter((p) => p.legalBalls > 0);
  if (ppCandidates.length > 0) {
    const bestPP = ppCandidates.sort((a, b) =>
      b.runs !== a.runs ? b.runs - a.runs : a.wickets - b.wickets,
    )[0];
    records.push({
      id: "highest_powerplay",
      label: `Highest Powerplay (Ov 1–${ppEndOver})`,
      value: `${bestPP.runs}/${bestPP.wickets}`,
      detail: `${bestPP.team}`,
      scope: "match",
    });
  }

  if (overs.length > 0) {
    const highestScoring = [...overs].sort((a, b) => b.teamRuns - a.teamRuns)[0];
    records.push({
      id: "highest_scoring_over",
      label: "Highest-Scoring Over",
      value: `${highestScoring.teamRuns} runs`,
      detail: `${highestScoring.battingTeam} Inn ${highestScoring.innings} · Ov ${highestScoring.over} (b ${highestScoring.bowler})`,
      scope: "match",
    });

    const mostExpensive = [...overs].sort((a, b) => b.bowlerRuns - a.bowlerRuns)[0];
    records.push({
      id: "most_expensive_over",
      label: "Most Expensive Over",
      value: `${mostExpensive.bowlerRuns} runs conceded`,
      detail: `${mostExpensive.bowler} (${mostExpensive.bowlingTeam}) · Inn ${mostExpensive.innings} Ov ${mostExpensive.over}`,
      scope: "match",
    });

    // Only completed overs (6 legal balls) qualify for most economical over!
    const completedOvers = overs.filter((o) => o.legalBalls >= 6);
    if (completedOvers.length > 0) {
      const mostEcon = [...completedOvers].sort((a, b) =>
        a.bowlerRuns !== b.bowlerRuns ? a.bowlerRuns - b.bowlerRuns : b.wickets - a.wickets,
      )[0];
      records.push({
        id: "most_economical_over",
        label: "Most Economical Over",
        value: `${mostEcon.bowlerRuns} ${mostEcon.bowlerRuns === 1 ? "run" : "runs"}${mostEcon.wickets > 0 ? `, ${mostEcon.wickets} wkt` : ""}`,
        detail: `${mostEcon.bowler} (${mostEcon.bowlingTeam}) · Inn ${mostEcon.innings} Ov ${mostEcon.over} (completed)`,
        scope: "match",
      });
    }
  }

  const dotBowlers = bowlers.filter((bw) => bw.stat.dots >= 1);
  if (dotBowlers.length > 0) {
    const topDots = [...dotBowlers].sort((a, b) => b.stat.dots - a.stat.dots)[0];
    records.push({
      id: "most_dot_balls",
      label: "Most Dot Balls Bowled",
      value: `${topDots.stat.dots} dots`,
      detail: `${topDots.name} (${topDots.team}) · ${topDots.stat.overs} ov`,
      scope: "match",
    });
  }

  records.push({
    id: "total_boundaries",
    label: "Boundaries & Sixes",
    value: `${totalFours + totalSixes} (${totalFours} × 4s, ${totalSixes} × 6s)`,
    detail: `Across both innings · Extras: ${totalExtras}`,
    scope: "match",
  });

  // Historical records — strictly verified against OTHER completed matches in DB
  const historicalRecords = computeHistoricalRecords({
    teamA,
    teamB,
    inn1Runs: innTotals[1].runs,
    inn2Runs: innTotals[2].runs,
    inn2Wickets: innTotals[2].wickets,
    winner: computedRes.winner,
    winType,
    winMarginValue,
    historicalMatches,
  });

  const baseReport: Omit<PostMatchReport, "summary"> = {
    matchId,
    archiveMatchId,
    loopCount,
    title,
    oversLimit,
    completedAt,
    result: {
      winner: computedRes.winner,
      isTie: winType === "tie",
      winType,
      winMarginValue,
      margin: computedRes.margin,
      summary: computedRes.summary,
      teamA: {
        team: teamA,
        innings: 1,
        runs: innTotals[1].runs,
        wickets: innTotals[1].wickets,
        legalBalls: innTotals[1].legalBalls,
        overs: formatOvers(innTotals[1].legalBalls),
        runRate: computeRunRate(innTotals[1].runs, innTotals[1].legalBalls),
      },
      teamB: {
        team: teamB,
        innings: 2,
        runs: innTotals[2].runs,
        wickets: innTotals[2].wickets,
        legalBalls: innTotals[2].legalBalls,
        overs: formatOvers(innTotals[2].legalBalls),
        runRate: computeRunRate(innTotals[2].runs, innTotals[2].legalBalls),
      },
      totals: {
        totalRuns: innTotals[1].runs + innTotals[2].runs,
        legalBalls: innTotals[1].legalBalls + innTotals[2].legalBalls,
        fours: totalFours,
        sixes: totalSixes,
        boundaries: totalFours + totalSixes,
        wickets: innTotals[1].wickets + innTotals[2].wickets,
        extras: totalExtras,
        dotBalls: totalDots,
      },
    },
    playerOfTheMatch,
    awards,
    records,
    historicalRecords,
    historicalBaselineCount: historicalMatches.length,
  };

  return {
    ...baseReport,
    summary: buildDeterministicMatchSummary(baseReport),
  };
}
