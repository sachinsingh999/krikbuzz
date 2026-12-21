import { generateAiText, getActiveAiProvider } from "./ai";
import { buildMatchStats, type InningsStats, type MatchStatsSnapshot } from "./matchStats";

export interface AskMatchResult {
  answer: string;
  grounded: boolean;
  refused: boolean;
  source: "ai" | "deterministic" | "refusal";
}

const REFUSAL_MESSAGE =
  "I cannot answer that from the recorded match data — I only have live ball-by-ball statistics for this match.";

const OUT_OF_SCOPE_PATTERNS = [
  /\b(weather|rain|forecast|temperature|humidity|wind)\b/i,
  /\b(pitch\s+report|stadium|venue|ground\s+name|crowd|attendance|capacity)\b/i,
  /\b(who\s+won\s+the\s+toss|toss\s+result|elected\s+to\s+bat|chose\s+to\s+bowl)\b/i,
  /\b(career|lifetime|all[- ]time|test\s+runs|odi\s+runs|ipl|world\s+cup|ranking|net\s+worth|age|height|salary|wife|girlfriend|born)\b/i,
  /\b(umpire|referee|commentator|coach|captain\s+choice|injury|injured)\b/i,
  /\b(who\s+will\s+win|predict|prediction|next\s+over\s+runs|chance\s+to\s+win|betting|odds)\b/i,
  /\b(head\s+to\s+head|last\s+match|previous\s+series|history\s+between)\b/i,
];

export function isOutOfScopeQuestion(question: string): boolean {
  return OUT_OF_SCOPE_PATTERNS.some((p) => p.test(question));
}

function collectAllowedNumbers(obj: unknown, out = new Set<string>()): Set<string> {
  if (typeof obj === "number" && Number.isFinite(obj)) {
    out.add(String(obj));
    out.add(String(Math.round(obj)));
    out.add(obj.toFixed(1));
    out.add(obj.toFixed(2));
  } else if (typeof obj === "string") {
    const matches = obj.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) out.add(m);
    }
  } else if (Array.isArray(obj)) {
    for (const item of obj) collectAllowedNumbers(item, out);
  } else if (typeof obj === "object" && obj !== null) {
    for (const value of Object.values(obj)) collectAllowedNumbers(value, out);
  }
  return out;
}

/**
 * Verifies every numeric token emitted by the LLM actually exists in the grounded stats snapshot.
 * Prevents hallucinated stats or fabricated arithmetic.
 */
export function areNumbersGrounded(answer: string, snapshot: MatchStatsSnapshot): boolean {
  const allowed = collectAllowedNumbers(snapshot);
  // Allow trivial ordinals / single-item counts often used in prose (1st, 2nd, 3).
  for (const trivial of ["0", "1", "2", "3"]) allowed.add(trivial);

  const tokens = answer.match(/\d+(?:\.\d+)?/g) ?? [];
  for (const token of tokens) {
    if (allowed.has(token)) continue;
    // Allow trailing decimal trimming (e.g., "12.00" vs "12")
    const numeric = Number(token);
    if (Number.isFinite(numeric) && allowed.has(String(numeric))) continue;
    return false;
  }
  return true;
}

function getLatestInnings(snapshot: MatchStatsSnapshot): InningsStats | null {
  if (snapshot.innings.length === 0) return null;
  return snapshot.innings[snapshot.innings.length - 1];
}

