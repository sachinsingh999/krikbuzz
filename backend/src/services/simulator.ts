import type { ExtraType } from "../types";
import {
  applyDelivery,
  computeMatchResult,
  generatePhaseAwareDelivery,
  getSquadForTeam,
  replayInningsState,
  type DeliveryInput,
  type InningsEngineState,
} from "./cricketEngine";
import { getPlayerAttributes } from "./internationalTeams";
import { getMatchState, recordBall, type RecordBallInput, type RecordBallResult } from "./matchEngine";
import { query } from "../db/pool";

async function loadCurrentEngineState(
  matchId: string,
): Promise<{ state: InningsEngineState; battingTeam: string; bowlingTeam: string } | null> {
  const match = await getMatchState(matchId);
  if (!match) return null;

  const isReset = match.status === "completed" || match.status === "abandoned";
  const innings: 1 | 2 = isReset ? 1 : Number(match.innings) === 2 ? 2 : 1;
  const loopCount = isReset ? Number(match.loop_count) + 1 : Number(match.loop_count);
  const target = innings === 2 ? Number(match.inn1_runs ?? 0) + 1 : null;

  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;
  const battingSquad = getSquadForTeam(battingTeam);
  const bowlingSquad = getSquadForTeam(bowlingTeam);

  if (isReset) {
    return {
      battingTeam,
      bowlingTeam,
      state: replayInningsState({
        innings: 1,
        battingOrder: battingSquad.batters,
        bowlingPool: bowlingSquad.bowlers,
        oversLimit: Number(match.overs_limit),
        target: null,
        history: [],
      }),
    };
  }

  const ballsRes = await query<{
    runs_off_bat: number;
    extra_type: ExtraType;
    extras: number;
    is_wicket: boolean;
    wicket_type: string | null;
    batter: string;
    bowler: string;
  }>(
    `SELECT runs_off_bat, extra_type, extras, is_wicket, wicket_type, batter, bowler
     FROM balls
     WHERE match_id = $1 AND loop_count = $2 AND innings = $3
     ORDER BY seq ASC`,
    [matchId, loopCount, innings],
  );

  const history: DeliveryInput[] = ballsRes.rows.map((r) => ({
    runsOffBat: Number(r.runs_off_bat),
    extraType: r.extra_type,
    extras: Number(r.extras),
    isWicket: Boolean(r.is_wicket),
    wicketType: r.wicket_type ?? undefined,
    batter: r.batter,
    bowler: r.bowler,
  }));

  return {
    battingTeam,
    bowlingTeam,
    state: replayInningsState({
      innings,
      battingOrder: battingSquad.batters,
      bowlingPool: bowlingSquad.bowlers,
      oversLimit: Number(match.overs_limit),
      target,
      history,
    }),
  };
}

export { applyDelivery, computeMatchResult };

export async function simulateOneBall(
  matchId: string,
  override?: Partial<RecordBallInput>,
  options: { loopOnComplete?: boolean } = {},
): Promise<RecordBallResult> {
  const loaded = await loadCurrentEngineState(matchId);
  const batterName = override?.batter ?? loaded?.state.striker ?? "Rohit Sharma";
  const bowlerName = override?.bowler ?? loaded?.state.currentBowler ?? "Mitchell Starc";
  const ratings = loaded
    ? {
        batRating: getPlayerAttributes(loaded.battingTeam, batterName).batRating,
        bowlRating: getPlayerAttributes(loaded.bowlingTeam, bowlerName).bowlRating,
      }
    : undefined;
  const generated = loaded
    ? generatePhaseAwareDelivery(loaded.state, ratings)
    : { runsOffBat: 0, extraType: "none" as ExtraType };

  const input: RecordBallInput = {
    runsOffBat: override?.runsOffBat ?? generated.runsOffBat,
    extraType: override?.extraType ?? generated.extraType,
    extras: override?.extras ?? (override?.extraType ? undefined : generated.extras),
    completedRuns: override?.completedRuns ?? generated.completedRuns,
    isWicket: override?.isWicket ?? generated.isWicket,
    wicketType: override?.wicketType ?? generated.wicketType,
    batter: batterName,
    bowler: bowlerName,
  };

  return recordBall(matchId, input, options);
}

