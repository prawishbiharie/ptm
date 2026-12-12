import "server-only";
import { headers } from "next/headers";

type Bucket = { count: number; resetAt: number };
const buckets = new Map<string, Bucket>();
/** Past this many live counters, the oldest are dropped, so a flood of made-up keys cannot fill the memory. */
const MAX_BUCKETS = 20_000;
let nextSweepAt = 0;

function sweep(now: number) {
  if (now < nextSweepAt && buckets.size < MAX_BUCKETS) return;
  nextSweepAt = now + 60_000;
  for (const [key, bucket] of buckets) if (bucket.resetAt <= now) buckets.delete(key);
  // Maps keep insertion order, so the first keys are the oldest.
  for (const key of buckets.keys()) {
    if (buckets.size < MAX_BUCKETS) break;
    buckets.delete(key);
  }
}

/**
 * Fixed-window rate limit kept in memory. Good enough for one server process during the MVP;
 * move it to the database or Redis before running more than one instance.
 * Returns true when the call is allowed.
 */
export function rateLimit(key: string, { max, windowMs }: { max: number; windowMs: number }) {
  const now = Date.now();
  sweep(now);
  const bucket = buckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}

/**
 * The address the request came from, for rate limits. Behind a proxy the `X-Forwarded-For` list ends with the
 * address the proxy itself saw; everything before it was written by the client and can be made up, so the entry
 * to trust is counted from the end: `TRUSTED_PROXY_HOPS` proxies in front of the app (default 1, for one reverse
 * proxy; 2 with a CDN such as Cloudflare in front of it). Without the header (local development) every request is "local".
 */
export async function clientIp() {
  const forwarded = (await headers()).get("x-forwarded-for");
  if (!forwarded) return "local";
  const entries = forwarded.split(",").map((e) => e.trim()).filter(Boolean);
  const hops = Math.max(1, Number.parseInt(process.env.TRUSTED_PROXY_HOPS ?? "1", 10) || 1);
  return entries[entries.length - hops] ?? entries[0] ?? "local";
}
