import { Router } from "express";
import { checkDbHealth } from "../db/pool";

export const healthRouter = Router();

// Required contract: exact shape { "status": "ok" }
healthRouter.get("/", (_req, res) => {
  res.json({ status: "ok" });
});

// Extended DB connectivity check (for Neon verification)
healthRouter.get("/db", async (_req, res) => {
  const status = await checkDbHealth();
  res.status(status.connected ? 200 : 503).json(status);
});
