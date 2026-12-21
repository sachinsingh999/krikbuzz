import { query } from "../db/pool";
import type { BallEvent } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";

export function buildFallbackCommentary(ball: BallEvent): string {
  const score = `${ball.score.runs}/${ball.score.wickets} (${ball.score.overs})`;

  if (ball.isWicket) {
    const how = ball.wicketType ?? "out";
    return `WICKET! ${ball.bowler} gets ${ball.batter} (${how}) — ${score}.`;
  }
  if (ball.extraType === "wide") {
    return `Wide ball from ${ball.bowler}, ${ball.totalRuns} extra run(s) — ${score}.`;
  }
  if (ball.extraType === "noball") {
    return `No-ball by ${ball.bowler}! ${ball.totalRuns} run(s) added — ${score}.`;
  }
  if (ball.extraType === "bye" || ball.extraType === "legbye") {
    return `${ball.extras} ${ball.extraType}(s) taken off ${ball.bowler} — ${score}.`;
  }
  if (ball.runsOffBat === 6) {
    return `SIX! ${ball.batter} launches ${ball.bowler} over the ropes — ${score}.`;
  }
  if (ball.runsOffBat === 4) {
    return `FOUR! ${ball.batter} finds the boundary off ${ball.bowler} — ${score}.`;
  }
  if (ball.runsOffBat === 0) {
    return `Dot ball — ${ball.bowler} keeps ${ball.batter} quiet at ${score}.`;
  }
  return `${ball.runsOffBat} run${ball.runsOffBat === 1 ? "" : "s"} by ${ball.batter} off ${ball.bowler} — ${score}.`;
}

function sanitizeOneLine(text: string): string {
  const firstLine = text.split(/\r?\n/)[0] ?? "";
  return firstLine.replace(/^["'`]+|["'`]+$/g, "").replace(/\s+/g, " ").trim().slice(0, 180);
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
      `Ball facts JSON:\n${JSON.stringify(ballFacts)}\n\nWrite exactly one energetic cricket commentary line (max 18 words).`,
      {
        system:
          "You are a live cricket commentator. Use ONLY the facts in the provided ball JSON. Never invent player history, career stats, stadium details, shot locations not implied, weather, or earlier balls. Output a single plain-text line only.",
        temperature: 0.4,
        maxTokens: 60,
        timeoutMs: 6000,
      },
    );
    if (raw) {
      const cleaned = sanitizeOneLine(raw);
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
