import { query } from "../db/pool";
import type { PostMatchReport } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";
import {
  buildDeterministicMatchSummary,
  computePostMatchReport,
  type HistoricalCompletedMatch,
  type ReportBallRow,
} from "./postMatchEngine";

interface MatchMetaRow {
  id: string;
  title: string;
  team_a: string;
  team_b: string;
  overs_limit: number;
  status: string;
  loop_count: number;
  source_match_id: string | null;
  completed_at: Date | null;
}

interface StoredReportRow {
  match_id: string;
  loop_count: number;
  archive_match_id: string | null;
  report: PostMatchReport;
  ai_summary: string | null;
  ai_highlights: string[];
  ai_source: "ai" | "deterministic";
}

function collectAllowedNumbers(value: unknown, out: Set<string>): void {
  if (typeof value === "number" && Number.isFinite(value)) {
    out.add(String(Math.round(value * 100) / 100));
    out.add(String(Math.round(value * 10) / 10));
    out.add(String(Math.floor(value)));
    out.add(String(Math.round(value)));
    out.add(value.toFixed(1));
    out.add(value.toFixed(2));
    return;
  }
  if (typeof value === "string") {
    const matches = value.match(/\d+(?:\.\d+)?/g);
    if (matches) {
      for (const m of matches) out.add(m);
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectAllowedNumbers(item, out);
    return;
  }
  if (value && typeof value === "object") {
    for (const v of Object.values(value)) collectAllowedNumbers(v, out);
  }
}

export function areReportNumbersGrounded(
  text: string,
  report: Omit<PostMatchReport, "summary">,
): boolean {
  const allowed = new Set<string>(["0", "1", "2", "3", "4", "6", "10", "20"]);
  collectAllowedNumbers(report, allowed);

  const tokens = text.match(/\d+(?:\.\d+)?/g) ?? [];
  for (const raw of tokens) {
    const num = Number(raw);
    if (
      allowed.has(raw) ||
      allowed.has(String(num)) ||
      allowed.has(num.toFixed(1)) ||
      allowed.has(num.toFixed(2))
    ) {
      continue;
    }
    return false;
  }
  return true;
}

async function fetchHistoricalMatches(
  excludeIds: string[],
): Promise<HistoricalCompletedMatch[]> {
  const res = await query<{
    id: string;
    team_a: string;
    team_b: string;
    inn1_runs: number;
    inn2_runs: number;
    inn2_wickets: number;
  }>(
    `SELECT id, team_a, team_b, inn1_runs, inn2_runs, inn2_wickets
     FROM matches
     WHERE status = 'completed'
       AND NOT (id = ANY($1::text[]))
       AND (inn1_runs > 0 OR inn2_runs > 0)
     ORDER BY completed_at DESC NULLS LAST`,
    [excludeIds],
  );

  return res.rows.map((r) => ({
    id: r.id,
    teamA: r.team_a,
    teamB: r.team_b,
    inn1Runs: Number(r.inn1_runs),
    inn2Runs: Number(r.inn2_runs),
    inn2Wickets: Number(r.inn2_wickets),
  }));
}

async function generateAiPostMatchSummary(
  report: Omit<PostMatchReport, "summary">,
): Promise<{ text: string; highlights: string[]; source: "ai" | "deterministic" }> {
  const fallback = buildDeterministicMatchSummary(report);
  if (!getActiveAiProvider()) return fallback;

  const compactContext = {
    result: report.result,
    playerOfTheMatch: report.playerOfTheMatch,
    awards: report.awards.map((a) => ({
      title: a.title,
      tied: a.tied,
      winners: a.winners.map((w) => `${w.name} (${w.team}): ${w.valueLabel} — ${w.detail}`),
    })),
    records: report.records,
    historicalRecords: report.historicalRecords,
  };

  const raw = await generateAiText(
    `Verified post-match statistics JSON:\n${JSON.stringify(compactContext)}\n\nReturn ONLY JSON: {"summary": "2-3 concise sentences explaining how the winning team won, key individual performances, and Player of the Match explanation", "highlights": ["highlight 1", "highlight 2", "highlight 3"]}`,
    {
      system:
        "You are a factual cricket journalist. Write a concise post-match report using ONLY the numbers, players, and events present in the JSON. Never invent stats, toss results, weather, or all-time records not in historicalRecords. Always explain the Player of the Match award.",
      temperature: 0.2,
      maxTokens: 320,
      jsonMode: true,
      timeoutMs: 8000,
    },
  );

  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as { summary?: unknown; highlights?: unknown };
    if (
      typeof parsed.summary === "string" &&
      parsed.summary.trim().length > 0 &&
      Array.isArray(parsed.highlights) &&
      parsed.highlights.length === 3 &&
      parsed.highlights.every((h) => typeof h === "string" && h.trim().length > 0)
    ) {
      const text = parsed.summary.trim();
      const highlights = (parsed.highlights as string[]).map((h) => h.trim());
      const combined = `${text} ${highlights.join(" ")}`;
      if (areReportNumbersGrounded(combined, report)) {
        return { text, highlights, source: "ai" };
      }
      console.warn("[postMatch] AI summary rejected by numeric grounding check; using fallback.");
    }
  } catch {
    // Invalid JSON — use deterministic fallback
  }
  return fallback;
}

