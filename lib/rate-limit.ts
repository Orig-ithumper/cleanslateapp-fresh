type Bucket = { count: number; reset: number };

/**
 * Per-process limiter. On Vercel each isolate has its own map, so this slows
 * a burst against one instance and is not a global quota.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const buckets = new Map<string, Bucket>();

  return function allow(key: string, now = Date.now()): boolean {
    if (buckets.size > 5000) {
      for (const [id, bucket] of buckets) {
        if (bucket.reset <= now) buckets.delete(id);
      }
    }

    const bucket = buckets.get(key);
    if (!bucket || bucket.reset <= now) {
      buckets.set(key, { count: 1, reset: now + windowMs });
      return true;
    }
    if (bucket.count >= limit) return false;
    bucket.count += 1;
    return true;
  };
}

export function clientAddress(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  return headers.get("x-real-ip")?.trim() || "unknown";
}
