import { query, withTransaction } from "../db/pool";
import type { LeaderboardEntry, PredictionBucket } from "../types";

const BUCKET_ORDER: readonly PredictionBucket[] = ["0-5", "6-10", "11+"];

export function bucketForRuns(runs: number): PredictionBucket {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

export function scorePrediction(predicted: PredictionBucket, actualRuns: number): number {
  const actualBucket = bucketForRuns(actualRuns);
  const diff = Math.abs(
    BUCKET_ORDER.indexOf(predicted) - BUCKET_ORDER.indexOf(actualBucket),
  );
  if (diff === 0) return 10;
  if (diff === 1) return 3;
  return 0;
}

export class PredictionError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
    this.name = "PredictionError";
  }
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  loopCount: number;
  innings: number;
  over: number;
  bucket: PredictionBucket;
  pointsAwarded: number | null;
  scoredAt: string | null;
  createdAt: string;
}

interface PredictionRow {
  id: string;
  match_id: string;
  loop_count: number;
  user_id: string;
  innings: number;
  over_number: number;
  bucket: PredictionBucket;
  points_awarded: number | null;
  scored_at: Date | null;
  created_at: Date;
}

function mapPredictionRow(row: PredictionRow): PredictionRecord {
  return {
    id: row.id,
    matchId: row.match_id,
    loopCount: Number(row.loop_count ?? 1),
    innings: Number(row.innings),
    over: Number(row.over_number),
    bucket: row.bucket,
    pointsAwarded: row.points_awarded === null ? null : Number(row.points_awarded),
    scoredAt: row.scored_at ? new Date(row.scored_at).toISOString() : null,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23505"
  );
}

export async function createPrediction(params: {
  matchId: string;
  userId: string;
  innings: number;
  over: number;
  bucket: PredictionBucket;
}): Promise<PredictionRecord> {
  const { matchId, userId, innings, over, bucket } = params;

  try {
    return await withTransaction(async (client) => {
      // Lock match row briefly so over-lock check and insert stay consistent with recordBall.
      const matchRes = await client.query<{
        id: string;
        status: "upcoming" | "live" | "completed";
        innings: number;
        legal_balls: number;
        overs_limit: number;
        loop_count: number;
      }>(
        `SELECT id, status, innings, legal_balls, overs_limit, loop_count
         FROM matches
         WHERE id = $1
         FOR SHARE`,
        [matchId],
      );

      const match = matchRes.rows[0];
      if (!match) {
        throw new PredictionError(404, "Match not found");
      }

      const oversLimit = Number(match.overs_limit);
      if (over < 1 || over > oversLimit) {
        throw new PredictionError(
          400,
          `Over must be between 1 and ${oversLimit}`,
        );
      }

      if (match.status === "completed") {
        throw new PredictionError(409, "Match is completed; predictions are locked");
      }

      const currentInnings = Number(match.innings);
      if (innings < currentInnings) {
        throw new PredictionError(
          409,
          `Innings ${innings} has already ended; predictions are locked`,
        );
      }

      if (innings === currentInnings) {
        const currentOverStarted = Math.floor(Number(match.legal_balls) / 6) + 1;
        if (over < currentOverStarted) {
          throw new PredictionError(
            409,
            `Over ${over} is already complete and predictions are locked`,
          );
        }

        // Even an illegal ball (wide/noball) locks the over the instant it is bowled.
        const ballCheck = await client.query<{ exists: boolean }>(
          `SELECT EXISTS (
             SELECT 1 FROM balls
             WHERE match_id = $1 AND loop_count = $2 AND innings = $3 AND over_number = $4
           ) AS exists`,
          [matchId, Number(match.loop_count), innings, over],
        );

        if (ballCheck.rows[0]?.exists) {
          throw new PredictionError(
            409,
            `Over ${over} has already started and predictions are locked`,
          );
        }
      }

      const inserted = await client.query<PredictionRow>(
        `INSERT INTO predictions (match_id, loop_count, user_id, innings, over_number, bucket)
         VALUES ($1, $2, $3, $4, $5, $6)
         RETURNING id, match_id, loop_count, user_id, innings, over_number, bucket, points_awarded, scored_at, created_at`,
        [matchId, Number(match.loop_count), userId, innings, over, bucket],
      );

      return mapPredictionRow(inserted.rows[0]);
    });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      throw new PredictionError(
        409,
        `You have already submitted a prediction for innings ${innings}, over ${over}`,
      );
    }
    throw err;
  }
}