function answerDeterministically(question: string, snapshot: MatchStatsSnapshot): AskMatchResult {
  const q = question.toLowerCase();
  const latest = getLatestInnings(snapshot);
  if (!latest) {
    return {
      answer: "No deliveries have been recorded for this match yet, so I cannot answer match stat questions.",
      grounded: true,
      refused: true,
      source: "refusal",
    };
  }

  // Specific player lookup (batter or bowler)
  for (const inn of snapshot.innings) {
    for (const b of inn.batters) {
      const firstName = b.name.toLowerCase().split(" ")[0];
      if (
        (q.includes(b.name.toLowerCase()) || (firstName.length >= 4 && q.includes(firstName))) &&
        /\b(run|score|ball|sr|strike|four|six|out|dismiss|bat|stat|how\s+many|doing)\b/.test(q)
      ) {
        const status = b.out ? `out (${b.dismissal})` : "not out";
        return {
          answer: `${b.name} has scored ${b.runs} run${b.runs === 1 ? "" : "s"} off ${b.ballsFaced} ball${b.ballsFaced === 1 ? "" : "s"} (${b.fours} fours, ${b.sixes} sixes, SR ${b.strikeRate}) — ${status} in innings ${inn.innings}.`,
          grounded: true,
          refused: false,
          source: "deterministic",
        };
      }
    }
    for (const bw of inn.bowlers) {
      const firstName = bw.name.toLowerCase().split(" ")[0];
      if (
        (q.includes(bw.name.toLowerCase()) || (firstName.length >= 4 && q.includes(firstName))) &&
        /\b(wicket|bowl|over|econ|conced|figure|wide|noball|stat)\b/.test(q)
      ) {
        return {
          answer: `${bw.name} has figures of ${bw.wickets}/${bw.runsConceded} in ${bw.overs} overs (economy ${bw.economy}) in innings ${inn.innings}.`,
          grounded: true,
          refused: false,
          source: "deterministic",
        };
      }
    }
  }

  if (/\b(top\s+scorer|highest\s+scorer|most\s+runs|leading\s+scorer|best\s+bat)\b/.test(q)) {
    const allBatters = snapshot.innings.flatMap((i) =>
      i.batters.map((b) => ({ ...b, innings: i.innings })),
    );
    allBatters.sort((a, b) => b.runs - a.runs || b.strikeRate - a.strikeRate);
    const top = allBatters[0];
    if (!top) {
      return { answer: REFUSAL_MESSAGE, grounded: true, refused: true, source: "refusal" };
    }
    return {
      answer: `The top scorer is ${top.name} with ${top.runs} runs off ${top.ballsFaced} balls (${top.fours} fours, ${top.sixes} sixes, SR ${top.strikeRate}) in innings ${top.innings}.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(most\s+wickets|top\s+bowler|best\s+bowler|leading\s+wicket|highest\s+wicket)\b/.test(q)) {
    const allBowlers = snapshot.innings.flatMap((i) =>
      i.bowlers.map((bw) => ({ ...bw, innings: i.innings })),
    );
    allBowlers.sort((a, b) => b.wickets - a.wickets || a.economy - b.economy);
    const top = allBowlers[0];
    if (!top) {
      return { answer: REFUSAL_MESSAGE, grounded: true, refused: true, source: "refusal" };
    }
    return {
      answer: `The leading wicket-taker is ${top.name} with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runsConceded} runs in ${top.overs} overs (economy ${top.economy}) in innings ${top.innings}.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(extras?|wides?|no[- ]?balls?|byes?|leg[- ]?byes?)\b/.test(q)) {
    const ex = latest.extras;
    return {
      answer: `In innings ${latest.innings} (${latest.battingTeam}), there are ${ex.total} extras: ${ex.wides} wides, ${ex.noballs} no-balls, ${ex.byes} byes, and ${ex.legbyes} leg-byes.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(six(?:es)?|fours?|boundar(?:y|ies)|dots?)\b/.test(q)) {
    return {
      answer: `In innings ${latest.innings} (${latest.battingTeam}), there have been ${latest.fours} fours, ${latest.sixes} sixes, and ${latest.dots} dot balls.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(fall\s+of\s+wicket|fow|who\s+got\s+out|wickets\s+fell|dismissal)\b/.test(q)) {
    if (latest.fallOfWickets.length === 0) {
      return {
        answer: `No wickets have fallen in innings ${latest.innings} (${latest.battingTeam}) yet.`,
        grounded: true,
        refused: false,
        source: "deterministic",
      };
    }
    const list = latest.fallOfWickets
      .map((w) => `${w.score} (${w.batter}, ${w.overs} ov, ${w.wicketType} b ${w.bowler})`)
      .join("; ");
    return {
      answer: `Fall of wickets in innings ${latest.innings}: ${list}.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(highest\s+over|best\s+over|biggest\s+over|most\s+expensive\s+over)\b/.test(q)) {
    if (!latest.highestOver) {
      return { answer: REFUSAL_MESSAGE, grounded: true, refused: true, source: "refusal" };
    }
    return {
      answer: `The highest-scoring over in innings ${latest.innings} is over ${latest.highestOver.over} with ${latest.highestOver.runs} runs (${latest.highestOver.wickets} wicket${latest.highestOver.wickets === 1 ? "" : "s"}).`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  if (/\b(score|scorecard|summary|how\s+many\s+runs|run\s+rate|over|status|who\s+is\s+batting)\b/.test(q)) {
    const parts = snapshot.innings.map(
      (i) =>
        `Innings ${i.innings} (${i.battingTeam}): ${i.runs}/${i.wickets} in ${i.overs} overs (RR ${i.runRate})`,
    );
    return {
      answer: `${parts.join(" | ")}.`,
      grounded: true,
      refused: false,
      source: "deterministic",
    };
  }

  return {
    answer: REFUSAL_MESSAGE,
    grounded: true,
    refused: true,
    source: "refusal",
  };
}

export async function askTheMatch(
  matchId: string,
  question: string,
): Promise<AskMatchResult | null> {
  const snapshot = await buildMatchStats(matchId);
  if (!snapshot) return null;

  if (snapshot.totalBallsRecorded === 0) {
    return {
      answer:
        "No balls have been recorded for this match yet, so I cannot answer that question from match data.",
      grounded: true,
      refused: true,
      source: "refusal",
    };
  }

  if (isOutOfScopeQuestion(question)) {
    return {
      answer: REFUSAL_MESSAGE,
      grounded: true,
      refused: true,
      source: "refusal",
    };
  }

  if (getActiveAiProvider()) {
    const aiAnswer = await generateAiText(
      `MATCH_STATS_JSON:\n${JSON.stringify(snapshot)}\n\nQUESTION: ${question}\n\nAnswer concisely using ONLY numbers and facts explicitly present in MATCH_STATS_JSON.`,
      {
        system:
          `You are Krikbuzz Live's strictly grounded match analyst. Answer ONLY from MATCH_STATS_JSON. Do NOT calculate new statistics not present in the JSON, do NOT invent or guess any number, and do NOT answer anything listed in unavailableData or outside the match. If the data cannot answer the question, respond with EXACTLY: "${REFUSAL_MESSAGE}"`,
        temperature: 0,
        maxTokens: 180,
        timeoutMs: 8000,
      },
    );

    if (aiAnswer) {
      const cleaned = aiAnswer.trim();
      const looksLikeRefusal =
        /cannot answer that from the recorded match data/i.test(cleaned);
      if (looksLikeRefusal) {
        return {
          answer: REFUSAL_MESSAGE,
          grounded: true,
          refused: true,
          source: "refusal",
        };
      }
      if (areNumbersGrounded(cleaned, snapshot)) {
        return {
          answer: cleaned,
          grounded: true,
          refused: false,
          source: "ai",
        };
      }
      console.warn("[ask] rejected ungrounded LLM answer containing invented numbers:", cleaned);
    }
  }

  return answerDeterministically(question, snapshot);
}
