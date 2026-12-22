import { query } from "../db/pool";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";
import { buildMatchStats, type InningsStats } from "./matchStats";

export interface InningsSummaryRecord {
  matchId: string;
  loopCount: number;
  innings: number;
  summary: string;
  highlights: string[];
  createdAt: string;
}

function buildFallbackSummary(inn: InningsStats): { summary: string; highlights: string[] } {
  const summary = `${inn.battingTeam} finished innings ${inn.innings} on ${inn.runs}/${inn.wickets} in ${inn.overs} overs (RR ${inn.runRate}).`;
  const highlights: string[] = [];

  if (inn.topScorer) {
    highlights.push(
      `Top scorer: ${inn.topScorer.name} made ${inn.topScorer.runs} off ${inn.topScorer.ballsFaced} balls (${inn.topScorer.fours} fours, ${inn.topScorer.sixes} sixes).`,
    );
  } else {
    highlights.push(`Total boundaries: ${inn.fours} fours and ${inn.sixes} sixes.`);
  }

  if (inn.topWicketTaker) {
    highlights.push(
      `Leading bowler: ${inn.topWicketTaker.name} took ${inn.topWicketTaker.wickets}/${inn.topWicketTaker.runsConceded} in ${inn.topWicketTaker.overs} overs (economy ${inn.topWicketTaker.economy}).`,
    );
  } else {
    highlights.push(`Extras conceded: ${inn.extras.total}.`);
  }

  if (inn.highestOver) {
    highlights.push(
      `Biggest over: over ${inn.highestOver.over} produced ${inn.highestOver.runs} runs (${inn.highestOver.wickets} wicket${inn.highestOver.wickets === 1 ? "" : "s"}).`,
    );
  } else {
    highlights.push(`Dot balls bowled: ${inn.dots}.`);
  }

  return { summary, highlights: highlights.slice(0, 3) };
}

export async function generateAndStoreInningsSummary(params: {
  matchId: string;
  loopCount: number;
  innings: number;
}): Promise<InningsSummaryRecord | null> {
  const snapshot = await buildMatchStats(params.matchId, {
    loopCount: params.loopCount,
    inningsOnly: params.innings,
  });
  const inn = snapshot?.innings[0];
  if (!inn) return null;

  let summary = "";
  let highlights: string[] = [];

  if (getActiveAiProvider()) {
    const raw = await generateAiText(
      `Innings stats JSON:\n${JSON.stringify(inn)}\n\nReturn ONLY JSON: {"summary": "1 concise sentence", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}`,
      {
        system:
          "You are a cricket match analyst. Summarize this completed innings with exactly 3 crisp highlights using ONLY the numbers present in the JSON. Never invent stats.",
        temperature: 0.2,
        maxTokens: 200,
        jsonMode: true,
        timeoutMs: 8000,
      },
    );

    if (raw) {
      try {
        const parsed = JSON.parse(raw) as { summary?: string; highlights?: unknown };
        if (
          typeof parsed.summary === "string" &&
          parsed.summary.trim().length > 0 &&
          Array.isArray(parsed.highlights) &&
          parsed.highlights.length === 3 &&
          parsed.highlights.every((h) => typeof h === "string" && h.trim().length > 0)
        ) {
          summary = parsed.summary.trim();
          highlights = (parsed.highlights as string[]).map((h) => h.trim());
        }
      } catch {
        // Fall through to deterministic summary
      }
    }
  }

  if (!summary || highlights.length !== 3) {
    const fallback = buildFallbackSummary(inn);
    summary = fallback.summary;
    highlights = fallback.highlights;
  }

  const inserted = await query<{
    match_id: string;
    loop_count: number;
    innings: number;
    summary: string;
    highlights: string[];
    created_at: Date;
  }>(
    `INSERT INTO innings_summaries (match_id, loop_count, innings, summary, highlights)
     VALUES ($1, $2, $3, $4, $5::jsonb)
     ON CONFLICT (match_id, loop_count, innings)
     DO UPDATE SET summary = innings_summaries.summary
     RETURNING match_id, loop_count, innings, summary, highlights, created_at`,
    [params.matchId, params.loopCount, params.innings, summary, JSON.stringify(highlights)],
  );

  const row = inserted.rows[0];
  const record: InningsSummaryRecord = {
    matchId: row.match_id,
    loopCount: Number(row.loop_count),
    innings: Number(row.innings),
    summary: row.summary,
    highlights: Array.isArray(row.highlights) ? row.highlights : highlights,
    createdAt: new Date(row.created_at).toISOString(),
  };

  broadcastToMatch(params.matchId, {
    type: "innings_summary",
    matchId: record.matchId,
    innings: record.innings,
    loopCount: record.loopCount,
    summary: record.summary,
    highlights: record.highlights,
  });

  return record;
}

export async function getInningsSummaries(matchId: string): Promise<InningsSummaryRecord[]> {
  const res = await query<{
    match_id: string;
    loop_count: number;
    innings: number;
    summary: string;
    highlights: string[];
    created_at: Date;
  }>(
    `SELECT s.match_id, s.loop_count, s.innings, s.summary, s.highlights, s.created_at
     FROM matches m
     JOIN innings_summaries s
       ON s.match_id = COALESCE(m.source_match_id, m.id)
      AND (m.source_match_id IS NULL OR s.loop_count = m.loop_count)
     WHERE m.id = $1
     ORDER BY s.loop_count DESC, s.innings DESC
     LIMIT 10`,
    [matchId],
  );

  return res.rows.map((row) => ({
    matchId: row.match_id,
    loopCount: Number(row.loop_count),
    innings: Number(row.innings),
    summary: row.summary,
    highlights: Array.isArray(row.highlights) ? row.highlights : [],
    createdAt: new Date(row.created_at).toISOString(),
  }));
}
