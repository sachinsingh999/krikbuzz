import fs from "node:fs";
import path from "node:path";
import bcrypt from "bcryptjs";
import { env } from "../config/env";
import { assertPool, pool } from "./pool";

async function migrateAndSeed() {
  const db = assertPool();
  const schemaPath = path.join(__dirname, "schema.sql");
  const schemaSql = fs.readFileSync(schemaPath, "utf8");

  console.log("[db] applying schema...");
  await db.query(schemaSql);

  console.log("[db] seeding always-live demo match...");
  await db.query(
    `INSERT INTO matches (id, title, team_a, team_b, overs_limit, status)
     VALUES ($1, $2, $3, $4, $5, 'live')
     ON CONFLICT (id) DO NOTHING`,
    ["demo", "India vs Australia — Live Demo", "IND", "AUS", 20],
  );

  console.log("[db] seeding admin user...");
  const passwordHash = await bcrypt.hash(env.adminPassword, 10);
  await db.query(
    `INSERT INTO users (email, password_hash, name, role)
     VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO NOTHING`,
    [env.adminEmail.toLowerCase(), passwordHash, env.adminName],
  );

  console.log("[db] Neon Postgres setup complete.");
}

migrateAndSeed()
  .catch((err) => {
    console.error("[db] setup failed:", err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool?.end();
  });
