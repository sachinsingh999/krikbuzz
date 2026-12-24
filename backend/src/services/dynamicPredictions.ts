import { query, withTransaction } from "../db/pool";
import type { BallEvent } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { PredictionError } from "./predictions";
import {
  assignPredictionsForUser,
  evaluatePredictionSettlement,
  generateEligiblePredictions,
  PREDICTION_TEMPLATES,
  type DynamicPredictionStatus,
  type MatchPredictionContext,
  type PredictionCategory,
  type PredictionDifficulty,
  type SettlementBall,
} from "./predictionEngine";

export interface DynamicPredictionOption {
  optionKey: string;
  label: string;
}

export interface DynamicPredictionView {
  id: string;
  eventKey: string;
  matchId: string;
  loopCount: number;
  innings: number;
  templateId: string;
  category: PredictionCategory;
  format: string;
  questionText: string;
  difficulty: PredictionDifficulty;
  rewardPoints: number;
  playerName: string | null;
  teamCode: string | null;
  opponentCode: string | null;
  eventRef: string | null;
  status: DynamicPredictionStatus;
  opensAt: string;
  lockOver: number | null;
  lockInnings: number | null;
  winningOptionKey: string | null;
  settledAt: string | null;
  options: DynamicPredictionOption[];
  userPick?: {
    selectedOptionKey: string;
    status: "submitted" | "won" | "lost" | "void" | "cancelled";
    pointsAwarded: number;
    submittedAt: string;
  } | null;
  resultDetail?: string | null;
}

export interface UserPredictionStatsView {
  totalPoints: number;
  correctCount: number;
  incorrectCount: number;
  voidCount: number;
  accuracyPct: number;
  currentStreak: number;
  longestStreak: number;
}

export interface DynamicLeaderboardEntry {
  rank: number;
  userId: string;
  name: string;
  totalPoints: number;
  correctCount: number;
  incorrectCount: number;
  accuracyPct: number;
  currentStreak: number;
}

let templatesSeeded = false;

export async function ensurePredictionTemplatesSeeded(): Promise<void> {
  if (templatesSeeded) return;
  for (const tpl of PREDICTION_TEMPLATES) {
    await query(
      `INSERT INTO prediction_templates (
         id, category, title, prompt_template, settlement_rule,
         base_difficulty, base_points, supported_formats, enabled
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, TRUE)
       ON CONFLICT (id) DO NOTHING`,
      [
        tpl.id,
        tpl.category,
        tpl.title,
        tpl.promptTemplate,
        tpl.settlementRule,
        tpl.baseDifficulty,
        tpl.basePoints,
        JSON.stringify(tpl.supportedFormats),
      ],
    );
  }
  templatesSeeded = true;
}

interface MatchSnapshotRow {
  id: string;
  status: string;
  format: string;
  overs_limit: number;
  loop_count: number;
  innings: number;
  team_a: string;
  team_b: string;
  inn1_runs: number;
  inn1_wickets: number;
  inn1_legal_balls: number;
  inn2_runs: number;
  inn2_wickets: number;
  inn2_legal_balls: number;
}

async function loadMatchBallsForLoop(
  matchId: string,
  loopCount: number,
): Promise<SettlementBall[]> {
  const res = await query<{
    innings: number;
    over_number: number;
    legal: boolean;
    runs_off_bat: number;
    total_runs: number;
    is_wicket: boolean;
    wicket_type: string | null;
    batter: string;
    bowler: string;
  }>(
    `SELECT innings, over_number, legal, runs_off_bat, total_runs,
            is_wicket, wicket_type, batter, bowler
     FROM balls
     WHERE match_id = $1 AND loop_count = $2
     ORDER BY seq ASC`,
    [matchId, loopCount],
  );
  return res.rows.map((r) => ({
    innings: Number(r.innings),
    over: Number(r.over_number),
    legal: Boolean(r.legal),
    runsOffBat: Number(r.runs_off_bat),
    totalRuns: Number(r.total_runs),
    isWicket: Boolean(r.is_wicket),
    wicketType: r.wicket_type,
    batter: r.batter,
    bowler: r.bowler,
  }));
}

