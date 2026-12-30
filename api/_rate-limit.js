// Simple in-memory fixed-window rate limiter keyed by client IP.
//
// Vercel limitations:
// - State lives in memory per serverless function instance (isolate), so it is
//   NOT shared across concurrent instances or regions.
// - Counters reset on cold starts and new deployments.
// - For globally consistent rate limiting in production on Vercel, use a
//   shared store (e.g. Upstash Redis with @upstash/ratelimit) or Vercel WAF
//   rate-limiting rules.

const DEFAULT_WINDOW_MS = 60 * 1000; // 1 minute
const DEFAULT_MAX_REQUESTS = 10;
const MAX_TRACKED_KEYS = 1000;

const buckets = new Map();

function getClientIp(req) {
  const forwarded = req?.headers?.["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) {
    return forwarded.split(",")[0].trim();
  }
  const realIp = req?.headers?.["x-real-ip"];
  if (typeof realIp === "string" && realIp.trim()) {
    return realIp.trim();
  }
  return req?.socket?.remoteAddress || "unknown";
}

function pruneExpired(now) {
  for (const [key, entry] of buckets) {
    if (now >= entry.resetAt) {
      buckets.delete(key);
    }
  }
}

function checkRateLimit(
  req,
  res,
  {
    keyPrefix = "default",
    windowMs = DEFAULT_WINDOW_MS,
    maxRequests = DEFAULT_MAX_REQUESTS,
    now = Date.now(),
  } = {}
) {
  if (buckets.size >= MAX_TRACKED_KEYS) {
    pruneExpired(now);
  }

  const clientIp = getClientIp(req);
  const bucketKey = `${keyPrefix}:${clientIp}`;

  let entry = buckets.get(bucketKey);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + windowMs };
    buckets.set(bucketKey, entry);
  }

  entry.count += 1;

  const remaining = Math.max(0, maxRequests - entry.count);
  const resetSeconds = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));

  if (res && typeof res.setHeader === "function") {
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(Math.ceil(entry.resetAt / 1000)));
  }

  if (entry.count > maxRequests) {
    if (res && typeof res.setHeader === "function") {
      res.setHeader("Retry-After", String(resetSeconds));
    }
    return { allowed: false, remaining: 0, retryAfter: resetSeconds };
  }

  return { allowed: true, remaining, retryAfter: 0 };
}

function resetRateLimitsForTest() {
  buckets.clear();
}

module.exports = {
  checkRateLimit,
  getClientIp,
  resetRateLimitsForTest,
  DEFAULT_WINDOW_MS,
  DEFAULT_MAX_REQUESTS,
};
