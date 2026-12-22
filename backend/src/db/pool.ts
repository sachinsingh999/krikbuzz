import { Pool, type PoolClient, type QueryResultRow } from "pg";
import { env } from "../config/env";

function shouldUseSsl(url: string): boolean {
  if (env.databaseSsl === "true") return true;
  if (env.databaseSsl === "false") return false;
  return url.includes("sslmode=require") || url.includes("neon.tech");
}

function createPool(): Pool | null {
  if (!env.databaseUrl) {
    return null;
  }

  return new Pool({
    connectionString: env.databaseUrl,
    ssl: shouldUseSsl(env.databaseUrl) ? { rejectUnauthorized: false } : false,
    max: 10,
    idleTimeoutMillis: 30_000,
    // Allow generous headroom for Neon free-tier cold starts after auto-suspend.
    connectionTimeoutMillis: 30_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
  });
}

export const pool = createPool();

pool?.on("error", (err) => {
  console.error("[db] unexpected idle client error:", err.message);
});

export function assertPool(): Pool {
  if (!pool) {
    throw new Error(
      "DATABASE_URL is not configured. Add your Neon connection string to backend/.env",
    );
  }
  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = [],
) {
  return assertPool().query<T>(text, params);
}

export async function withTransaction<T>(
  fn: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await assertPool().connect();
  try {
    await client.query("BEGIN");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function checkDbHealth(): Promise<{
  connected: boolean;
  provider: "neon" | "postgres" | "unconfigured";
  error?: string;
}> {
  if (!pool) {
    return { connected: false, provider: "unconfigured" };
  }

  const provider = env.databaseUrl.includes("neon.tech") ? "neon" : "postgres";
  try {
    await pool.query("SELECT 1");
    return { connected: true, provider };
  } catch (err) {
    return {
      connected: false,
      provider,
      error: err instanceof Error ? err.message : "Database connection failed",
    };
  }
}