function buildContextFromFacts(
  match: MatchSnapshotRow,
  balls: SettlementBall[],
): MatchPredictionContext {
  const innings = (Number(match.innings) === 2 ? 2 : 1) as 1 | 2;
  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;
  const innBalls = balls.filter((b) => b.innings === innings);

  const batMap = new Map<string, { runs: number; ballsFaced: number; out: boolean }>();
  const bowlMap = new Map<string, { wickets: number; legalBalls: number }>();

  for (const b of innBalls) {
    const bt = batMap.get(b.batter) ?? { runs: 0, ballsFaced: 0, out: false };
    bt.runs += b.runsOffBat;
    if (b.legal) bt.ballsFaced += 1;
    if (b.isWicket) bt.out = true;
    batMap.set(b.batter, bt);

    const bw = bowlMap.get(b.bowler) ?? { wickets: 0, legalBalls: 0 };
    if (b.legal) bw.legalBalls += 1;
    if (b.isWicket && (b.wicketType ?? "").toLowerCase() !== "runout") {
      bw.wickets += 1;
    }
    bowlMap.set(b.bowler, bw);
  }

  const runs = innings === 1 ? Number(match.inn1_runs) : Number(match.inn2_runs);
  const wickets = innings === 1 ? Number(match.inn1_wickets) : Number(match.inn2_wickets);
  const legalBalls =
    innings === 1 ? Number(match.inn1_legal_balls) : Number(match.inn2_legal_balls);
  const activeBowler = innBalls.length > 0 ? innBalls[innBalls.length - 1].bowler : null;

  return {
    matchId: match.id,
    loopCount: Number(match.loop_count),
    status: match.status,
    format: match.format || "T20",
    oversLimit: Number(match.overs_limit || 20),
    innings,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    target: innings === 2 ? Number(match.inn1_runs) + 1 : null,
    batters: Array.from(batMap.entries()).map(([name, s]) => ({
      name,
      runs: s.runs,
      ballsFaced: s.ballsFaced,
      out: s.out,
    })),
    bowlers: Array.from(bowlMap.entries()).map(([name, s]) => ({
      name,
      wickets: s.wickets,
      legalBalls: s.legalBalls,
    })),
    activeBowler,
  };
}

async function generateAndPersistPool(ctx: MatchPredictionContext): Promise<number> {
  await ensurePredictionTemplatesSeeded();
  const specs = generateEligiblePredictions(ctx);
  let created = 0;

  for (const spec of specs) {
    const res = await query<{ id: string }>(
      `INSERT INTO dynamic_predictions (
         event_key, match_id, loop_count, innings, template_id, category,
         format, question_text, parameters, settlement_rule, difficulty,
         reward_points, player_name, team_code, opponent_code, event_ref,
         status, lock_innings, lock_over
       ) VALUES (
         $1, $2, $3, $4, $5, $6,
         $7, $8, $9::jsonb, $10::jsonb, $11,
         $12, $13, $14, $15, $16,
         'open', $17, $18
       )
       ON CONFLICT (event_key) DO NOTHING
       RETURNING id`,
      [
        spec.eventKey,
        ctx.matchId,
        ctx.loopCount,
        spec.innings,
        spec.templateId,
        spec.category,
        spec.format,
        spec.questionText,
        JSON.stringify(spec.parameters),
        JSON.stringify(spec.settlementRule),
        spec.difficulty,
        spec.rewardPoints,
        spec.playerName,
        spec.teamCode,
        spec.opponentCode,
        spec.eventRef,
        spec.lockInnings,
        spec.lockOver,
      ],
    );

    const insertedId = res.rows[0]?.id;
    if (insertedId) {
      created += 1;
      for (let idx = 0; idx < spec.options.length; idx++) {
        const opt = spec.options[idx];
        await query(
          `INSERT INTO prediction_options (prediction_id, option_key, label, sort_order)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (prediction_id, option_key) DO NOTHING`,
          [insertedId, opt.optionKey, opt.label, idx],
        );
      }
    }
  }

  return created;
}

async function lockStartedPredictions(
  matchId: string,
  loopCount: number,
  currentInnings: number,
  balls: SettlementBall[],
): Promise<number> {
  const startedOvers = new Set<string>();
  for (const b of balls) {
    startedOvers.add(`${b.innings}:${b.over}`);
  }

  const openRes = await query<{
    id: string;
    lock_innings: number | null;
    lock_over: number | null;
  }>(
    `SELECT id, lock_innings, lock_over
     FROM dynamic_predictions
     WHERE match_id = $1 AND loop_count = $2 AND status = 'open'`,
    [matchId, loopCount],
  );

  let locked = 0;
  for (const row of openRes.rows) {
    const li = row.lock_innings !== null ? Number(row.lock_innings) : null;
    const lo = row.lock_over !== null ? Number(row.lock_over) : null;
    if (li === null) continue;
    const shouldLock =
      currentInnings > li ||
      (lo !== null && startedOvers.has(`${li}:${lo}`));

    if (shouldLock) {
      const upd = await query(
        `UPDATE dynamic_predictions
         SET status = 'locked', locks_at = COALESCE(locks_at, NOW())
         WHERE id = $1 AND status = 'open'`,
        [row.id],
      );
      locked += upd.rowCount ?? 0;
    }
  }
  return locked;
}

