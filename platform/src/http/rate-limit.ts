export interface RateLimitVerdict {
  allowed: boolean;
  retryAfterSec: number;
}

export interface RateLimiter {
  check(key: string, limit: number, windowMs: number): RateLimitVerdict;
}

interface Bucket {
  windowStart: number;
  count: number;
}

/**
 * Fixed-window limiter held in process memory. Correct for a single instance;
 * when the app is scaled horizontally, swap this for a shared store (Redis)
 * behind the same RateLimiter interface.
 */
export class FixedWindowRateLimiter implements RateLimiter {
  private buckets = new Map<string, Bucket>();

  check(key: string, limit: number, windowMs: number): RateLimitVerdict {
    const now = Date.now();
    let bucket = this.buckets.get(key);
    if (!bucket || now - bucket.windowStart >= windowMs) {
      bucket = { windowStart: now, count: 0 };
      this.buckets.set(key, bucket);
    }
    bucket.count += 1;
    if (this.buckets.size > 50_000) this.prune(now, windowMs);
    if (bucket.count > limit) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((bucket.windowStart + windowMs - now) / 1000)),
      };
    }
    return { allowed: true, retryAfterSec: 0 };
  }

  private prune(now: number, windowMs: number): void {
    for (const [key, bucket] of this.buckets) {
      if (now - bucket.windowStart >= windowMs) this.buckets.delete(key);
    }
  }
}