function hydrateReport(row: StoredReportRow): PostMatchReport {
  return {
    ...row.report,
    archiveMatchId: row.archive_match_id ?? row.report.archiveMatchId,
    summary: {
      text: row.ai_summary ?? row.report.summary.text,
      highlights:
        Array.isArray(row.ai_highlights) && row.ai_highlights.length > 0
          ? row.ai_highlights
          : row.report.summary.highlights,
      source: row.ai_source ?? row.report.summary.source,
    },
  };
}

/**
 * Idempotently computes, persists, and optionally broadcasts the post-match report
 * for `(matchId, loopCount)`. Safe to call multiple times for the same match cycle.
 */
export async function generateAndStorePostMatchReport(params: {
  matchId: string;
  loopCount: number;
  archiveMatchId?: string | null;
  broadcast?: boolean;
  skipAi?: boolean;
}): Promise<PostMatchReport | null> {
  const { matchId, loopCount, archiveMatchId = null, broadcast = false, skipAi = false } = params;

  // Fast idempotency check
  const existing = await query<StoredReportRow>(
    `SELECT match_id, loop_count, archive_match_id, report, ai_summary, ai_highlights, ai_source
     FROM match_reports
     WHERE match_id = $1 AND loop_count = $2`,
    [matchId, loopCount],
  );
  if (existing.rows[0]) {
    if (archiveMatchId && !existing.rows[0].archive_match_id) {
      await query(
        `UPDATE match_reports SET archive_match_id = $3 WHERE match_id = $1 AND loop_count = $2`,
        [matchId, loopCount, archiveMatchId],
      );
      existing.rows[0].archive_match_id = archiveMatchId;
    }
    return hydrateReport(existing.rows[0]);
  }

  const metaRes = await query<MatchMetaRow>(
    `SELECT id, title, team_a, team_b, overs_limit, status, loop_count, source_match_id, completed_at
     FROM matches
     WHERE id = $1`,
    [archiveMatchId ?? matchId],
  );
  const meta = metaRes.rows[0];
  if (!meta) return null;

  const ballsMatchId = meta.source_match_id ?? matchId;
  const ballsRes = await query<ReportBallRow>(
    `SELECT seq, innings, over_number, ball_in_over, legal,
            runs_off_bat, extras, extra_type, total_runs,
            is_wicket, wicket_type, batter, bowler
     FROM balls
     WHERE match_id = $1 AND loop_count = $2
     ORDER BY seq ASC`,
    [ballsMatchId, loopCount],
  );
  if (ballsRes.rows.length === 0) return null;

  const excludeIds = [matchId, ballsMatchId];
  if (archiveMatchId) excludeIds.push(archiveMatchId);
  const historicalMatches = await fetchHistoricalMatches(excludeIds);

  const computed = computePostMatchReport({
    matchId: ballsMatchId,
    archiveMatchId: archiveMatchId ?? (meta.id !== ballsMatchId ? meta.id : null),
    loopCount,
    title: meta.title,
    teamA: meta.team_a,
    teamB: meta.team_b,
    oversLimit: Number(meta.overs_limit),
    completedAt: meta.completed_at
      ? new Date(meta.completed_at).toISOString()
      : new Date().toISOString(),
    balls: ballsRes.rows,
    historicalMatches,
  });

  const { summary: _defaultSummary, ...reportBase } = computed;
  const summary = skipAi
    ? buildDeterministicMatchSummary(reportBase)
    : await generateAiPostMatchSummary(reportBase);

  const finalReport: PostMatchReport = { ...reportBase, summary };

  const inserted = await query<StoredReportRow>(
    `INSERT INTO match_reports (
       match_id, loop_count, archive_match_id, report, ai_summary, ai_highlights, ai_source
     )
     VALUES ($1, $2, $3, $4::jsonb, $5, $6::jsonb, $7)
     ON CONFLICT (match_id, loop_count) DO NOTHING
     RETURNING match_id, loop_count, archive_match_id, report, ai_summary, ai_highlights, ai_source`,
    [
      ballsMatchId,
      loopCount,
      finalReport.archiveMatchId,
      JSON.stringify(finalReport),
      summary.text,
      JSON.stringify(summary.highlights),
      summary.source,
    ],
  );

  // If another concurrent call won the race, return the persisted row and skip duplicate broadcast.
  if (!inserted.rows[0]) {
    const reread = await query<StoredReportRow>(
      `SELECT match_id, loop_count, archive_match_id, report, ai_summary, ai_highlights, ai_source
       FROM match_reports
       WHERE match_id = $1 AND loop_count = $2`,
      [ballsMatchId, loopCount],
    );
    return reread.rows[0] ? hydrateReport(reread.rows[0]) : finalReport;
  }

  const hydrated = hydrateReport(inserted.rows[0]);

  if (broadcast) {
    broadcastToMatch(ballsMatchId, {
      type: "match_completed",
      matchId: ballsMatchId,
      archiveMatchId: hydrated.archiveMatchId,
      loopCount: hydrated.loopCount,
      result: hydrated.result.summary,
      playerOfTheMatch: hydrated.playerOfTheMatch
        ? {
            name: hydrated.playerOfTheMatch.name,
            team: hydrated.playerOfTheMatch.team,
            impactScore: hydrated.playerOfTheMatch.impactScore,
            reason: hydrated.playerOfTheMatch.reason,
          }
        : null,
      report: hydrated,
      timestamp: new Date().toISOString(),
    });
  }

  return hydrated;
}