export async function getUserPredictions(
  matchId: string,
  userId: string,
): Promise<PredictionRecord[]> {
  const res = await query<PredictionRow>(
    `SELECT id, match_id, loop_count, user_id, innings, over_number, bucket, points_awarded, scored_at, created_at
     FROM predictions
     WHERE match_id = $1 AND user_id = $2
     ORDER BY loop_count DESC, innings DESC, over_number DESC`,
    [matchId, userId],
  );
  return res.rows.map(mapPredictionRow);
}

export async function getLeaderboard(matchId: string): Promise<LeaderboardEntry[]> {
  const res = await query<{
    user_id: string;
    name: string;
    total_points: string;
    scored_count: string;
    exact_hits: string;
    adjacent_hits: string;
  }>(
    `SELECT p.user_id,
            u.name,
            COALESCE(SUM(p.points_awarded), 0) AS total_points,
            COUNT(p.points_awarded) AS scored_count,
            COUNT(*) FILTER (WHERE p.points_awarded = 10) AS exact_hits,
            COUNT(*) FILTER (WHERE p.points_awarded = 3) AS adjacent_hits
     FROM matches m
     JOIN predictions p
       ON p.match_id = COALESCE(m.source_match_id, m.id)
      AND p.loop_count = m.loop_count
     JOIN users u ON u.id = p.user_id
     WHERE m.id = $1
     GROUP BY p.user_id, u.name
     ORDER BY total_points DESC, exact_hits DESC, scored_count DESC, u.name ASC`,
    [matchId],
  );

  return res.rows.map((row, idx) => ({
    rank: idx + 1,
    userId: row.user_id,
    name: row.name,
    totalPoints: Number(row.total_points),
    scoredCount: Number(row.scored_count),
    exactHits: Number(row.exact_hits),
    adjacentHits: Number(row.adjacent_hits),
  }));
}

export interface ScoreOverResult {
  matchId: string;
  innings: number;
  over: number;
  actualRuns: number;
  actualBucket: PredictionBucket;
  scoredCount: number;
  leaderboard: LeaderboardEntry[];
}

/**
 * Idempotently scores all unscored predictions for a completed over.
 */
export async function scoreCompletedOver(params: {
  matchId: string;
  loopCount: number;
  innings: number;
  over: number;
}): Promise<ScoreOverResult> {
  const { matchId, loopCount, innings, over } = params;

  const outcome = await withTransaction(async (client) => {
    const runsRes = await client.query<{ total: string }>(
      `SELECT COALESCE(SUM(total_runs), 0) AS total
       FROM balls
       WHERE match_id = $1 AND loop_count = $2 AND innings = $3 AND over_number = $4`,
      [matchId, loopCount, innings, over],
    );
    const actualRuns = Number(runsRes.rows[0]?.total ?? 0);
    const actualBucket = bucketForRuns(actualRuns);
    const actualIndex = BUCKET_ORDER.indexOf(actualBucket);

    // Single set-based atomic update: idempotent (points_awarded IS NULL) and scoped by loop_count.
    const updated = await client.query(
      `UPDATE predictions
       SET points_awarded = CASE ABS(
             CASE bucket
               WHEN '0-5' THEN 0
               WHEN '6-10' THEN 1
               ELSE 2
             END - $5::int
           )
             WHEN 0 THEN 10
             WHEN 1 THEN 3
             ELSE 0
           END,
           scored_at = NOW()
       WHERE match_id = $1
         AND loop_count = $2
         AND innings = $3
         AND over_number = $4
         AND points_awarded IS NULL`,
      [matchId, loopCount, innings, over, actualIndex],
    );

    return {
      actualRuns,
      actualBucket,
      scoredCount: updated.rowCount ?? 0,
    };
  });

  const leaderboard = await getLeaderboard(matchId);

  return {
    matchId,
    innings,
    over,
    actualRuns: outcome.actualRuns,
    actualBucket: outcome.actualBucket,
    scoredCount: outcome.scoredCount,
    leaderboard,
  };
}
