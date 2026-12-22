// app/lib/rateLimit.ts
// Per-client request limit for /api/chat, so one visitor cannot drain the model quota.

export const RATE_LIMIT = 20
export const RATE_WINDOW_MS = 60_000
// Bounds memory when many different addresses show up within one window
const MAX_TRACKED_KEYS = 10_000

export type RateLimitResult = { allowed: true } | { allowed: false; retryAfterSeconds: number }

// Adapter seam: a shared store (e.g. Upstash Redis) implements this to make the limit exact
// across serverless instances. `hit` must check and record in one atomic step.
export interface RateLimitStore {
  hit(key: string): Promise<RateLimitResult>
}

// Sliding window held in this process. Each server instance counts on its own.
export function createMemoryRateLimitStore(
  limit = RATE_LIMIT,
  windowMs = RATE_WINDOW_MS,
  maxKeys = MAX_TRACKED_KEYS,
): RateLimitStore {
  // Ordered by latest accepted request, so idle and expired keys are always at the front
  const hits = new Map<string, number[]>()

  return {
    async hit(key) {
      const now = Date.now()
      const cutoff = now - windowMs

      for (const [oldKey, times] of hits) {
        if (times[times.length - 1] > cutoff) break
        hits.delete(oldKey)
      }

      const recent = (hits.get(key) ?? []).filter((time) => time > cutoff)

      // Rejected requests are not recorded, so retrying early does not extend the wait
      if (recent.length >= limit) {
        return { allowed: false, retryAfterSeconds: Math.ceil((recent[0] - cutoff) / 1000) }
      }

      recent.push(now)
      hits.delete(key)
      hits.set(key, recent)
      if (hits.size > maxKeys) hits.delete(hits.keys().next().value as string)

      return { allowed: true }
    },
  }
}

// Netlify sets its own header to the real client address. Elsewhere, use the last
// x-forwarded-for entry: it is the one the nearest proxy added, earlier ones are client input.
export function clientIp(headers: Headers): string {
  return (
    headers.get("x-nf-client-connection-ip")?.trim() ||
    headers.get("x-forwarded-for")?.split(",").pop()?.trim() ||
    "unknown"
  )
}