async function settleOnePrediction(params: {
  predictionId: string;
  matchId: string;
  loopCount: number;
  rewardPoints: number;
  outcome: "settled" | "void";
  winningOptionKey: string | null;
  evidence: Record<string, unknown>;
  detail: string;
}): Promise<boolean> {
  return withTransaction(async (client) => {
    const predRes = await client.query<{ status: string }>(
      `SELECT status FROM dynamic_predictions WHERE id = $1 FOR UPDATE`,
      [params.predictionId],
    );
    const cur = predRes.rows[0]?.status;
    if (!cur || cur === "settled" || cur === "void" || cur === "cancelled") {
      return false;
    }

    await client.query(
      `UPDATE dynamic_predictions
       SET status = $2,
           winning_option_key = $3,
           settled_at = NOW(),
           locks_at = COALESCE(locks_at, NOW())
       WHERE id = $1`,
      [params.predictionId, params.outcome, params.winningOptionKey],
    );

    await client.query(
      `INSERT INTO prediction_results (prediction_id, outcome, winning_option_key, evidence, detail)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       ON CONFLICT (prediction_id) DO NOTHING`,
      [
        params.predictionId,
        params.outcome,
        params.winningOptionKey,
        JSON.stringify(params.evidence),
        params.detail,
      ],
    );

    const picksRes = await client.query<{
      user_id: string;
      selected_option_key: string;
    }>(
      `SELECT user_id, selected_option_key
       FROM user_predictions
       WHERE prediction_id = $1 AND status = 'submitted'`,
      [params.predictionId],
    );

    for (const pick of picksRes.rows) {
      const isVoid = params.outcome === "void" || params.winningOptionKey === null;
      const isWon = !isVoid && pick.selected_option_key === params.winningOptionKey;
      const pts = isWon ? params.rewardPoints : 0;
      const nextStatus = isVoid ? "void" : isWon ? "won" : "lost";

      await client.query(
        `UPDATE user_predictions
         SET status = $2, points_awarded = $3, settled_at = NOW()
         WHERE prediction_id = $1 AND user_id = $4 AND status = 'submitted'`,
        [params.predictionId, nextStatus, pts, pick.user_id],
      );

      // Idempotent ledger insert (unique per user_id + prediction_id)
      const ledgerIns = await client.query(
        `INSERT INTO prediction_points_ledger (
           user_id, prediction_id, match_id, loop_count, points_delta, reason
         ) VALUES ($1, $2, $3, $4, $5, $6)
         ON CONFLICT (user_id, prediction_id) DO NOTHING`,
        [
          pick.user_id,
          params.predictionId,
          params.matchId,
          params.loopCount,
          pts,
          isVoid ? "Prediction voided" : isWon ? "Correct prediction" : "Incorrect prediction",
        ],
      );

      if ((ledgerIns.rowCount ?? 0) > 0) {
        await client.query(
          `INSERT INTO user_prediction_stats (
             user_id, total_points, correct_count, incorrect_count,
             void_count, current_streak, longest_streak
           ) VALUES (
             $1, $2, $3, $4, $5, $6, $6
           )
           ON CONFLICT (user_id) DO UPDATE SET
             total_points = user_prediction_stats.total_points + EXCLUDED.total_points,
             correct_count = user_prediction_stats.correct_count + EXCLUDED.correct_count,
             incorrect_count = user_prediction_stats.incorrect_count + EXCLUDED.incorrect_count,
             void_count = user_prediction_stats.void_count + EXCLUDED.void_count,
             current_streak = CASE
               WHEN EXCLUDED.void_count > 0 THEN user_prediction_stats.current_streak
               WHEN EXCLUDED.correct_count > 0 THEN user_prediction_stats.current_streak + 1
               ELSE 0
             END,
             longest_streak = GREATEST(
               user_prediction_stats.longest_streak,
               CASE
                 WHEN EXCLUDED.correct_count > 0 THEN user_prediction_stats.current_streak + 1
                 ELSE user_prediction_stats.current_streak
               END
             ),
             updated_at = NOW()`,
          [
            pick.user_id,
            pts,
            isWon ? 1 : 0,
            !isVoid && !isWon ? 1 : 0,
            isVoid ? 1 : 0,
            isWon ? 1 : 0,
          ],
        );
      }
    }

    return true;
  });
}

