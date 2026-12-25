import { query } from "../db/pool";

export interface RetentionReport {
  currentDemoLoop: number;
  unplayedPredictionsDeleted: number;
  staleAssignmentsDeleted: number;
  oldNewsDeleted: number;
  oldChatDeleted: number;
  oldBallsDeleted: number;
  ranAt: string;
}

const DEFAULT_RETAIN_BALL_LOOPS = Math.max(
  5,
  Number(process.env.DB_RETAIN_BALL_LOOPS ?? 10) || 10,
);
const DEFAULT_RETAIN_NEWS_ROWS = Math.max(
  100,
  Number(process.env.DB_RETAIN_NEWS_ROWS ?? 300) || 300,
);

let cleanupInFlight = false;

/**
 * Keeps Neon Postgres lean indefinitely without losing match results, awards,
 * standings, user accounts, played predictions, or point ledgers.
 */
export async function runDbRetentionCleanup(): Promise<RetentionReport | null> {
  if (cleanupInFlight) return null;
  cleanupInFlight = true;

  try {
    const matchRes = await query<{ loop_count: number }>(
      `SELECT loop_count FROM matches WHERE id = 'demo' LIMIT 1`,
    );
    const currentDemoLoop = Number(matchRes.rows[0]?.loop_count ?? 1);

    // 1. Prune unplayed dynamic predictions from past match cycles.
    //    Foreign keys CASCADE to prediction_options, prediction_results, and user_prediction_assignments.
    const predRes = await query(
      `DELETE FROM dynamic_predictions dp
       WHERE (
         (dp.match_id = 'demo' AND dp.loop_count < $1)
         OR (dp.match_id <> 'demo' AND dp.status IN ('settled', 'void', 'cancelled'))
       )
         AND NOT EXISTS (
           SELECT 1 FROM user_predictions up WHERE up.prediction_id = dp.id
         )`,
      [currentDemoLoop],
    );

    // 2. Remove stale unassigned lookup rows from older loops.
    const assignRes = await query(
      `DELETE FROM user_prediction_assignments a
       WHERE a.match_id = 'demo'
         AND a.loop_count < $1
         AND NOT EXISTS (
           SELECT 1 FROM user_predictions up
           WHERE up.user_id = a.user_id AND up.prediction_id = a.prediction_id
         )`,
      [Math.max(1, currentDemoLoop - 1)],
    );

    // 3. Cap milestone news blurbs (always keep match reports and simulation records).
    const newsRes = await query(
      `DELETE FROM news_articles
       WHERE category NOT IN ('report', 'record')
         AND id NOT IN (
           SELECT id FROM news_articles
           WHERE category NOT IN ('report', 'record')
           ORDER BY published_at DESC
           LIMIT $1
         )`,
      [DEFAULT_RETAIN_NEWS_ROWS],
    );

    // 4. Prune old non-reported fan chat from past match loops (14+ days old).
    const chatRes = await query(
      `DELETE FROM chat_messages
       WHERE match_id = 'demo'
         AND loop_count < $1
         AND COALESCE(is_reported, FALSE) = FALSE
         AND created_at < NOW() - INTERVAL '14 days'`,
      [Math.max(1, currentDemoLoop - 1)],
    );

    // 5. Keep full ball-by-ball rows for the most recent N match loops (plus active match).
    //    Older matches retain full summaries inside matches, match_reports, innings_summaries & standings_match_ledger.
    const minLoopToKeep = Math.max(1, currentDemoLoop - DEFAULT_RETAIN_BALL_LOOPS);
    const ballsRes = await query(
      `DELETE FROM balls
       WHERE match_id = 'demo'
         AND loop_count < $1`,
      [minLoopToKeep],
    );

    const report: RetentionReport = {
      currentDemoLoop,
      unplayedPredictionsDeleted: predRes.rowCount ?? 0,
      staleAssignmentsDeleted: assignRes.rowCount ?? 0,
      oldNewsDeleted: newsRes.rowCount ?? 0,
      oldChatDeleted: chatRes.rowCount ?? 0,
      oldBallsDeleted: ballsRes.rowCount ?? 0,
      ranAt: new Date().toISOString(),
    };

    const total =
      report.unplayedPredictionsDeleted +
      report.staleAssignmentsDeleted +
      report.oldNewsDeleted +
      report.oldChatDeleted +
      report.oldBallsDeleted;

    if (total > 0) {
      console.log("[db-retention] cleaned:", report);
    }
    return report;
  } catch (err) {
    console.warn("[db-retention] skipped:", err instanceof Error ? err.message : err);
    return null;
  } finally {
    cleanupInFlight = false;
  }
}
