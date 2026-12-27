import bcrypt from "bcryptjs";
import { Router } from "express";
import { z } from "zod";
import { query } from "../db/pool";
import { requireAuth, type AuthenticatedRequest } from "../middleware/auth";
import { signAccessToken } from "../services/auth";
import { checkRateLimit } from "../services/rateLimit";
import type { AuthUser, UserRole } from "../types";

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(128),
  name: z.string().trim().min(1, "Name is required").max(100),
});

const loginSchema = z.object({
  email: z.string().trim().email("Valid email is required").max(255),
  password: z.string().min(1, "Password is required").max(128),
});

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  role: UserRole;
  is_banned?: boolean;
}

function toAuthUser(row: Pick<UserRow, "id" | "email" | "name" | "role">): AuthUser {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    role: row.role,
  };
}

function isPgUniqueViolation(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: string }).code === "23505"
  );
}

// POST /api/auth/signup -> { token, user } (always forces role = "fan")
authRouter.post("/signup", async (req, res, next) => {
  const ip = req.ip || "unknown";
  const rate = checkRateLimit(`signup:${ip}`, 5, 60_000);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many signup attempts. Please wait ${rate.retryAfterSeconds}s and try again.`,
    });
    return;
  }

  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid signup input",
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const name = parsed.data.name;

  try {
    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const result = await query<Omit<UserRow, "password_hash">>(
      `INSERT INTO users (email, password_hash, name, role)
       VALUES ($1, $2, $3, 'fan')
       RETURNING id, email, name, role`,
      [email, passwordHash, name],
    );

    const user = toAuthUser(result.rows[0]);
    const token = signAccessToken(user);

    res.status(201).json({ token, user });
  } catch (err) {
    if (isPgUniqueViolation(err)) {
      res.status(409).json({ error: "An account with this email already exists" });
      return;
    }
    next(err);
  }
});

// POST /api/auth/login -> { token, user }
authRouter.post("/login", async (req, res, next) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message ?? "Invalid login input",
    });
    return;
  }

  const email = parsed.data.email.toLowerCase();
  const ip = req.ip || "unknown";
  const rate = checkRateLimit(`login:${ip}:${email}`, 10, 60_000);
  if (!rate.allowed) {
    res.setHeader("Retry-After", String(rate.retryAfterSeconds));
    res.status(429).json({
      error: `Too many login attempts. Please wait ${rate.retryAfterSeconds}s and try again.`,
    });
    return;
  }

  try {
    const result = await query<UserRow>(
      `SELECT id, email, password_hash, name, role, COALESCE(is_banned, FALSE) AS is_banned
       FROM users
       WHERE email = $1
       LIMIT 1`,
      [email],
    );

    const row = result.rows[0];
    if (!row) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    if (row.is_banned) {
      res.status(403).json({ error: "Your account has been suspended by an administrator" });
      return;
    }

    const matches = await bcrypt.compare(parsed.data.password, row.password_hash);
    if (!matches) {
      res.status(401).json({ error: "Invalid email or password" });
      return;
    }

    const user = toAuthUser(row);
    const token = signAccessToken(user);

    res.json({ token, user });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me -> { user }
authRouter.get("/me", requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});
