import { query } from "../db/pool";
import type { ExtraType } from "../types";
import { computeRunRate, formatOvers } from "./cricket";
import { isBowlerCreditedWicket, getSquadForTeam } from "./cricketEngine";

interface BallStatRow {
  seq: number;
  loop_count: number;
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

export interface BatterStat {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  strikeRate: number;
  out: boolean;
  dismissal: string | null;
}

export interface BowlerStat {
  name: string;
  legalBalls: number;
  overs: string;
  maidens: number;
  runsConceded: number;
  wickets: number;
  economy: number;
  wides: number;
  noballs: number;
}

export interface FallOfWicket {
  wicketNumber: number;
  score: string;
  overs: string;
  batter: string;
  bowler: string;
  wicketType: string;
  seq: number;
}

export interface OverSummary {
  over: number;
  runs: number;
  wickets: number;
  extras: number;
}

export interface InningsStats {
  innings: number;
  battingTeam: string;
  bowlingTeam: string;
  runs: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  fours: number;
  sixes: number;
  dots: number;
  extras: {
    total: number;
    wides: number;
    noballs: number;
    byes: number;
    legbyes: number;
  };
  batters: BatterStat[];
  bowlers: BowlerStat[];
  fallOfWickets: FallOfWicket[];
  overByOver: OverSummary[];
  topScorer: BatterStat | null;
  topWicketTaker: BowlerStat | null;
  highestOver: OverSummary | null;
  recentBalls: Array<{
    seq: number;
    over: number;
    ballInOver: number;
    batter: string;
    bowler: string;
    runsOffBat: number;
    extras: number;
    extraType: ExtraType;
    totalRuns: number;
    isWicket: boolean;
    wicketType: string | null;
    score: string;
  }>;
}

export interface MatchStatsSnapshot {
  matchId: string;
  title: string;
  teamA: string;
  teamB: string;
  status: string;
  currentInnings: number;
  loopCount: number;
  oversLimit: number;
  totalBallsRecorded: number;
  innings: InningsStats[];
  unavailableData: string[];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function aggregateInnings(
  inningsNum: number,
  battingTeam: string,
  bowlingTeam: string,
  rows: BallStatRow[],
): InningsStats {
  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  let dots = 0;
  const extras = { total: 0, wides: 0, noballs: 0, byes: 0, legbyes: 0 };

  const batterMap = new Map<
    string,
    { runs: number; ballsFaced: number; fours: number; sixes: number; out: boolean; dismissal: string | null }
  >();
  const bowlerMap = new Map<
    string,
    { legalBalls: number; maidens: number; runsConceded: number; wickets: number; wides: number; noballs: number }
  >();
  const overBowlerRuns = new Map<string, { bowler: string; legalBalls: number; runs: number }>();
  const overMap = new Map<number, OverSummary>();
  const fallOfWickets: FallOfWicket[] = [];

  for (const r of rows) {
    const batRuns = Number(r.runs_off_bat);
    const exRuns = Number(r.extras);
    const totRuns = Number(r.total_runs);
    const isLegal = Boolean(r.legal);
    const isWkt = Boolean(r.is_wicket);

    runs += totRuns;
    if (isLegal) legalBalls += 1;
    if (batRuns === 4) fours += 1;
    if (batRuns === 6) sixes += 1;
    if (isLegal && totRuns === 0 && !isWkt) dots += 1;

    extras.total += exRuns;
    if (r.extra_type === "wide") extras.wides += exRuns;
    if (r.extra_type === "noball") extras.noballs += exRuns;
    if (r.extra_type === "bye") extras.byes += exRuns;
    if (r.extra_type === "legbye") extras.legbyes += exRuns;

    const bat = batterMap.get(r.batter) ?? {
      runs: 0,
      ballsFaced: 0,
      fours: 0,
      sixes: 0,
      out: false,
      dismissal: null,
    };
    bat.runs += batRuns;
    if (r.extra_type !== "wide") bat.ballsFaced += 1;
    if (batRuns === 4) bat.fours += 1;
    if (batRuns === 6) bat.sixes += 1;
    if (isWkt) {
      bat.out = true;
      bat.dismissal = `${r.wicket_type ?? "out"} b ${r.bowler}`;
    }
    batterMap.set(r.batter, bat);

    const bowl = bowlerMap.get(r.bowler) ?? {
      legalBalls: 0,
      maidens: 0,
      runsConceded: 0,
      wickets: 0,
      wides: 0,
      noballs: 0,
    };
    let bowlerCharged = 0;
    if (isLegal) bowl.legalBalls += 1;
    if (r.extra_type === "wide") {
      bowl.wides += 1;
      bowl.runsConceded += totRuns;
      bowlerCharged = totRuns;
    } else if (r.extra_type === "noball") {
      bowl.noballs += 1;
      bowl.runsConceded += totRuns;
      bowlerCharged = totRuns;
    } else if (r.extra_type === "bye" || r.extra_type === "legbye") {
      // Byes and leg-byes do not count against the bowler.
    } else {
      bowl.runsConceded += batRuns;
      bowlerCharged = batRuns;
    }
    if (isWkt && isBowlerCreditedWicket(r.wicket_type)) {
      bowl.wickets += 1;
    }
    bowlerMap.set(r.bowler, bowl);

    const overKey = `${r.over_number}:${r.bowler}`;
    const obr = overBowlerRuns.get(overKey) ?? { bowler: r.bowler, legalBalls: 0, runs: 0 };
    if (isLegal) obr.legalBalls += 1;
    obr.runs += bowlerCharged;
    overBowlerRuns.set(overKey, obr);

    const overNum = Number(r.over_number);
    const overEntry = overMap.get(overNum) ?? {
      over: overNum,
      runs: 0,
      wickets: 0,
      extras: 0,
    };
    overEntry.runs += totRuns;
    overEntry.extras += exRuns;
    if (isWkt) overEntry.wickets += 1;
    overMap.set(overNum, overEntry);

    if (isWkt) {
      wickets += 1;
      fallOfWickets.push({
        wicketNumber: wickets,
        score: `${r.score_runs}/${r.score_wickets}`,
        overs: r.score_overs,
        batter: r.batter,
        bowler: r.bowler,
        wicketType: r.wicket_type ?? "out",
        seq: Number(r.seq),
      });
    }
  }

  const squadOrder = getSquadForTeam(battingTeam).batters;
  const orderIndex = (name: string) => {
    const idx = squadOrder.indexOf(name);
    return idx === -1 ? Number.MAX_SAFE_INTEGER : idx;
  };

  // Preserve real batting lineup order (while `topScorer` remains highest runs).
  const batters: BatterStat[] = Array.from(batterMap.entries())
    .map(([name, s], seenIdx) => ({
      name,
      runs: s.runs,
      ballsFaced: s.ballsFaced,
      fours: s.fours,
      sixes: s.sixes,
      strikeRate: s.ballsFaced > 0 ? round2((s.runs / s.ballsFaced) * 100) : 0,
      out: s.out,
      dismissal: s.dismissal,
      _sortKey: orderIndex(name),
      _seenIdx: seenIdx,
    }))
    .sort((a, b) => a._sortKey - b._sortKey || a._seenIdx - b._seenIdx)
    .map(({ _sortKey: _s, _seenIdx: _i, ...stat }) => stat);

  const topScorer =
    batters.length > 0
      ? [...batters].sort(
          (a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate || a.name.localeCompare(b.name),
        )[0]
      : null;

  for (const obr of overBowlerRuns.values()) {
    if (obr.legalBalls === 6 && obr.runs === 0) {
      const bowl = bowlerMap.get(obr.bowler);
      if (bowl) bowl.maidens += 1;
    }
  }

  const bowlers: BowlerStat[] = Array.from(bowlerMap.entries())
    .map(([name, s]) => ({
      name,
      legalBalls: s.legalBalls,
      overs: formatOvers(s.legalBalls),
      maidens: s.maidens,
      runsConceded: s.runsConceded,
      wickets: s.wickets,
      economy: s.legalBalls > 0 ? round2(s.runsConceded / (s.legalBalls / 6)) : 0,
      wides: s.wides,
      noballs: s.noballs,
    }))
    .sort((a, b) => b.wickets - a.wickets || a.economy - b.economy || a.name.localeCompare(b.name));

  const overByOver = Array.from(overMap.values()).sort((a, b) => a.over - b.over);
  const highestOver =
    overByOver.length > 0
      ? [...overByOver].sort((a, b) => b.runs - a.runs || a.over - b.over)[0]
      : null;

  const recentBalls = rows.slice(-10).map((r) => ({
    seq: Number(r.seq),
    over: Number(r.over_number),
    ballInOver: Number(r.ball_in_over),
    batter: r.batter,
    bowler: r.bowler,
    runsOffBat: Number(r.runs_off_bat),
    extras: Number(r.extras),
    extraType: r.extra_type,
    totalRuns: Number(r.total_runs),
    isWicket: Boolean(r.is_wicket),
    wicketType: r.wicket_type,
    score: `${r.score_runs}/${r.score_wickets} (${r.score_overs})`,
  }));

  return {
    innings: inningsNum,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate: computeRunRate(runs, legalBalls),
    fours,
    sixes,
    dots,
    extras,
    batters,
    bowlers,
    fallOfWickets,
    overByOver,
    topScorer,
    topWicketTaker: bowlers[0] ?? null,
    highestOver,
    recentBalls,
  };
}

export async function buildMatchStats(
  matchId: string,
  options?: { loopCount?: number; inningsOnly?: number },
): Promise<MatchStatsSnapshot | null> {
  const matchRes = await query<{
    id: string;
    title: string;
    team_a: string;
    team_b: string;
    status: string;
    innings: number;
    loop_count: number;
    overs_limit: number;
    source_match_id: string | null;
  }>(
    `SELECT id, title, team_a, team_b, status, innings, loop_count, overs_limit, source_match_id
     FROM matches
     WHERE id = $1`,
    [matchId],
  );

  const match = matchRes.rows[0];
  if (!match) return null;

  const ballsMatchId = match.source_match_id ?? matchId;
  const loopCount = options?.loopCount ?? Number(match.loop_count);
  const params: unknown[] = [ballsMatchId, loopCount];
  let inningsFilter = "";
  if (options?.inningsOnly !== undefined) {
    params.push(options.inningsOnly);
    inningsFilter = ` AND innings = $3`;
  }

  const ballsRes = await query<BallStatRow>(
    `SELECT seq, loop_count, innings, over_number, ball_in_over, legal,
            runs_off_bat, extras, extra_type, total_runs, is_wicket, wicket_type,
            batter, bowler, score_runs, score_wickets, score_overs
     FROM balls
     WHERE match_id = $1 AND loop_count = $2${inningsFilter}
     ORDER BY seq ASC`,
    params,
  );

  const inn1Rows = ballsRes.rows.filter((r) => Number(r.innings) === 1);
  const inn2Rows = ballsRes.rows.filter((r) => Number(r.innings) === 2);
  const innings: InningsStats[] = [];

  if (inn1Rows.length > 0 || options?.inningsOnly === 1) {
    innings.push(aggregateInnings(1, match.team_a, match.team_b, inn1Rows));
  }
  if (inn2Rows.length > 0 || options?.inningsOnly === 2) {
    innings.push(aggregateInnings(2, match.team_b, match.team_a, inn2Rows));
  }

  return {
    matchId: match.id,
    title: match.title,
    teamA: match.team_a,
    teamB: match.team_b,
    status: match.status,
    currentInnings: Number(match.innings),
    loopCount,
    oversLimit: Number(match.overs_limit),
    totalBallsRecorded: ballsRes.rows.length,
    innings,
    unavailableData: [
      "toss_result",
      "weather_or_rain",
      "pitch_report",
      "venue_or_stadium",
      "player_career_stats",
      "player_age_or_biography",
      "umpire_names",
      "crowd_attendance",
      "future_match_outcome",
      "head_to_head_history",
      "team_rankings_or_points_table",
    ],
  };
}
