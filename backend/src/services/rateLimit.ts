interface WindowEntry {
  timestamps: number[];
  windowMs: number;
}

const buckets = new Map<string, WindowEntry>();
let lastPrune = Date.now();

function pruneExpired(now: number): void {
  if (now - lastPrune < 60_000) return;
  lastPrune = now;
  for (const [key, entry] of buckets) {
    const cutoff = now - entry.windowMs;
    const active = entry.timestamps.filter((t) => t > cutoff);
    if (active.length === 0) {
      buckets.delete(key);
    } else {
      entry.timestamps = active;
    }
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * In-memory sliding-window rate limiter.
 * M5 default: 5 messages per 10,000 ms (10 seconds).
 */
export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
): RateLimitResult {
  const now = Date.now();
  pruneExpired(now);

  const cutoff = now - windowMs;
  const entry = buckets.get(key) ?? { timestamps: [], windowMs };
  entry.windowMs = Math.max(entry.windowMs, windowMs);
  const active = entry.timestamps.filter((t) => t > cutoff);

  if (active.length >= limit) {
    const oldest = active[0];
    const retryAfterMs = Math.max(1, oldest + windowMs - now);
    buckets.set(key, { timestamps: active, windowMs: entry.windowMs });
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryAfterMs / 1000),
    };
  }

  active.push(now);
  buckets.set(key, { timestamps: active, windowMs: entry.windowMs });
  return {
    allowed: true,
    remaining: Math.max(0, limit - active.length),
    retryAfterSeconds: 0,
  };
}
