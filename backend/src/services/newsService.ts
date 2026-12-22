import { query } from "../db/pool";
import type { BallEvent, ExtraType, NewsArticle, NewsCategory, PostMatchReport } from "../types";
import { broadcastToMatch } from "../ws/hub";
import { generateAiText, getActiveAiProvider } from "./ai";
import {
  buildMatchCompletedNewsDrafts,
  createEmptyHistoricalSnapshot,
  detectBallMilestones,
  type HistoricalRecordsSnapshot,
  type NewsBallInput,
  type NewsDraft,
} from "./newsEngine";

interface NewsRow {
  id: string;
  event_key: string;
  headline: string;
  summary: string;
  body: string;
  category: NewsCategory;
  milestone_type: string;
  priority: number;
  match_id: string;
  archive_match_id: string | null;
  match_cycle_id: string | null;
  loop_count: number;
  trigger_seq: number | null;
  player_name: string | null;
  team_code: string | null;
  opponent_code: string | null;
  stats: Record<string, string | number | boolean | null>;
  source: "ai" | "template";
  published_at: Date;
}

function mapRow(r: NewsRow): NewsArticle {
  return {
    id: r.id,
    eventKey: r.event_key,
    headline: r.headline,
    summary: r.summary,
    body: r.body,
    category: r.category,
    milestoneType: r.milestone_type,
    priority: Number(r.priority),
    matchId: r.match_id,
    archiveMatchId: r.archive_match_id,
    matchCycleId: r.match_cycle_id,
    loopCount: Number(r.loop_count),
    triggerSeq: r.trigger_seq === null ? null : Number(r.trigger_seq),
    playerName: r.player_name,
    teamCode: r.team_code,
    opponentCode: r.opponent_code,
    stats: r.stats ?? {},
    source: r.source,
    publishedAt: new Date(r.published_at).toISOString(),
  };
}

function collectNumbers(val: unknown, out: Set<string>): void {
  if (typeof val === "number" && Number.isFinite(val)) {
    out.add(String(val));
    out.add(String(Math.floor(val)));
    out.add(val.toFixed(1));
    out.add(val.toFixed(2));
    return;
  }
  if (typeof val === "string") {
    for (const m of val.match(/\d+(?:\.\d+)?/g) ?? []) out.add(m);
    return;
  }
  if (Array.isArray(val)) {
    for (const item of val) collectNumbers(item, out);
    return;
  }
  if (val && typeof val === "object") {
    for (const v of Object.values(val)) collectNumbers(v, out);
  }
}

export function areNewsNumbersGrounded(text: string, source: unknown): boolean {
  const allowed = new Set(["0", "1", "2", "3", "4", "6", "10", "20", "50", "100", "150", "200", "250"]);
  collectNumbers(source, allowed);
  for (const tok of text.match(/\d+(?:\.\d+)?/g) ?? []) {
    const num = Number(tok);
    if (!allowed.has(tok) && !allowed.has(String(num)) && !allowed.has(num.toFixed(1)) && !allowed.has(num.toFixed(2))) {
      return false;
    }
  }
  return true;
}

let cachedHistorical: HistoricalRecordsSnapshot | null = null;
let cacheTimestamp = 0;
const CACHE_TTL_MS = 60_000;

