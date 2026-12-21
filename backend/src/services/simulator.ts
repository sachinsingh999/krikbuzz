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
import { getMatchState, recordBall, type RecordBallInput, type RecordBallResult } from "./matchEngine";
import { query } from "../db/pool";

async function loadCurrentEngineState(matchId: string): Promise<InningsEngineState | null> {
  const match = await getMatchState(matchId);
  if (!match) return null;

  const isReset = match.status === "completed";
  const innings: 1 | 2 = isReset ? 1 : Number(match.innings) === 2 ? 2 : 1;
  const loopCount = isReset ? Number(match.loop_count) + 1 : Number(match.loop_count);
  const target = innings === 2 ? Number(match.inn1_runs ?? 0) + 1 : null;

  const battingTeam = innings === 1 ? match.team_a : match.team_b;
  const bowlingTeam = innings === 1 ? match.team_b : match.team_a;
  const battingSquad = getSquadForTeam(battingTeam);
  const bowlingSquad = getSquadForTeam(bowlingTeam);

  if (isReset) {
    return replayInningsState({
      innings: 1,
      battingOrder: battingSquad.batters,
      bowlingPool: bowlingSquad.bowlers,
      oversLimit: Number(match.overs_limit),
      target: null,
      history: [],
    });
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

  return replayInningsState({
    innings,
    battingOrder: battingSquad.batters,
    bowlingPool: bowlingSquad.bowlers,
    oversLimit: Number(match.overs_limit),
    target,
    history,
  });
}

export { applyDelivery, computeMatchResult };

export async function simulateOneBall(
  matchId: string,
  override?: Partial<RecordBallInput>,
  options: { loopOnComplete?: boolean } = {},
): Promise<RecordBallResult> {
  const engineState = await loadCurrentEngineState(matchId);
  const generated = engineState
    ? generatePhaseAwareDelivery(engineState)
    : { runsOffBat: 0, extraType: "none" as ExtraType };

  const input: RecordBallInput = {
    runsOffBat: override?.runsOffBat ?? generated.runsOffBat,
    extraType: override?.extraType ?? generated.extraType,
    extras: override?.extras ?? (override?.extraType ? undefined : generated.extras),
    completedRuns: override?.completedRuns ?? generated.completedRuns,
    isWicket: override?.isWicket ?? generated.isWicket,
    wicketType: override?.wicketType ?? generated.wicketType,
    batter: override?.batter ?? engineState?.striker ?? "Rohit Sharma",
    bowler: override?.bowler ?? engineState?.currentBowler ?? "Mitchell Starc",
  };

  return recordBall(matchId, input, options);
}

let timer: NodeJS.Timeout | null = null;
let stopped = false;

export function startDemoSimulator(intervalMs = 2500): void {
  if (timer) return;
  stopped = false;
  const safeInterval = Math.max(500, Math.min(intervalMs, 3000));

  console.log(`[simulator] starting T20 rule-accurate demo loop (${safeInterval}ms/ball)`);

  const tick = async () => {
    if (stopped) return;
    const startedAt = Date.now();
    try {
      await simulateOneBall("demo", undefined, { loopOnComplete: true });
    } catch (err) {
      console.error("[simulator] tick error:", err instanceof Error ? err.message : err);
    } finally {
      if (!stopped) {
        const elapsed = Date.now() - startedAt;
        const delay = Math.max(250, safeInterval - elapsed);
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