async function settleEligiblePredictions(params: {
  match: MatchSnapshotRow;
  balls: SettlementBall[];
  winner?: string | null;
  marginType?: "runs" | "wickets" | "tie" | null;
  marginValue?: number | null;
}): Promise<number> {
  const { match, balls } = params;
  const activeRes = await query<{
    id: string;
    reward_points: number;
    settlement_rule: Record<string, unknown>;
  }>(
    `SELECT id, reward_points, settlement_rule
     FROM dynamic_predictions
     WHERE match_id = $1 AND loop_count = $2 AND status IN ('open', 'locked')`,
    [match.id, Number(match.loop_count)],
  );

  let settled = 0;
  for (const row of activeRes.rows) {
    const evaluation = evaluatePredictionSettlement(row.settlement_rule ?? {}, {
      status: match.status,
      innings: Number(match.innings),
      balls,
      inn1Runs: Number(match.inn1_runs),
      inn1Wickets: Number(match.inn1_wickets),
      inn2Runs: Number(match.inn2_runs),
      inn2Wickets: Number(match.inn2_wickets),
      teamA: match.team_a,
      teamB: match.team_b,
      winner: params.winner ?? null,
      marginType: params.marginType ?? null,
      marginValue: params.marginValue ?? null,
      isAbandoned: match.status === "abandoned" || match.status === "cancelled",
    });

    if (!evaluation) continue;
    const didSettle = await settleOnePrediction({
      predictionId: row.id,
      matchId: match.id,
      loopCount: Number(match.loop_count),
      rewardPoints: Number(row.reward_points),
      outcome: evaluation.outcome,
      winningOptionKey: evaluation.winningOptionKey,
      evidence: evaluation.evidence,
      detail: evaluation.detail,
    });
    if (didSettle) settled += 1;
  }
  return settled;
}

/**
 * Real-time pipeline executed after each ball delivery (non-blocking).
 * 1) Locks started predictions
 * 2) Settles/voids completed predictions idempotently
 * 3) Generates newly eligible context-aware predictions
 */
export async function processBallForDynamicPredictions(ball: BallEvent): Promise<void> {
  const matchRes = await query<MatchSnapshotRow>(
    `SELECT id, status, format, overs_limit, loop_count, innings, team_a, team_b,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls
     FROM matches WHERE id = $1`,
    [ball.matchId],
  );
  const match = matchRes.rows[0];
  if (!match) return;

  const loopCount = Number(match.loop_count);
  const balls = await loadMatchBallsForLoop(match.id, loopCount);

  const locked = await lockStartedPredictions(match.id, loopCount, Number(match.innings), balls);
  const settled = await settleEligiblePredictions({ match, balls });
  const ctx = buildContextFromFacts(match, balls);
  const created = await generateAndPersistPool(ctx);

  if (locked > 0 || settled > 0 || created > 0) {
    broadcastToMatch(match.id, {
      type: "dynamic_predictions_updated",
      matchId: match.id,
      loopCount,
      locked,
      settled,
      created,
      timestamp: new Date().toISOString(),
    });
  }
}

export async function settleMatchEndDynamicPredictions(params: {
  matchId: string;
  loopCount: number;
  winner: string | null;
  marginType?: "runs" | "wickets" | "tie" | null;
  marginValue?: number | null;
}): Promise<void> {
  const matchRes = await query<MatchSnapshotRow>(
    `SELECT id, status, format, overs_limit, loop_count, innings, team_a, team_b,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls
     FROM matches WHERE id = $1`,
    [params.matchId],
  );
  const match = matchRes.rows[0];
  if (!match) return;

  const snapshot: MatchSnapshotRow = {
    ...match,
    loop_count: params.loopCount,
    status: "completed",
  };
  const balls = await loadMatchBallsForLoop(params.matchId, params.loopCount);
  const settled = await settleEligiblePredictions({
    match: snapshot,
    balls,
    winner: params.winner,
    marginType: params.marginType ?? null,
    marginValue: params.marginValue ?? null,
  });

  if (settled > 0) {
    broadcastToMatch(params.matchId, {
      type: "dynamic_predictions_updated",
      matchId: params.matchId,
      loopCount: params.loopCount,
      locked: 0,
      settled,
      created: 0,
      timestamp: new Date().toISOString(),
    });
  }
}