export async function refreshHistoricalRecords(): Promise<HistoricalRecordsSnapshot> {
  const snap = createEmptyHistoricalSnapshot();

  try {
    const matchesRes = await query<{
      id: string;
      team_a: string;
      team_b: string;
      inn1_runs: number;
      inn1_wickets: number;
      inn2_runs: number;
      inn2_wickets: number;
      result: string | null;
      completed_at: Date | null;
    }>(
      `SELECT id, team_a, team_b, inn1_runs, inn1_wickets, inn2_runs, inn2_wickets, result, completed_at
       FROM matches
       WHERE status = 'completed'
         AND (inn1_runs > 0 OR inn2_runs > 0)
       ORDER BY completed_at ASC NULLS LAST`,
    );

    snap.completedMatchesCount = matchesRes.rows.length;

    let currentStreakTeam = "";
    let currentStreakLen = 0;

    for (const m of matchesRes.rows) {
      const i1 = Number(m.inn1_runs);
      const i1w = Number(m.inn1_wickets);
      const i2 = Number(m.inn2_runs);

      if (!snap.highestTeamTotal || i1 > snap.highestTeamTotal.runs) {
        snap.highestTeamTotal = { team: m.team_a, runs: i1, wickets: i1w, matchId: m.id };
      }
      if (!snap.highestTeamTotal || i2 > snap.highestTeamTotal.runs) {
        snap.highestTeamTotal = { team: m.team_b, runs: i2, wickets: Number(m.inn2_wickets), matchId: m.id };
      }
      if (i2 > i1) {
        const target = i1 + 1;
        if (!snap.highestSuccessfulChase || target > snap.highestSuccessfulChase.target) {
          snap.highestSuccessfulChase = { team: m.team_b, target, runs: i2, matchId: m.id };
        }
      }

      const winner = i1 > i2 ? m.team_a : i2 > i1 ? m.team_b : null;
      if (winner) {
        if (winner === currentStreakTeam) {
          currentStreakLen += 1;
        } else {
          currentStreakTeam = winner;
          currentStreakLen = 1;
        }
        if (!snap.longestWinningStreak || currentStreakLen > snap.longestWinningStreak.streak) {
          snap.longestWinningStreak = { team: winner, streak: currentStreakLen };
        }
      } else {
        currentStreakTeam = "";
        currentStreakLen = 0;
      }
    }

    // Aggregate career stats from stored completed-match balls (single fast query)
    const careerBatRes = await query<{
      batter: string;
      team: string;
      total_runs: string;
      total_sixes: string;
      high_score: string;
    }>(
      `SELECT b.batter,
              MAX(CASE WHEN b.innings = 1 THEN m.team_a ELSE m.team_b END) AS team,
              SUM(b.runs_off_bat)::text AS total_runs,
              COUNT(*) FILTER (WHERE b.runs_off_bat = 6)::text AS total_sixes,
              MAX(inn.runs)::text AS high_score
       FROM balls b
       JOIN matches m ON m.source_match_id = b.match_id AND m.loop_count = b.loop_count AND m.status = 'completed'
       JOIN (
         SELECT match_id, loop_count, innings, batter, SUM(runs_off_bat) AS runs
         FROM balls
         GROUP BY match_id, loop_count, innings, batter
       ) inn ON inn.match_id = b.match_id AND inn.loop_count = b.loop_count AND inn.innings = b.innings AND inn.batter = b.batter
       GROUP BY b.batter`,
    );

    for (const r of careerBatRes.rows) {
      const runs = Number(r.total_runs);
      const sixes = Number(r.total_sixes);
      const bestRuns = Number(r.high_score);
      if (!snap.topRunScorer || runs > snap.topRunScorer.runs) {
        snap.topRunScorer = { name: r.batter, team: r.team, runs };
      }
      if (!snap.mostSixes || sixes > snap.mostSixes.count) {
        snap.mostSixes = { name: r.batter, team: r.team, count: sixes };
      }
      const existing = snap.playerPersonalBests.get(r.batter) ?? {
        bestRuns: 0,
        bestBowlWkts: 0,
        bestBowlRuns: 999,
      };
      existing.bestRuns = Math.max(existing.bestRuns, bestRuns);
      snap.playerPersonalBests.set(r.batter, existing);
    }

    // Centuries & fifties counts per batter
    const milestoneCountRes = await query<{
      batter: string;
      team: string;
      centuries: string;
      fifties: string;
    }>(
      `SELECT batter,
              MAX(team) AS team,
              COUNT(*) FILTER (WHERE runs >= 100)::text AS centuries,
              COUNT(*) FILTER (WHERE runs >= 50 AND runs < 100)::text AS fifties
       FROM (
         SELECT b.batter,
                CASE WHEN b.innings = 1 THEN m.team_a ELSE m.team_b END AS team,
                b.loop_count,
                b.innings,
                SUM(b.runs_off_bat) AS runs
         FROM balls b
         JOIN matches m ON m.source_match_id = b.match_id AND m.loop_count = b.loop_count AND m.status = 'completed'
         GROUP BY b.batter, m.team_a, m.team_b, b.loop_count, b.innings
       ) per_inn
       GROUP BY batter`,
    );
    for (const r of milestoneCountRes.rows) {
      const c = Number(r.centuries);
      const f = Number(r.fifties);
      if (c > 0 && (!snap.mostCenturies || c > snap.mostCenturies.count)) {
        snap.mostCenturies = { name: r.batter, team: r.team, count: c };
      }
      if (f > 0 && (!snap.mostFifties || f > snap.mostFifties.count)) {
        snap.mostFifties = { name: r.batter, team: r.team, count: f };
      }
    }

    // Career wickets & best bowling figures (credited dismissals only!)
    const careerBowlRes = await query<{
      bowler: string;
      team: string;
      total_wkts: string;
      best_wkts: string;
      best_runs: string;
    }>(
      `SELECT bowler,
              MAX(team) AS team,
              SUM(wkts)::text AS total_wkts,
              (ARRAY_AGG(wkts ORDER BY wkts DESC, runs_conceded ASC))[1]::text AS best_wkts,
              (ARRAY_AGG(runs_conceded ORDER BY wkts DESC, runs_conceded ASC))[1]::text AS best_runs
       FROM (
         SELECT b.bowler,
                CASE WHEN b.innings = 1 THEN m.team_b ELSE m.team_a END AS team,
                b.loop_count,
                b.innings,
                COUNT(*) FILTER (WHERE b.is_wicket AND COALESCE(b.wicket_type, '') IN ('bowled','caught','lbw','stumped','hit wicket')) AS wkts,
                SUM(CASE WHEN b.extra_type IN ('bye','legbye') THEN 0 ELSE b.total_runs END) AS runs_conceded
         FROM balls b
         JOIN matches m ON m.source_match_id = b.match_id AND m.loop_count = b.loop_count AND m.status = 'completed'
         GROUP BY b.bowler, m.team_a, m.team_b, b.loop_count, b.innings
       ) per_inn
       GROUP BY bowler`,
    );
    for (const r of careerBowlRes.rows) {
      const totalWkts = Number(r.total_wkts);
      const bw = Number(r.best_wkts);
      const br = Number(r.best_runs);
      if (totalWkts > 0 && (!snap.topWicketTaker || totalWkts > snap.topWicketTaker.wickets)) {
        snap.topWicketTaker = { name: r.bowler, team: r.team, wickets: totalWkts };
      }
      if (
        bw > 0 &&
        (!snap.bestBowlingFigures ||
          bw > snap.bestBowlingFigures.wickets ||
          (bw === snap.bestBowlingFigures.wickets && br < snap.bestBowlingFigures.runs))
      ) {
        snap.bestBowlingFigures = { name: r.bowler, team: r.team, wickets: bw, runs: br };
      }
      const existing = snap.playerPersonalBests.get(r.bowler) ?? {
        bestRuns: 0,
        bestBowlWkts: 0,
        bestBowlRuns: 999,
      };
      if (bw > existing.bestBowlWkts || (bw === existing.bestBowlWkts && br < existing.bestBowlRuns)) {
        existing.bestBowlWkts = bw;
        existing.bestBowlRuns = br;
      }
      snap.playerPersonalBests.set(r.bowler, existing);
    }

    // Most POTM awards from match_reports
    const potmRes = await query<{ name: string; team: string; cnt: string }>(
      `SELECT report->'playerOfTheMatch'->>'name' AS name,
              report->'playerOfTheMatch'->>'team' AS team,
              COUNT(*)::text AS cnt
       FROM match_reports
       WHERE report->'playerOfTheMatch'->>'name' IS NOT NULL
       GROUP BY 1, 2
       ORDER BY COUNT(*) DESC
       LIMIT 1`,
    );
    if (potmRes.rows[0]) {
      snap.mostPotm = {
        name: potmRes.rows[0].name,
        team: potmRes.rows[0].team,
        count: Number(potmRes.rows[0].cnt),
      };
    }
  } catch (err) {
    console.error("[news] historical records refresh failed:", err instanceof Error ? err.message : err);
  }

  cachedHistorical = snap;
  cacheTimestamp = Date.now();
  return snap;
}

