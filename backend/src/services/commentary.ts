import { query } from "../db/pool";
import type { BallEvent } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";

function pickVariant(lines: readonly string[], seed: number): string {
  return lines[Math.abs(seed) % lines.length];
}

export function buildFallbackCommentary(ball: BallEvent): string {
  const s = ball.seq;
  if (ball.isWicket) {
    const how = (ball.wicketType ?? "out").toLowerCase();
    if (how.includes("bowled")) {
      return pickVariant(
        [
          "OUT! Clean bowled — straight through the gate!",
          "OUT! Timber! Crashes straight into the stumps.",
          "OUT! Shatters the woodwork, big breakthrough!",
        ],
        s,
      );
    }
    if (how.includes("lbw")) {
      return pickVariant(
        [
          "OUT! Trapped right in front — finger goes up for LBW!",
          "OUT! Struck dead in line, umpire raises the finger!",
          "OUT! Big shout and given — LBW!",
        ],
        s,
      );
    }
    if (how.includes("caught")) {
      return pickVariant(
        [
          "OUT! Caught! Finds the fielder cleanly.",
          "OUT! In the air and safely taken!",
          "OUT! Edges it and a sharp catch ends the knock!",
        ],
        s,
      );
    }
    if (how.includes("stumped")) {
      return pickVariant(
        [
          "OUT! Stumped! Lightning-quick glovework behind the stumps.",
          "OUT! Drawn out of the crease and whipped off in a flash!",
        ],
        s,
      );
    }
    if (how.includes("run out")) {
      return pickVariant(
        [
          "OUT! Run out! Caught well short of the crease.",
          "OUT! Direct mix-up and that costs a wicket!",
        ],
        s,
      );
    }
    return `OUT! ${ball.wicketType ?? "out"}.`;
  }

  if (ball.extraType === "wide") {
    return pickVariant(
      [
        `Wide, sprayed off line — ${ball.totalRuns} extra${ball.totalRuns === 1 ? "" : "s"}.`,
        `Wide signalled, bowler misses the mark (${ball.totalRuns} extra${ball.totalRuns === 1 ? "" : "s"}).`,
        `Too far off line, wide called — ${ball.totalRuns} extra${ball.totalRuns === 1 ? "" : "s"}.`,
      ],
      s,
    );
  }
  if (ball.extraType === "noball") {
    return pickVariant(
      [
        `No ball! Free hit coming up (${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}).`,
        `Overstepped! No ball called, ${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"} added.`,
      ],
      s,
    );
  }
  if (ball.extraType === "bye" || ball.extraType === "legbye") {
    const label = ball.extraType === "legbye" ? "leg bye" : "bye";
    return pickVariant(
      [
        `Sneaks through for ${ball.extras} ${label}${ball.extras === 1 ? "" : "s"}.`,
        `${ball.extras} ${label}${ball.extras === 1 ? "" : "s"} taken as the ball runs away.`,
      ],
      s,
    );
  }
  if (ball.runsOffBat === 6) {
    return pickVariant(
      [
        "SIX! Launches it effortlessly over the ropes!",
        "SIX! Crushed out of the middle, sails all the way!",
        "SIX! Massive strike — clears the boundary with ease!",
        "SIX! Picked up cleanly and deposited into the stands!",
      ],
      s,
    );
  }
  if (ball.runsOffBat === 4) {
    return pickVariant(
      [
        "FOUR! Races away to the boundary in no time.",
        "FOUR! Pierces the gap crisply for a boundary!",
        "FOUR! Pure timing — dispatched to the fence!",
        "FOUR! Punched firmly away for four runs!",
      ],
      s,
    );
  }
  if (ball.runsOffBat === 3) {
    return pickVariant(
      [
        "3 runs, great placement and hustled back well.",
        "3 runs! Found the space and ran hard between the wickets.",
      ],
      s,
    );
  }
  if (ball.runsOffBat === 2) {
    return pickVariant(
      [
        "2 runs, tucked neatly into space with quick running.",
        "2 runs, placed firmly and they easily come back for the second.",
        "2 runs, worked away cleanly for a brace.",
      ],
      s,
    );
  }
  if (ball.runsOffBat === 1) {
    return pickVariant(
      [
        "1 run, worked calmly into space to rotate strike.",
        "1 run, nudged softly for an easy single.",
        "1 run, pushed quietly to keep the scoreboard ticking.",
        "1 run, tapped into the gap for a quick single.",
        "1 run, guided safely to turn the strike over.",
      ],
      s,
    );
  }
  return pickVariant(
    [
      "No run, tight line and neatly defended.",
      "No run, kept honest with a disciplined dot ball.",
      "No run, solid block right behind the line.",
      "No run, well-directed delivery finds no way through.",
      "No run, quietly left alone as pressure builds.",
    ],
    s,
  );
}

