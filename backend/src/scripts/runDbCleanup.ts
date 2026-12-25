import { pool, query } from "../db/pool";
import { runDbRetentionCleanup } from "../services/dbRetention";

async function main() {
  const before = await query<{ size: string }>(
    `SELECT pg_size_pretty(pg_database_size(current_database())) AS size`,
  );
  console.log("DB size before:", before.rows[0]?.size);

  const report = await runDbRetentionCleanup();
  console.log("Cleanup report:", report);

  const tables = await query<{ table_name: string; row_est: string; total_size: string }>(
    `SELECT relname AS table_name,
            n_live_tup::text AS row_est,
            pg_size_pretty(pg_total_relation_size(relid)) AS total_size
     FROM pg_stat_user_tables
     ORDER BY pg_total_relation_size(relid) DESC
     LIMIT 8`,
  );
  console.table(tables.rows);

  const after = await query<{ size: string }>(
    `SELECT pg_size_pretty(pg_database_size(current_database())) AS size`,
  );
  console.log("DB size after:", after.rows[0]?.size);
}

main()
  .catch((err) => {
    console.error("Cleanup failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool?.end();
  });