export async function getUserPredictionStats(userId: string): Promise<UserPredictionStatsView> {
  const res = await query<{
    total_points: number;
    correct_count: number;
    incorrect_count: number;
    void_count: number;
    current_streak: number;
    longest_streak: number;
  }>(
    `SELECT total_points, correct_count, incorrect_count, void_count,
            current_streak, longest_streak
     FROM user_prediction_stats WHERE user_id = $1`,
    [userId],
  );
  const row = res.rows[0];
  if (!row) {
    return {
      totalPoints: 0,
      correctCount: 0,
      incorrectCount: 0,
      voidCount: 0,
      accuracyPct: 0,
      currentStreak: 0,
      longestStreak: 0,
    };
  }
  const decided = Number(row.correct_count) + Number(row.incorrect_count);
  return {
    totalPoints: Number(row.total_points),
    correctCount: Number(row.correct_count),
    incorrectCount: Number(row.incorrect_count),
    voidCount: Number(row.void_count),
    accuracyPct: decided > 0 ? Math.round((Number(row.correct_count) / decided) * 1000) / 10 : 0,
    currentStreak: Number(row.current_streak),
    longestStreak: Number(row.longest_streak),
  };
}

async function hydratePredictions(
  ids: string[],
  userId?: string,
): Promise<DynamicPredictionView[]> {
  if (ids.length === 0) return [];
  const [predRes, optsRes, resDetails, picksRes] = await Promise.all([
    query<{
      id: string;
      event_key: string;
      match_id: string;
      loop_count: number;
      innings: number;
      template_id: string;
      category: PredictionCategory;
      format: string;
      question_text: string;
      difficulty: PredictionDifficulty;
      reward_points: number;
      player_name: string | null;
      team_code: string | null;
      opponent_code: string | null;
      event_ref: string | null;
      status: DynamicPredictionStatus;
      opens_at: Date;
      lock_over: number | null;
      lock_innings: number | null;
      winning_option_key: string | null;
      settled_at: Date | null;
    }>(
      `SELECT id, event_key, match_id, loop_count, innings, template_id, category,
              format, question_text, difficulty, reward_points, player_name,
              team_code, opponent_code, event_ref, status, opens_at, lock_over,
              lock_innings, winning_option_key, settled_at
       FROM dynamic_predictions
       WHERE id = ANY($1::uuid[])`,
      [ids],
    ),
    query<{
      prediction_id: string;
      option_key: string;
      label: string;
    }>(
      `SELECT prediction_id, option_key, label
       FROM prediction_options
       WHERE prediction_id = ANY($1::uuid[])
       ORDER BY sort_order ASC`,
      [ids],
    ),
    query<{ prediction_id: string; detail: string }>(
      `SELECT prediction_id, detail FROM prediction_results WHERE prediction_id = ANY($1::uuid[])`,
      [ids],
    ),
    userId
      ? query<{
          prediction_id: string;
          selected_option_key: string;
          status: "submitted" | "won" | "lost" | "void" | "cancelled";
          points_awarded: number;
          submitted_at: Date;
        }>(
          `SELECT prediction_id, selected_option_key, status, points_awarded, submitted_at
           FROM user_predictions
           WHERE user_id = $1 AND prediction_id = ANY($2::uuid[])`,
          [userId, ids],
        )
      : Promise.resolve({ rows: [] as Array<{
          prediction_id: string;
          selected_option_key: string;
          status: "submitted" | "won" | "lost" | "void" | "cancelled";
          points_awarded: number;
          submitted_at: Date;
        }> }),
  ]);

  const optsMap = new Map<string, DynamicPredictionOption[]>();
  for (const o of optsRes.rows) {
    const arr = optsMap.get(o.prediction_id) ?? [];
    arr.push({ optionKey: o.option_key, label: o.label });
    optsMap.set(o.prediction_id, arr);
  }

  const detailMap = new Map(resDetails.rows.map((r) => [r.prediction_id, r.detail]));

  const pickMap = new Map<
    string,
    {
      selectedOptionKey: string;
      status: "submitted" | "won" | "lost" | "void" | "cancelled";
      pointsAwarded: number;
      submittedAt: string;
    }
  >();
  for (const p of picksRes.rows) {
    pickMap.set(p.prediction_id, {
      selectedOptionKey: p.selected_option_key,
      status: p.status,
      pointsAwarded: Number(p.points_awarded),
      submittedAt: new Date(p.submitted_at).toISOString(),
    });
  }

  const byId = new Map(predRes.rows.map((r) => [r.id, r]));
  return ids
    .map((id) => byId.get(id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      id: r.id,
      eventKey: r.event_key,
      matchId: r.match_id,
      loopCount: Number(r.loop_count),
      innings: Number(r.innings),
      templateId: r.template_id,
      category: r.category,
      format: r.format,
      questionText: r.question_text,
      difficulty: r.difficulty,
      rewardPoints: Number(r.reward_points),
      playerName: r.player_name,
      teamCode: r.team_code,
      opponentCode: r.opponent_code,
      eventRef: r.event_ref,
      status: r.status,
      opensAt: new Date(r.opens_at).toISOString(),
      lockOver: r.lock_over === null ? null : Number(r.lock_over),
      lockInnings: r.lock_innings === null ? null : Number(r.lock_innings),
      winningOptionKey: r.winning_option_key,
      settledAt: r.settled_at ? new Date(r.settled_at).toISOString() : null,
      options: optsMap.get(r.id) ?? [],
      userPick: pickMap.get(r.id) ?? null,
      resultDetail: detailMap.get(r.id) ?? null,
    }));
}

