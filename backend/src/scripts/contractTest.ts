import assert from "node:assert/strict";
import { WebSocket } from "ws";
import { pool, query } from "../db/pool";

const BASE_URL = (process.env.TEST_BASE_URL ?? "http://localhost:4000").replace(/\/+$/, "");
const WS_URL = BASE_URL.replace(/^http/, "ws");
const CLIENT_COUNT = Number(process.env.WS_CLIENT_COUNT ?? 50);

interface JsonRes {
  status: number;
  body: Record<string, unknown>;
}

async function req(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<JsonRes> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  return { status: res.status, body };
}

async function run(): Promise<void> {
  const tag = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;
  const email = `contract-${tag}@krikbuzz.test`;
  const password = "password123";
  let userId: string | null = null;
  let token = "";
  let passed = 0;

  const check = async (name: string, fn: () => Promise<void> | void) => {
    await fn();
    passed += 1;
    console.log(`  ✔ ${name}`);
  };

  console.log(`\nRunning Krikbuzz Live contract tests against ${BASE_URL}\n`);

  try {
    await check("GET /api/health returns exact { status: 'ok' }", async () => {
      const r = await req("/api/health");
      assert.equal(r.status, 200);
      assert.deepEqual(r.body, { status: "ok" });
    });

    await check("POST /api/auth/signup forces role='fan' & returns JWT", async () => {
      const r = await req("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          email,
          password,
          name: "Contract Tester",
          role: "admin", // Attempt privilege escalation
        }),
      });
      assert.equal(r.status, 201);
      assert.equal(typeof r.body.token, "string");
      const user = r.body.user as { id: string; role: string; email: string };
      assert.equal(user.role, "fan");
      assert.equal(user.email, email);
      token = String(r.body.token);
      userId = user.id;
    });

    await check("Duplicate signup returns 409", async () => {
      const r = await req("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({ email, password, name: "Dup" }),
      });
      assert.equal(r.status, 409);
    });

    await check("POST /api/auth/login validates credentials (200 / 401)", async () => {
      const bad = await req("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password: "wrong-password" }),
      });
      assert.equal(bad.status, 401);

      const good = await req("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      assert.equal(good.status, 200);
      assert.equal(typeof good.body.token, "string");
    });

    await check("POST /api/matches/demo/simulate enforces admin RBAC (401 / 403)", async () => {
      const unauth = await req("/api/matches/demo/simulate", { method: "POST" });
      assert.equal(unauth.status, 401);
      const fan = await req("/api/matches/demo/simulate", { method: "POST" }, token);
      assert.equal(fan.status, 403);
    });

    let lastSeq = 0;
    await check("GET /api/matches & /balls?since=<seq> return monotonic demo feed", async () => {
      const mRes = await req("/api/matches");
      assert.equal(mRes.status, 200);
      const matches = mRes.body.matches as Array<{ id: string; lastSeq: number }>;
      const demo = matches.find((m) => m.id === "demo");
      assert.ok(demo, "demo match must exist");
      lastSeq = Number(demo.lastSeq);
      assert.ok(lastSeq > 0, "demo match should have recorded balls");

      const since = Math.max(0, lastSeq - 3);
      const bRes = await req(`/api/matches/demo/balls?since=${since}`);
      assert.equal(bRes.status, 200);
      const balls = bRes.body.balls as Array<{ seq: number }>;
      assert.ok(balls.length >= 1, "expected balls after since");
      for (let i = 1; i < balls.length; i++) {
        assert.ok(balls[i].seq > balls[i - 1].seq, "balls must be strictly increasing");
      }
    });

    await check("GET /api/matches/demo/leaderboard returns array", async () => {
      const r = await req("/api/matches/demo/leaderboard");
      assert.equal(r.status, 200);
      assert.ok(Array.isArray(r.body.leaderboard));
    });

    await check("POST /api/matches/demo/ask grounds stats & refuses out-of-scope", async () => {
      const grounded = await req(
        "/api/matches/demo/ask",
        { method: "POST", body: JSON.stringify({ question: "Who is the top scorer?" }) },
        token,
      );
      assert.equal(grounded.status, 200);
      assert.equal(grounded.body.grounded, true);
      assert.equal(typeof grounded.body.answer, "string");

      const refused = await req(
        "/api/matches/demo/ask",
        { method: "POST", body: JSON.stringify({ question: "Who won the toss?" }) },
        token,
      );
      assert.equal(refused.status, 200);
      assert.equal(refused.body.refused, true);
    });

    await check("POST /api/matches/demo/chat blocks abuse (422) & rate limits (429)", async () => {
      const abuse = await req(
        "/api/matches/demo/chat",
        { method: "POST", body: JSON.stringify({ text: "you are a total idiot" }) },
        token,
      );
      assert.equal(abuse.status, 422);

      // 4 more valid messages (total 5 including the 422 attempt in window) -> 6th hits 429
      let saw429 = false;
      for (let i = 1; i <= 6; i++) {
        const res = await req(
          "/api/matches/demo/chat",
          { method: "POST", body: JSON.stringify({ text: `Great match! #${i}` }) },
          token,
        );
        if (res.status === 429) {
          saw429 = true;
          break;
        }
        assert.equal(res.status, 201);
      }
      assert.equal(saw429, true, "expected HTTP 429 after 5 msgs in 10s");
    });

    await check(
      `WebSocket fan-out & reconnect replay (${CLIENT_COUNT} concurrent clients)`,
      async () => {
        const mRes = await req("/api/matches");
        const demo = (mRes.body.matches as Array<{ id: string; lastSeq: number }>).find(
          (m) => m.id === "demo",
        )!;
        const replayFrom = Math.max(0, demo.lastSeq - 2);
        const expectedReplaySeqs: number[] = [];
        for (let s = replayFrom + 1; s <= demo.lastSeq; s++) {
          expectedReplaySeqs.push(s);
        }

        const sockets: WebSocket[] = [];
        const receivedByClient: number[][] = Array.from({ length: CLIENT_COUNT }, () => []);
        const liveArrivals: number[] = [];
        let firstLiveSeq: number | null = null;

        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => {
            reject(
              new Error(
                `Timed out waiting for live ball across ${CLIENT_COUNT} clients (live received: ${liveArrivals.length})`,
              ),
            );
          }, 12_000);

          let doneCount = 0;

          for (let i = 0; i < CLIENT_COUNT; i++) {
            const ws = new WebSocket(`${WS_URL}/ws?matchId=demo&since=${replayFrom}`);
            sockets.push(ws);

            ws.on("message", (raw) => {
              const msg = JSON.parse(String(raw)) as { type?: string; seq?: number };
              if (msg.type !== "ball" || typeof msg.seq !== "number") return;
              const arr = receivedByClient[i];
              arr.push(msg.seq);

              if (msg.seq > demo.lastSeq) {
                if (firstLiveSeq === null) firstLiveSeq = msg.seq;
                if (msg.seq === firstLiveSeq) {
                  liveArrivals.push(Date.now());
                  doneCount += 1;
                  if (doneCount === CLIENT_COUNT) {
                    clearTimeout(timeout);
                    resolve();
                  }
                }
              }
            });

            ws.on("error", (err) => {
              clearTimeout(timeout);
              reject(err);
            });
          }
        });

        for (const ws of sockets) ws.close();

        // Check zero gaps, zero dupes, strict ordering across all clients
        for (let i = 0; i < CLIENT_COUNT; i++) {
          const seqs = receivedByClient[i];
          for (const reqSeq of expectedReplaySeqs) {
            assert.ok(seqs.includes(reqSeq), `client ${i} missed replayed seq ${reqSeq}`);
          }
          for (let j = 1; j < seqs.length; j++) {
            assert.ok(
              seqs[j] > seqs[j - 1],
              `client ${i} saw out-of-order/dup seq: ${seqs[j - 1]} -> ${seqs[j]}`,
            );
          }
        }

        const spreadMs = Math.max(...liveArrivals) - Math.min(...liveArrivals);
        assert.ok(
          spreadMs < 1000,
          `WS fan-out spread exceeded 1000ms: ${spreadMs}ms`,
        );
        console.log(`    ↳ ${CLIENT_COUNT}-client live fan-out spread: ${spreadMs}ms`);
      },
    );

    console.log(`\nAll ${passed}/${passed} contract tests passed!\n`);
  } finally {
    if (userId && pool) {
      await query(`DELETE FROM users WHERE id = $1`, [userId]).catch(() => {});
      await pool.end().catch(() => {});
    }
  }
}

run().catch((err) => {
  console.error("\nContract test failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
