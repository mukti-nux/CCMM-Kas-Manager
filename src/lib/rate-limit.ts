import { AppError, ERROR_CODES } from "./errors";

export interface RateLimitOptions {
  maxRequests: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

const buckets = new Map<string, number[]>();

const DEFAULT_OPTIONS: RateLimitOptions = {
  maxRequests: 60,
  windowMs: 60 * 1000,
};

/**
 * In-memory sliding-window rate limiter suitable for single-instance/dev deployments.
 * Swap backing store to Redis when scaling horizontally.
 */
export function checkRateLimit(
  key: string,
  options: RateLimitOptions = DEFAULT_OPTIONS
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - options.windowMs;
  const existing = buckets.get(key) ?? [];
  const active = existing.filter((timestamp) => timestamp > windowStart);

  if (active.length >= options.maxRequests) {
    const oldest = active[0] ?? now;
    buckets.set(key, active);
    return {
      allowed: false,
      remaining: 0,
      resetAt: oldest + options.windowMs,
    };
  }

  active.push(now);
  buckets.set(key, active);

  // Opportunistic cleanup to keep memory bounded
  if (buckets.size > 5000) {
    for (const [bucketKey, timestamps] of buckets.entries()) {
      const pruned = timestamps.filter((t) => t > windowStart);
      if (pruned.length === 0) {
        buckets.delete(bucketKey);
      } else {
        buckets.set(bucketKey, pruned);
      }
    }
  }

  return {
    allowed: true,
    remaining: Math.max(0, options.maxRequests - active.length),
    resetAt: (active[0] ?? now) + options.windowMs,
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export function assertRateLimit(
  request: Request,
  scope: string,
  options: RateLimitOptions = DEFAULT_OPTIONS
): RateLimitResult {
  const ip = getClientIp(request);
  const result = checkRateLimit(`${scope}:${ip}`, options);
  if (!result.allowed) {
    throw new AppError(
      ERROR_CODES.RATE_LIMITED,
      "Terlalu banyak permintaan. Silakan coba beberapa saat lagi.",
      { status: 429 }
    );
  }
  return result;
}

export function resetRateLimiterForTests(): void {
  buckets.clear();
}