function sanitizeOneLine(text: string, ball: BallEvent): string {
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  let cleaned = firstLine
    .replace(/^["'`]+|["'`]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  // Strip accidental "Bowler to Batter," prefix if the model still includes it
  const prefixRe = new RegExp(
    `^${escapeRegex(ball.bowler)}\\s+to\\s+${escapeRegex(ball.batter)}[,:\\-\\s]+`,
    "i",
  );
  cleaned = cleaned.replace(prefixRe, "").trim();

  return cleaned.slice(0, 200);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const INSTANT_FALLBACK_AFTER_MS = 900;

async function persistAndBroadcastCommentary(ball: BallEvent, line: string): Promise<void> {
  await query(
    `UPDATE balls
     SET commentary = $3
     WHERE match_id = $1 AND seq = $2`,
    [ball.matchId, ball.seq, line],
  );

  broadcastToMatch(ball.matchId, {
    type: "commentary",
    matchId: ball.matchId,
    seq: ball.seq,
    commentary: line,
  });
}

/**
 * Generates grounded one-line commentary strictly from the ball payload.
 * Never blocks the live ball broadcast path:
 * - If AI replies within 900ms, broadcasts AI commentary directly.
 * - If AI is late, immediately broadcasts built-in commentary, then seamlessly
 *   upgrades Postgres & connected clients as soon as the AI line arrives.
 */
export async function generateAndBroadcastCommentary(ball: BallEvent): Promise<string> {
  const fallbackLine = buildFallbackCommentary(ball);

  if (!getActiveAiProvider()) {
    await persistAndBroadcastCommentary(ball, fallbackLine);
    return fallbackLine;
  }

  const ballFacts = {
    innings: ball.innings,
    over: ball.over,
    ballInOver: ball.ballInOver,
    legal: ball.legal,
    batter: ball.batter,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    extraType: ball.extraType,
    extras: ball.extras,
    totalRuns: ball.totalRuns,
    isWicket: ball.isWicket,
    ...(ball.wicketType ? { wicketType: ball.wicketType } : {}),
    score: ball.score,
  };

  let fallbackSent = false;
  let aiDone = false;

  const fallbackTimer = setTimeout(() => {
    if (aiDone) return;
    fallbackSent = true;
    void persistAndBroadcastCommentary(ball, fallbackLine).catch((err) => {
      console.error("[commentary] fallback error:", err instanceof Error ? err.message : err);
    });
  }, INSTANT_FALLBACK_AFTER_MS);

  let aiLine: string | null = null;
  try {
    const raw = await generateAiText(
      `Ball facts JSON:\n${JSON.stringify(ballFacts)}\n\nWrite one vivid, natural live cricket commentary sentence (8–18 words) reacting to this exact delivery. Mention what happened clearly without repeating the score, over number, or "${ball.bowler} to ${ball.batter}" prefix. Vary your phrasing.`,
      {
        system:
          "You are an engaging live international cricket commentator (like Cricbuzz/ESPNcricinfo). Describe ONLY what is directly supported by the ball JSON. Do NOT invent specific fielders, ball speeds, stadium names, weather, injuries, career records, or previous deliveries. Output a single crisp plain-text line with no quotes, no score, and no over number.",
        temperature: 0.65,
        maxTokens: 90,
        timeoutMs: 6000,
      },
    );
    if (raw) {
      const cleaned = sanitizeOneLine(raw, ball);
      if (cleaned.length >= 8) {
        aiLine = cleaned;
      }
    }
  } finally {
    aiDone = true;
    clearTimeout(fallbackTimer);
  }

  if (aiLine) {
    await persistAndBroadcastCommentary(ball, aiLine);
    return aiLine;
  }

  if (!fallbackSent) {
    await persistAndBroadcastCommentary(ball, fallbackLine);
  }
  return fallbackLine;
}