export async function getDynamicPredictionsForUser(params: {
  matchId: string;
  userId?: string | null;
  favoriteTeams?: string[];
  favoritePlayers?: string[];
}): Promise<{
  active: DynamicPredictionView[];
  recentSettled: DynamicPredictionView[];
  stats: UserPredictionStatsView | null;
  matchStatus: string;
}> {
  const matchRes = await query<MatchSnapshotRow>(
    `SELECT id, status, format, overs_limit, loop_count, innings, team_a, team_b,
            inn1_runs, inn1_wickets, inn1_legal_balls,
            inn2_runs, inn2_wickets, inn2_legal_balls
     FROM matches WHERE id = $1`,
    [params.matchId],
  );
  const match = matchRes.rows[0];
  if (!match) throw new PredictionError(404, "Match not found");

  const loopCount = Number(match.loop_count);
  await ensurePredictionTemplatesSeeded();

  // Keep pool, lock states, and settlements fresh when client loads predictions
  if (match.status === "live" || match.status === "paused") {
    const balls = await loadMatchBallsForLoop(match.id, loopCount);
    await lockStartedPredictions(match.id, loopCount, Number(match.innings), balls);
    await settleEligiblePredictions({ match, balls });
    const ctx = buildContextFromFacts(match, balls);
    await generateAndPersistPool(ctx);
  }

  const openRes = await query<{
    id: string;
    event_key: string;
    category: PredictionCategory;
    difficulty: PredictionDifficulty;
    reward_points: number;
    team_code: string | null;
    opponent_code: string | null;
    player_name: string | null;
  }>(
    `SELECT id, event_key, category, difficulty, reward_points, team_code, opponent_code, player_name
     FROM dynamic_predictions
     WHERE match_id = $1 AND loop_count = $2 AND status = 'open'
     ORDER BY created_at DESC`,
    [match.id, loopCount],
  );

  let activeIds: string[] = [];
  if (params.userId) {
    // Keep existing still-OPEN assignments stable on refresh
    const existingRes = await query<{ prediction_id: string }>(
      `SELECT a.prediction_id
       FROM user_prediction_assignments a
       JOIN dynamic_predictions p ON p.id = a.prediction_id
       WHERE a.user_id = $1 AND a.match_id = $2 AND a.loop_count = $3 AND p.status = 'open'
       ORDER BY a.assigned_at ASC`,
      [params.userId, match.id, loopCount],
    );
    const kept = existingRes.rows.map((r) => r.prediction_id);

    const MAX_ACTIVE_PER_OVER = 2;
    if (kept.length >= MAX_ACTIVE_PER_OVER) {
      activeIds = kept.slice(0, MAX_ACTIVE_PER_OVER);
    } else {
      const keptSet = new Set(kept);
      const remainingPool = openRes.rows
        .filter((r) => !keptSet.has(r.id))
        .map((r) => ({
          id: r.id,
          eventKey: r.event_key,
          category: r.category,
          difficulty: r.difficulty,
          rewardPoints: Number(r.reward_points),
          teamCode: r.team_code,
          opponentCode: r.opponent_code,
          playerName: r.player_name,
        }));

      const picks = assignPredictionsForUser({
        userId: params.userId,
        matchKey: `${match.id}:${loopCount}`,
        pool: remainingPool,
        targetCount: Math.max(1, MAX_ACTIVE_PER_OVER - kept.length),
        favoriteTeams: params.favoriteTeams,
        favoritePlayers: params.favoritePlayers,
      });

      const toAssign = picks.slice(0, Math.max(0, MAX_ACTIVE_PER_OVER - kept.length));
      for (const item of toAssign) {
        await query(
          `INSERT INTO user_prediction_assignments (user_id, match_id, loop_count, prediction_id)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (user_id, prediction_id) DO NOTHING`,
          [params.userId, match.id, loopCount, item.id],
        );
      }
      activeIds = [...kept, ...toAssign.map((x) => x.id)].slice(0, MAX_ACTIVE_PER_OVER);
    }
  } else {
    // Guest read-only preview of up to 2 diverse open predictions
    activeIds = assignPredictionsForUser({
      userId: "guest-preview",
      matchKey: `${match.id}:${loopCount}`,
      pool: openRes.rows.map((r) => ({
        id: r.id,
        eventKey: r.event_key,
        category: r.category,
        difficulty: r.difficulty,
        rewardPoints: Number(r.reward_points),
        teamCode: r.team_code,
        opponentCode: r.opponent_code,
        playerName: r.player_name,
      })),
      targetCount: 2,
    }).map((x) => x.id);
  }

  // Include ONLY predictions the user actually answered (submitted/won/lost; excludes unplayed, void & active cards above).
  const activeSetArr = activeIds;
  const recentRes = params.userId
    ? await query<{ id: string }>(
        `SELECT p.id
         FROM dynamic_predictions p
         JOIN user_predictions up ON up.prediction_id = p.id AND up.user_id = $3
         WHERE p.match_id = $1
           AND p.loop_count = $2
           AND up.status IN ('submitted', 'won', 'lost')
           AND NOT (p.id = ANY($4::uuid[]))
         ORDER BY COALESCE(p.settled_at, up.submitted_at) DESC
         LIMIT 8`,
        [match.id, loopCount, params.userId, activeSetArr],
      )
    : { rows: [] as Array<{ id: string }> };

  const [active, recentSettled, stats] = await Promise.all([
    hydratePredictions(activeIds, params.userId ?? undefined),
    hydratePredictions(
      recentRes.rows.map((r) => r.id),
      params.userId ?? undefined,
    ),
    params.userId ? getUserPredictionStats(params.userId) : Promise.resolve(null),
  ]);

  return { active, recentSettled, stats, matchStatus: match.status };
}

