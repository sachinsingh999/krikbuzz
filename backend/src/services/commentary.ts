import { query } from "../db/pool";
import type { BallEvent } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";

export function buildFallbackCommentary(ball: BallEvent): string {
  if (ball.isWicket) {
    const how = ball.wicketType ?? "out";
    return `OUT! ${how}.`;
  }
  if (ball.extraType === "wide") {
    return `Wide, ${ball.totalRuns} extra${ball.totalRuns === 1 ? "" : "s"}.`;
  }
  if (ball.extraType === "noball") {
    return `No ball, ${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}.`;
  }
  if (ball.extraType === "bye" || ball.extraType === "legbye") {
    const label = ball.extraType === "legbye" ? "leg bye" : "bye";
    return `${ball.extras} ${label}${ball.extras === 1 ? "" : "s"}.`;
  }
  if (ball.runsOffBat === 6) {
    return `SIX! Launched over the ropes.`;
  }
  if (ball.runsOffBat === 4) {
    return `FOUR! Finds the boundary.`;
  }
  if (ball.runsOffBat === 0) {
    return `no run.`;
  }
  return `${ball.runsOffBat} run${ball.runsOffBat === 1 ? "" : "s"}.`;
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

/**
 * Generates grounded one-line commentary strictly from the ball payload.
 * Never blocks the live ball broadcast path.
 */
export async function generateAndBroadcastCommentary(ball: BallEvent): Promise<string> {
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

  let commentary: string | null = null;
  if (getActiveAiProvider()) {
    const raw = await generateAiText(
      `Ball facts JSON:\n${JSON.stringify(ballFacts)}\n\nWrite one vivid, natural live cricket commentary sentence (8–18 words) reacting to this exact delivery. Mention what happened clearly without repeating the score, over number, or "${ball.bowler} to ${ball.batter}" prefix. Vary your phrasing.`,
      {
        system:
          "You are an engaging live international cricket commentator (like Cricbuzz/ESPNcricinfo). Describe ONLY what is directly supported by the ball JSON. Do NOT invent specific fielders, ball speeds, stadium names, weather, injuries, career records, or previous deliveries. Output a single crisp plain-text line with no quotes, no score, and no over number.",
        temperature: 0.65,
        maxTokens: 90,
        timeoutMs: 2500,
      },
    );
    if (raw) {
      const cleaned = sanitizeOneLine(raw, ball);
      if (cleaned.length >= 8) {
        commentary = cleaned;
      }
    }
  }

  const finalLine = commentary ?? buildFallbackCommentary(ball);

  await query(
    `UPDATE balls
     SET commentary = $3
     WHERE match_id = $1 AND seq = $2`,
    [ball.matchId, ball.seq, finalLine],
  );

  broadcastToMatch(ball.matchId, {
    type: "commentary",
    matchId: ball.matchId,
    seq: ball.seq,
    commentary: finalLine,
  });

  return finalLine;
}