export async function getHistoricalRecordsSnapshot(): Promise<HistoricalRecordsSnapshot> {
  if (cachedHistorical && Date.now() - cacheTimestamp < CACHE_TTL_MS) {
    return cachedHistorical;
  }
  return refreshHistoricalRecords();
}

async function enrichMajorNewsBatchWithAi(articles: NewsArticle[]): Promise<void> {
  const major = articles.filter((a) => a.priority >= 3);
  if (major.length === 0 || !getActiveAiProvider()) return;

  const payload = major.map((a) => ({
    id: a.id,
    headline: a.headline,
    milestoneType: a.milestoneType,
    player: a.playerName,
    team: a.teamCode,
    opponent: a.opponentCode,
    stats: a.stats,
    draftBody: a.body,
  }));

  const raw = await generateAiText(
    `Verified milestone articles JSON:\n${JSON.stringify(payload)}\n\nReturn ONLY JSON: {"articles": [{"id": "...", "headline": "crisp headline", "body": "2-3 factual sentences using ONLY numbers in stats/draftBody"}]}`,
    {
      system:
        "You are a factual cricket news writer for Krikbuzz Live. Never invent statistics, quotes, venues, weather, or real-world records. Label simulation records as Krikbuzz Live simulation records.",
      temperature: 0.25,
      maxTokens: 450,
      jsonMode: true,
      timeoutMs: 8000,
    },
  );

  if (!raw) return;

  try {
    const parsed = JSON.parse(raw) as {
      articles?: Array<{ id?: string; headline?: string; body?: string }>;
    };
    for (const item of parsed.articles ?? []) {
      const target = major.find((a) => a.id === item.id);
      if (!target || typeof item.body !== "string" || typeof item.headline !== "string") continue;
      const cleanHeadline = item.headline.trim().slice(0, 180);
      const cleanBody = item.body.trim().slice(0, 1200);
      if (cleanHeadline.length < 10 || cleanBody.length < 25) continue;
      if (!areNewsNumbersGrounded(`${cleanHeadline} ${cleanBody}`, target)) {
        continue; // Keep deterministic verified article!
      }
      await query(
        `UPDATE news_articles SET headline = $2, body = $3, source = 'ai' WHERE id = $1`,
        [target.id, cleanHeadline, cleanBody],
      );
    }
  } catch {
    // Silent fallback — template articles are already published!
  }
}