let timer: NodeJS.Timeout | null = null;
let stopped = false;
let tickInFlight = false;
let lastTickAt: string | null = null;
let lastError: string | null = null;
let lastConfiguredIntervalMs = 2500;
let lastKnownMode: "auto" | "manual" = "auto";
let lastKnownStatus = "live";
let ticksTotal = 0;

export function getSimulatorHealth() {
  return {
    running: Boolean(timer) && !stopped,
    tickInFlight,
    mode: lastKnownMode,
    matchStatus: lastKnownStatus,
    intervalMs: lastConfiguredIntervalMs,
    lastTickAt,
    lastError,
    ticksTotal,
  };
}

/**
 * Runs a single delivery safely with an in-process mutex so auto ticks and
 * manual admin Next Ball calls can never execute concurrently or duplicate deliveries.
 */
export async function executeSingleDeliverySafe(
  matchId: string,
  override?: Partial<RecordBallInput>,
  options: { loopOnComplete?: boolean } = {},
): Promise<RecordBallResult> {
  if (tickInFlight) {
    throw new Error("A delivery simulation is already in progress. Please wait a moment.");
  }
  tickInFlight = true;
  try {
    const res = await simulateOneBall(matchId, override, options);
    lastTickAt = new Date().toISOString();
    lastError = null;
    ticksTotal += 1;
    return res;
  } catch (err) {
    lastError = err instanceof Error ? err.message : String(err);
    throw err;
  } finally {
    tickInFlight = false;
  }
}

export function startDemoSimulator(intervalMs = 2500): void {
  if (timer) return;
  stopped = false;
  lastConfiguredIntervalMs = Math.max(500, Math.min(intervalMs, 3000));

  console.log(`[simulator] starting T20 rule-accurate demo loop (${lastConfiguredIntervalMs}ms/ball)`);

  const tick = async () => {
    if (stopped) return;
    const startedAt = Date.now();
    let delayMs = lastConfiguredIntervalMs;
    try {
      const match = await getMatchState("demo");
      if (match) {
        const mode = match.simulation_mode === "manual" ? "manual" : "auto";
        const configured = Number(match.simulation_interval_ms ?? lastConfiguredIntervalMs);
        const clampedInterval = Math.max(500, Math.min(configured, 10_000));
        lastKnownMode = mode;
        lastKnownStatus = match.status;
        lastConfiguredIntervalMs = clampedInterval;
        delayMs = clampedInterval;

        const runnable =
          mode === "auto" && (match.status === "live" || match.status === "completed");
        if (runnable && !tickInFlight) {
          // Multi-instance guard (Neon-pooler safe): skip if another backend already
          // recorded a delivery within the last 85% of the configured interval.
          const ageRes = await query<{ age_ms: string | null }>(
            `SELECT (EXTRACT(EPOCH FROM (NOW() - MAX(created_at))) * 1000)::text AS age_ms
             FROM balls WHERE match_id = 'demo'`,
          );
          const ageMs = ageRes.rows[0]?.age_ms ? Number(ageRes.rows[0].age_ms) : Infinity;
          if (!Number.isFinite(ageMs) || ageMs >= clampedInterval * 0.85) {
            await executeSingleDeliverySafe("demo", undefined, { loopOnComplete: true });
          } else {
            // Re-align closely to the remaining interval instead of drifting out of phase.
            delayMs = Math.max(250, clampedInterval - ageMs + 50);
          }
        } else {
          // Lightweight idle poll when paused/manual/abandoned/innings_break so resume is instant.
          delayMs = 1000;
        }
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      console.error("[simulator] tick error:", lastError);
    } finally {
      if (!stopped) {
        const elapsed = Date.now() - startedAt;
        const delay = Math.max(250, delayMs - elapsed);
        timer = setTimeout(tick, delay);
      }
    }
  };

  timer = setTimeout(tick, 1000);
}

export function stopDemoSimulator(): void {
  stopped = true;
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
}
