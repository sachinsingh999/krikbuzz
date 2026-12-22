import assert from "node:assert/strict";
import test from "node:test";
import type { Request, Response } from "express";
import { requireAdmin, type AuthenticatedRequest } from "../../middleware/auth";
import {
  canTransitionMatchStatus,
  clampSimulationIntervalMs,
  isSimulationRunnable,
} from "../adminControls";
import {
  getTeamByCode,
  removeTeamOverride,
  upsertTeamOverride,
} from "../internationalTeams";
import {
  emitMatchStatusChanged,
  registerMatchEngineHooks,
} from "../matchEngine";

test("requireAdmin blocks unauthenticated and fan users, allows admin", () => {
  const makeMockRes = () => {
    let statusCode = 200;
    let body: unknown = null;
    const res = {
      status(code: number) {
        statusCode = code;
        return res;
      },
      json(payload: unknown) {
        body = payload;
        return res;
      },
    } as unknown as Response;
    return { res, getStatus: () => statusCode, getBody: () => body };
  };

  // Unauthenticated
  const r1 = makeMockRes();
  let nextCalled = false;
  requireAdmin({} as Request, r1.res, () => {
    nextCalled = true;
  });
  assert.equal(r1.getStatus(), 401);
  assert.equal(nextCalled, false);

  // Fan role
  const r2 = makeMockRes();
  const fanReq = {
    user: { id: "u1", email: "fan@test.com", name: "Fan", role: "fan" },
  } as AuthenticatedRequest;
  requireAdmin(fanReq, r2.res, () => {
    nextCalled = true;
  });
  assert.equal(r2.getStatus(), 403);
  assert.equal(nextCalled, false);

  // Admin role
  const r3 = makeMockRes();
  const adminReq = {
    user: { id: "a1", email: "admin@test.com", name: "Admin", role: "admin" },
  } as AuthenticatedRequest;
  requireAdmin(adminReq, r3.res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(r3.getStatus(), 200);
});

test("match status transition rules & pause/resume idempotency", () => {
  assert.equal(canTransitionMatchStatus("live", "paused"), true);
  assert.equal(canTransitionMatchStatus("paused", "paused"), true);
  assert.equal(canTransitionMatchStatus("paused", "live"), true);
  assert.equal(canTransitionMatchStatus("live", "innings_break"), true);
  assert.equal(canTransitionMatchStatus("live", "abandoned"), true);
  assert.equal(canTransitionMatchStatus("completed", "live"), true);
  assert.equal(canTransitionMatchStatus("completed", "abandoned"), false);
  assert.equal(canTransitionMatchStatus("cancelled", "completed"), false);
});

test("simulation runnable guard respects mode and paused/abandoned status", () => {
  assert.equal(isSimulationRunnable("live", "auto"), true);
  assert.equal(isSimulationRunnable("completed", "auto"), true);
  assert.equal(isSimulationRunnable("paused", "auto"), false);
  assert.equal(isSimulationRunnable("innings_break", "auto"), false);
  assert.equal(isSimulationRunnable("abandoned", "auto"), false);
  assert.equal(isSimulationRunnable("cancelled", "auto"), false);
  assert.equal(isSimulationRunnable("live", "manual"), false);
});

test("clampSimulationIntervalMs keeps interval safely within 500..10000ms", () => {
  assert.equal(clampSimulationIntervalMs(100), 500);
  assert.equal(clampSimulationIntervalMs(2500), 2500);
  assert.equal(clampSimulationIntervalMs(99999), 10_000);
  assert.equal(clampSimulationIntervalMs(Number.NaN), 2500);
});

test("team override updates live catalog and resets cleanly", () => {
  const original = getTeamByCode("IND");
  upsertTeamOverride({
    ...original,
    name: "India XI Test",
  });
  assert.equal(getTeamByCode("IND").name, "India XI Test");

  removeTeamOverride("IND");
  assert.equal(getTeamByCode("IND").name, original.name);
});

test("emitMatchStatusChanged delivers match_status WS payload to hook", () => {
  let received: unknown = null;
  registerMatchEngineHooks({
    onMatchStatusChanged: (evt) => {
      received = evt;
    },
  });

  emitMatchStatusChanged({
    type: "match_status",
    matchId: "demo",
    status: "paused",
    reason: "Match temporarily paused",
    simulationMode: "manual",
    simulationIntervalMs: 2500,
    loopCount: 12,
    seq: 420,
    timestamp: "2026-12-22T12:00:00.000Z",
  });

  assert.deepEqual(received, {
    type: "match_status",
    matchId: "demo",
    status: "paused",
    reason: "Match temporarily paused",
    simulationMode: "manual",
    simulationIntervalMs: 2500,
    loopCount: 12,
    seq: 420,
    timestamp: "2026-12-22T12:00:00.000Z",
  });
});