/**
 * Retrieves the persisted report for either an archived match ID (e.g. `demo-match-013`)
 * or a live match ID (returns null if the current loop hasn't completed yet).
 * Lazily computes and persists deterministic reports for pre-existing completed archive rows.
 */
export async function getOrBuildPostMatchReport(
  matchId: string,
): Promise<{ exists: boolean; report: PostMatchReport | null; status?: string }> {
  const metaRes = await query<MatchMetaRow>(
    `SELECT id, title, team_a, team_b, overs_limit, status, loop_count, source_match_id, completed_at
     FROM matches
     WHERE id = $1`,
    [matchId],
  );
  const meta = metaRes.rows[0];
  if (!meta) return { exists: false, report: null };

  const sourceMatchId = meta.source_match_id ?? meta.id;
  const loopCount = Number(meta.loop_count);

  const stored = await query<StoredReportRow>(
    `SELECT match_id, loop_count, archive_match_id, report, ai_summary, ai_highlights, ai_source
     FROM match_reports
     WHERE match_id = $1 AND loop_count = $2`,
    [sourceMatchId, loopCount],
  );
  if (stored.rows[0]) {
    return { exists: true, report: hydrateReport(stored.rows[0]), status: meta.status };
  }

  if (meta.status !== "completed") {
    return { exists: true, report: null, status: meta.status };
  }

  // Legacy completed archive row without a persisted report yet -> build & persist now.
  const report = await generateAndStorePostMatchReport({
    matchId: sourceMatchId,
    loopCount,
    archiveMatchId: meta.source_match_id ? meta.id : null,
    broadcast: false,
    skipAi: true,
  });
  return { exists: true, report, status: meta.status };
}