export async function insertAndBroadcastNews(drafts: NewsDraft[]): Promise<NewsArticle[]> {
  const created: NewsArticle[] = [];

  for (const d of drafts) {
    const res = await query<NewsRow>(
      `INSERT INTO news_articles (
         event_key, headline, summary, body, category, milestone_type, priority,
         match_id, archive_match_id, match_cycle_id, loop_count, trigger_seq,
         player_name, team_code, opponent_code, stats, source
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16::jsonb,'template')
       ON CONFLICT (event_key) DO NOTHING
       RETURNING id, event_key, headline, summary, body, category, milestone_type, priority,
                 match_id, archive_match_id, match_cycle_id, loop_count, trigger_seq,
                 player_name, team_code, opponent_code, stats, source, published_at`,
      [
        d.eventKey,
        d.headline,
        d.summary,
        d.body,
        d.category,
        d.milestoneType,
        d.priority,
        d.matchId,
        d.archiveMatchId,
        d.matchCycleId,
        d.loopCount,
        d.triggerSeq,
        d.playerName,
        d.teamCode,
        d.opponentCode,
        JSON.stringify(d.stats),
      ],
    );
    if (res.rows[0]) {
      const article = mapRow(res.rows[0]);
      created.push(article);
      broadcastToMatch(d.matchId, {
        type: "news_created",
        matchId: d.matchId,
        article,
      });
    }
  }

  // Batched non-blocking AI upgrade for major milestones (priority >= 3)
  if (created.some((a) => a.priority >= 3)) {
    void enrichMajorNewsBatchWithAi(created).catch(() => {});
  }

  return created;
}

/**
 * Non-blocking milestone detection hook run after each recorded ball.
 */
