import type { ExtraType } from "../types";

export function isLegalDelivery(extraType: ExtraType): boolean {
  return extraType !== "wide" && extraType !== "noball";
}

export function formatOvers(legalBalls: number): string {
  const safeBalls = Math.max(0, Math.floor(legalBalls));
  const completedOvers = Math.floor(safeBalls / 6);
  const balls = safeBalls % 6;
  return `${completedOvers}.${balls}`;
}

export function computeRunRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round((runs / (legalBalls / 6)) * 100) / 100;
}

/** 1-based over number for the delivery bowled when `legalBallsBefore` legal balls have occurred. */
export function getOverNumber(legalBallsBefore: number): number {
  return Math.floor(Math.max(0, legalBallsBefore) / 6) + 1;
}

/**
 * Ball number inside the over.
 * Legal deliveries advance 1..6; wides/no-balls keep the current legal ball count (0..5).
 */
export function getBallInOver(legalBallsBefore: number, legal: boolean): number {
  const mod = Math.max(0, legalBallsBefore) % 6;
  return legal ? mod + 1 : mod;
}