export async function submitDynamicPrediction(params: {
  matchId: string;
  userId: string;
  predictionId: string;
  optionKey: string;
}): Promise<DynamicPredictionView> {
  const predId = await withTransaction(async (client) => {
    const matchRes = await client.query<{
      status: string;
      loop_count: number;
      innings: number;
    }>(
      `SELECT status, loop_count, innings FROM matches WHERE id = $1 FOR SHARE`,
      [params.matchId],
    );
    const match = matchRes.rows[0];
    if (!match) throw new PredictionError(404, "Match not found");
    if (
      match.status === "completed" ||
      match.status === "abandoned" ||
      match.status === "cancelled"
    ) {
      throw new PredictionError(409, "Match is finished; predictions are closed");
    }

    const predRes = await client.query<{
      id: string;
      match_id: string;
      loop_count: number;
      status: DynamicPredictionStatus;
      lock_innings: number | null;
      lock_over: number | null;
    }>(
      `SELECT id, match_id, loop_count, status, lock_innings, lock_over
       FROM dynamic_predictions
       WHERE id = $1 FOR UPDATE`,
      [params.predictionId],
    );
    const pred = predRes.rows[0];
    if (!pred || pred.match_id !== params.matchId) {
      throw new PredictionError(404, "Prediction not found for this match");
    }
    if (pred.status !== "open") {
      throw new PredictionError(409, `Prediction is ${pred.status}; submissions are closed`);
    }

    // Server-side event verification: reject if triggering over has already started
    if (pred.lock_innings !== null && pred.lock_over !== null) {
      if (Number(match.innings) > Number(pred.lock_innings)) {
        throw new PredictionError(409, "Target innings already passed; prediction locked");
      }
      const ballCheck = await client.query<{ exists: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM balls
           WHERE match_id = $1 AND loop_count = $2 AND innings = $3 AND over_number = $4
         ) AS exists`,
        [params.matchId, Number(pred.loop_count), Number(pred.lock_innings), Number(pred.lock_over)],
      );
      if (ballCheck.rows[0]?.exists) {
        await client.query(
          `UPDATE dynamic_predictions SET status = 'locked', locks_at = COALESCE(locks_at, NOW()) WHERE id = $1`,
          [pred.id],
        );
        throw new PredictionError(409, `Over ${pred.lock_over} already started; prediction locked`);
      }
    }

    const optRes = await client.query<{ option_key: string }>(
      `SELECT option_key FROM prediction_options WHERE prediction_id = $1 AND option_key = $2`,
      [pred.id, params.optionKey],
    );
    if (optRes.rows.length === 0) {
      throw new PredictionError(400, "Invalid option selected for this prediction");
    }

    try {
      await client.query(
        `INSERT INTO user_predictions (user_id, prediction_id, match_id, loop_count, selected_option_key)
         VALUES ($1, $2, $3, $4, $5)`,
        [params.userId, pred.id, params.matchId, Number(pred.loop_count), params.optionKey],
      );
    } catch (err) {
      if (
        typeof err === "object" &&
        err !== null &&
        "code" in err &&
        (err as { code?: string }).code === "23505"
      ) {
        throw new PredictionError(409, "You already submitted a pick for this prediction");
      }
      throw err;
    }

    return pred.id;
  });

  // Hydrate AFTER commit so the newly inserted user_predictions row is immediately visible
  // and row locks are not held across extra pool queries.
  const [hydrated] = await hydratePredictions([predId], params.userId);
  return hydrated;
}

export type LeaderboardScope = "match" | "daily" | "weekly" | "monthly" | "global";

export async function getDynamicLeaderboards(params: {
  scope: LeaderboardScope;
  matchId?: string;
}): Promise<DynamicLeaderboardEntry[]> {
  if (params.scope === "global") {
    const res = await query<{
      user_id: string;
      name: string;
      total_points: number;
      correct_count: number;
      incorrect_count: number;
      current_streak: number;
    }>(
      `SELECT s.user_id, u.name, s.total_points, s.correct_count, s.incorrect_count, s.current_streak
       FROM user_prediction_stats s
       JOIN users u ON u.id = s.user_id
       ORDER BY s.total_points DESC, s.correct_count DESC, u.name ASC
       LIMIT 50`,
    );
    return res.rows.map((r, i) => {
      const decided = Number(r.correct_count) + Number(r.incorrect_count);
      return {
        rank: i + 1,
        userId: r.user_id,
        name: r.name,
        totalPoints: Number(r.total_points),
        correctCount: Number(r.correct_count),
        incorrectCount: Number(r.incorrect_count),
        accuracyPct: decided > 0 ? Math.round((Number(r.correct_count) / decided) * 1000) / 10 : 0,
        currentStreak: Number(r.current_streak),
      };
    });
  }

  let whereClause = "";
  const values: unknown[] = [];

  if (params.scope === "match" && params.matchId) {
    whereClause =
      "WHERE up.match_id = $1 AND up.loop_count = (SELECT loop_count FROM matches WHERE id = $1) AND up.status IN ('won', 'lost')";
    values.push(params.matchId);
  } else if (params.scope === "daily") {
    whereClause = "WHERE up.status IN ('won', 'lost') AND up.settled_at >= NOW() - INTERVAL '1 day'";
  } else if (params.scope === "weekly") {
    whereClause = "WHERE up.status IN ('won', 'lost') AND up.settled_at >= NOW() - INTERVAL '7 days'";
  } else if (params.scope === "monthly") {
    whereClause = "WHERE up.status IN ('won', 'lost') AND up.settled_at >= NOW() - INTERVAL '30 days'";
  } else {
    whereClause = "WHERE up.status IN ('won', 'lost')";
  }

  const res = await query<{
    user_id: string;
    name: string;
    total_points: string;
    correct_count: string;
    incorrect_count: string;
    current_streak: number;
  }>(
    `SELECT up.user_id,
            u.name,
            COALESCE(SUM(up.points_awarded), 0) AS total_points,
            COUNT(*) FILTER (WHERE up.status = 'won') AS correct_count,
            COUNT(*) FILTER (WHERE up.status = 'lost') AS incorrect_count,
            COALESCE(s.current_streak, 0) AS current_streak
     FROM user_predictions up
     JOIN users u ON u.id = up.user_id
     LEFT JOIN user_prediction_stats s ON s.user_id = up.user_id
     ${whereClause}
     GROUP BY up.user_id, u.name, s.current_streak
     ORDER BY total_points DESC, correct_count DESC, u.name ASC
     LIMIT 50`,
    values,
  );

  return res.rows.map((r, i) => {
    const correct = Number(r.correct_count);
    const incorrect = Number(r.incorrect_count);
    const decided = correct + incorrect;
    return {
      rank: i + 1,
      userId: r.user_id,
      name: r.name,
      totalPoints: Number(r.total_points),
      correctCount: correct,
      incorrectCount: incorrect,
      accuracyPct: decided > 0 ? Math.round((correct / decided) * 1000) / 10 : 0,
      currentStreak: Number(r.current_streak),
    };
  });
}