export async function processBallForNews(ball: BallEvent): Promise<NewsArticle[]> {
  try {
    const matchRes = await query<{
      team_a: string;
      team_b: string;
      overs_limit: number;
      match_cycle_id: string | null;
    }>(
      `SELECT team_a, team_b, overs_limit, match_cycle_id FROM matches WHERE id = $1`,
      [ball.matchId],
    );
    const meta = matchRes.rows[0];
    if (!meta) return [];

    const inningsRes = await query<NewsBallInput>(
      `SELECT seq, innings, over_number, ball_in_over, legal,
              runs_off_bat, extras, extra_type, total_runs,
              is_wicket, wicket_type, batter, bowler,
              score_runs, score_wickets, score_overs
       FROM balls
       WHERE match_id = $1 AND loop_count = $2 AND innings = $3 AND seq <= $4
       ORDER BY seq ASC`,
      [ball.matchId, ball.loopCount, ball.innings, ball.seq],
    );
    if (inningsRes.rows.length === 0) return [];

    const battingTeam = ball.innings === 1 ? meta.team_a : meta.team_b;
    const bowlingTeam = ball.innings === 1 ? meta.team_b : meta.team_a;
    const matchCycleId =
      meta.match_cycle_id ?? `${ball.matchId}-cycle-${String(ball.loopCount).padStart(3, "0")}`;
    const historical = await getHistoricalRecordsSnapshot();

    const drafts = detectBallMilestones({
      matchId: ball.matchId,
      matchCycleId,
      loopCount: ball.loopCount,
      oversLimit: Number(meta.overs_limit),
      battingTeam,
      bowlingTeam,
      inningsBalls: inningsRes.rows,
      historical,
    });

    if (drafts.length === 0) return [];
    return insertAndBroadcastNews(drafts);
  } catch (err) {
    console.error("[news] processBallForNews error:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function processMatchCompletedNews(report: PostMatchReport): Promise<NewsArticle[]> {
  try {
    const historical = await getHistoricalRecordsSnapshot();
    const drafts = buildMatchCompletedNewsDrafts(report, historical);
    const created = await insertAndBroadcastNews(drafts);
    // Refresh historical records cache after each completed match
    void refreshHistoricalRecords();
    return created;
  } catch (err) {
    console.error("[news] processMatchCompletedNews error:", err instanceof Error ? err.message : err);
    return [];
  }
}

export async function backfillMatchReportNews(): Promise<number> {
  try {
    const res = await query<{ report: PostMatchReport; archive_match_id: string | null }>(
      `SELECT report, archive_match_id
       FROM match_reports
       ORDER BY created_at DESC
       LIMIT 30`,
    );
    let total = 0;
    for (const row of res.rows) {
      const report = {
        ...row.report,
        archiveMatchId: row.archive_match_id ?? row.report.archiveMatchId,
      };
      const drafts = buildMatchCompletedNewsDrafts(report);
      const inserted = await insertAndBroadcastNews(drafts);
      total += inserted.length;
    }
    return total;
  } catch {
    return 0;
  }
}

export async function listNewsArticles(options: {
  category?: string;
  topOnly?: boolean;
  page?: number;
  limit?: number;
}): Promise<{ articles: NewsArticle[]; total: number; page: number; limit: number; hasMore: boolean }> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 20)));
  const offset = (page - 1) * limit;

  const where: string[] = [];
  const params: unknown[] = [];

  if (options.category && ["batting", "bowling", "team", "record", "report"].includes(options.category)) {
    params.push(options.category);
    where.push(`category = $${params.length}`);
  }
  if (options.topOnly) {
    where.push(`priority >= 3`);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(" AND ")}` : "";
  const orderClause = options.topOnly
    ? `ORDER BY priority DESC, published_at DESC`
    : `ORDER BY published_at DESC, priority DESC`;

  const countRes = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count FROM news_articles ${whereClause}`,
    params,
  );
  const total = Number(countRes.rows[0]?.count ?? 0);

  const listParams = [...params, limit, offset];
  const rowsRes = await query<NewsRow>(
    `SELECT id, event_key, headline, summary, body, category, milestone_type, priority,
            match_id, archive_match_id, match_cycle_id, loop_count, trigger_seq,
            player_name, team_code, opponent_code, stats, source, published_at
     FROM news_articles
     ${whereClause}
     ${orderClause}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    articles: rowsRes.rows.map(mapRow),
    total,
    page,
    limit,
    hasMore: offset + rowsRes.rows.length < total,
  };
}

export async function getNewsArticleById(id: string): Promise<NewsArticle | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const res = await query<NewsRow>(
    `SELECT id, event_key, headline, summary, body, category, milestone_type, priority,
            match_id, archive_match_id, match_cycle_id, loop_count, trigger_seq,
            player_name, team_code, opponent_code, stats, source, published_at
     FROM news_articles
     WHERE id = $1`,
    [id],
  );
  return res.rows[0] ? mapRow(res.rows[0]) : null;
}

export async function getHistoricalRecordsOverview() {
  const snap = await getHistoricalRecordsSnapshot();
  return {
    scope: "Krikbuzz Live simulation records",
    completedMatchesCount: snap.completedMatchesCount,
    topRunScorer: snap.topRunScorer,
    topWicketTaker: snap.topWicketTaker,
    mostCenturies: snap.mostCenturies,
    mostFifties: snap.mostFifties,
    mostSixes: snap.mostSixes,
    mostPotm: snap.mostPotm,
    bestBowlingFigures: snap.bestBowlingFigures,
    highestTeamTotal: snap.highestTeamTotal,
    highestSuccessfulChase: snap.highestSuccessfulChase,
    longestWinningStreak: snap.longestWinningStreak,
  };
}
