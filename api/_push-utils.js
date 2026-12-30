const crypto = require("node:crypto");
const { Redis } = require("@upstash/redis");

const DEFAULT_GENERIC_MESSAGE =
  "You have a saved notice deadline coming up. Open Notice Reader to check.";
const MAX_GENERIC_MESSAGE_LENGTH = 160;
const MAX_DATES_PER_SUBSCRIPTION = 100;
const SUBSCRIPTION_TTL_SECONDS = 180 * 24 * 60 * 60; // 180 days
const DEDUPE_TTL_SECONDS = 48 * 60 * 60; // 48 hours
const DATE_KEY_TTL_SECONDS = 400 * 24 * 60 * 60; // ~13 months

const ALLOWED_PUSH_HOST_EXACT = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "updates-autopush.stage.mozaws.net",
  "web.push.apple.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
];

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const BASE64URL_PATTERN = /^[A-Za-z0-9\-_+=]+$/;

let testRedisOverride = null;

function setRedisClientForTest(client) {
  testRedisOverride = client;
}

function validateUpstashConfig() {
  const rawUrl = process.env.UPSTASH_REDIS_REST_URL;
  const rawToken = process.env.UPSTASH_REDIS_REST_TOKEN;

  if (typeof rawUrl !== "string" || !rawUrl.trim()) {
    return {
      ok: false,
      status: 503,
      variable: "UPSTASH_REDIS_REST_URL",
      error: "Missing UPSTASH_REDIS_REST_URL environment variable.",
    };
  }

  const url = rawUrl.trim();
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") {
      return {
        ok: false,
        status: 500,
        variable: "UPSTASH_REDIS_REST_URL",
        error: "Invalid UPSTASH_REDIS_REST_URL: must be an https:// URL.",
      };
    }
  } catch {
    return {
      ok: false,
      status: 500,
      variable: "UPSTASH_REDIS_REST_URL",
      error: "Invalid UPSTASH_REDIS_REST_URL: must be a valid https:// URL.",
    };
  }

  if (typeof rawToken !== "string" || !rawToken.trim()) {
    return {
      ok: false,
      status: 503,
      variable: "UPSTASH_REDIS_REST_TOKEN",
      error: "Missing UPSTASH_REDIS_REST_TOKEN environment variable.",
    };
  }

  return { ok: true, url, token: rawToken.trim() };
}

function validateVapidKey(rawValue, variableName, expectedByteLength) {
  if (typeof rawValue !== "string" || !rawValue.trim()) {
    return {
      ok: false,
      status: 503,
      variable: variableName,
      error: `Missing ${variableName} environment variable.`,
    };
  }
  const value = rawValue.trim();
  if (!/^[A-Za-z0-9\-_]+={0,2}$/.test(value)) {
    return {
      ok: false,
      status: 500,
      variable: variableName,
      error: `Invalid ${variableName}: must be URL-safe base64.`,
    };
  }
  const decoded = Buffer.from(value, "base64url");
  if (decoded.length !== expectedByteLength) {
    return {
      ok: false,
      status: 500,
      variable: variableName,
      error: `Invalid ${variableName}: expected ${expectedByteLength}-byte key.`,
    };
  }
  return { ok: true, value };
}

function validateVapidSubject(rawValue) {
  if (typeof rawValue !== "string" || !rawValue.trim()) {
    return {
      ok: false,
      status: 503,
      variable: "VAPID_SUBJECT",
      error: "Missing VAPID_SUBJECT environment variable.",
    };
  }
  const value = rawValue.trim();
  try {
    const parsed = new URL(value);
    const isMailto = parsed.protocol === "mailto:" && Boolean(parsed.pathname);
    const isHttps = parsed.protocol === "https:" && Boolean(parsed.hostname);
    if (!isMailto && !isHttps) {
      return {
        ok: false,
        status: 500,
        variable: "VAPID_SUBJECT",
        error: "Invalid VAPID_SUBJECT: must be a mailto: address or https:// URL.",
      };
    }
  } catch {
    return {
      ok: false,
      status: 500,
      variable: "VAPID_SUBJECT",
      error: "Invalid VAPID_SUBJECT: must be a mailto: address or https:// URL.",
    };
  }
  return { ok: true, value };
}

function validateVapidConfig({ requirePrivate = false, requireSubject = false } = {}) {
  const pubCheck = validateVapidKey(process.env.VAPID_PUBLIC_KEY, "VAPID_PUBLIC_KEY", 65);
  if (!pubCheck.ok) return pubCheck;

  let privateKey = null;
  if (requirePrivate) {
    const privCheck = validateVapidKey(process.env.VAPID_PRIVATE_KEY, "VAPID_PRIVATE_KEY", 32);
    if (!privCheck.ok) return privCheck;
    privateKey = privCheck.value;
  }

  let subject = null;
  if (requireSubject) {
    const subjCheck = validateVapidSubject(process.env.VAPID_SUBJECT);
    if (!subjCheck.ok) return subjCheck;
    subject = subjCheck.value;
  }

  return { ok: true, publicKey: pubCheck.value, privateKey, subject };
}

function initRedisClient() {
  if (testRedisOverride) {
    return { ok: true, redis: testRedisOverride };
  }
  const check = validateUpstashConfig();
  if (!check.ok) {
    return check;
  }
  try {
    const redis = new Redis({ url: check.url, token: check.token });
    return { ok: true, redis };
  } catch {
    return {
      ok: false,
      status: 500,
      variable: "UPSTASH_REDIS_REST_URL",
      error: "Invalid UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN configuration.",
    };
  }
}

function getRedisClient() {
  const result = initRedisClient();
  return result.ok ? result.redis : null;
}

function getRequestBody(req) {
  if (!req.body) return null;
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return typeof req.body === "object" ? req.body : null;
}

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

function sha256Hex(value) {
  return crypto.createHash("sha256").update(String(value)).digest("hex");
}

function hashEndpoint(endpoint) {
  return sha256Hex(endpoint);
}

function isIpLiteral(hostname) {
  // Reject IPv4 and bracketed IPv6 literals
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(hostname)) return true;
  if (hostname.includes(":")) return true;
  return false;
}

function isAllowedPushEndpoint(rawUrl) {
  if (typeof rawUrl !== "string") return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== "https:") return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase();
  if (!host || isIpLiteral(host)) return false;

  if (ALLOWED_PUSH_HOST_EXACT.has(host)) return true;
  return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix));
}

function validateSubscription(rawSub) {
  if (!rawSub || typeof rawSub !== "object" || Array.isArray(rawSub)) {
    return null;
  }
  const endpoint = typeof rawSub.endpoint === "string" ? rawSub.endpoint.trim() : "";
  if (!isAllowedPushEndpoint(endpoint)) {
    return null;
  }

  const keys = rawSub.keys;
  if (!keys || typeof keys !== "object" || Array.isArray(keys)) {
    return null;
  }
  const p256dh = typeof keys.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys.auth === "string" ? keys.auth.trim() : "";

  if (
    p256dh.length < 40 ||
    p256dh.length > 200 ||
    !BASE64URL_PATTERN.test(p256dh)
  ) {
    return null;
  }
  if (
    auth.length < 12 ||
    auth.length > 100 ||
    !BASE64URL_PATTERN.test(auth)
  ) {
    return null;
  }

  return {
    endpoint,
    keys: { p256dh, auth },
  };
}

function isRealIsoDate(isoStr) {
  if (typeof isoStr !== "string") return false;
  const m = isoStr.match(ISO_DATE_PATTERN);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function validateDates(rawDates) {
  if (!Array.isArray(rawDates)) return null;
  if (rawDates.length > MAX_DATES_PER_SUBSCRIPTION) return null;

  const unique = new Set();
  for (const item of rawDates) {
    if (typeof item !== "string") return null;
    const trimmed = item.trim();
    if (!isRealIsoDate(trimmed)) return null;
    unique.add(trimmed);
  }
  return Array.from(unique).sort();
}

function sanitizeGenericMessage(rawMessage) {
  if (typeof rawMessage !== "string") return DEFAULT_GENERIC_MESSAGE;
  const trimmed = rawMessage.trim().replace(/\s+/g, " ");
  if (!trimmed) return DEFAULT_GENERIC_MESSAGE;
  return trimmed.slice(0, MAX_GENERIC_MESSAGE_LENGTH);
}

function getIstDateString(now = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(now);
}

function addDaysToIsoDate(isoDate, deltaDays) {
  const m = String(isoDate).match(ISO_DATE_PATTERN);
  if (!m) {
    throw new Error(`Invalid ISO date: ${isoDate}`);
  }
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
  const da = String(d.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${da}`;
}

function verifyCronAuth(req, secret) {
  if (typeof secret !== "string" || !secret) return false;
  const authHeader = req?.headers?.authorization || req?.headers?.Authorization;
  if (typeof authHeader !== "string" || !authHeader.startsWith("Bearer ")) {
    return false;
  }
  const supplied = authHeader.slice(7);
  const a = Buffer.from(supplied, "utf8");
  const b = Buffer.from(secret, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function checkUpstashRateLimit(
  redis,
  req,
  res,
  { keyPrefix = "push", maxRequests = 10, windowSeconds = 60, now = Date.now() } = {}
) {
  const ipHash = sha256Hex(getClientIp(req)).slice(0, 16);
  const bucket = Math.floor(now / (windowSeconds * 1000));
  const key = `rl:${keyPrefix}:${bucket}:${ipHash}`;

  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, windowSeconds + 5);
  }

  const remaining = Math.max(0, maxRequests - count);
  const windowEndSeconds = (bucket + 1) * windowSeconds;
  const retryAfter = Math.max(1, windowEndSeconds - Math.floor(now / 1000));

  if (res && typeof res.setHeader === "function") {
    res.setHeader("X-RateLimit-Limit", String(maxRequests));
    res.setHeader("X-RateLimit-Remaining", String(remaining));
    res.setHeader("X-RateLimit-Reset", String(windowEndSeconds));
  }

  if (count > maxRequests) {
    if (res && typeof res.setHeader === "function") {
      res.setHeader("Retry-After", String(retryAfter));
    }
    return { allowed: false, remaining: 0, retryAfter };
  }

  return { allowed: true, remaining, retryAfter: 0 };
}

async function syncSubscriptionDates(redis, subHash, nextDates) {
  const subDatesKey = `sub_dates:${subHash}`;
  const existingRaw = await redis.smembers(subDatesKey);
  const existing = Array.isArray(existingRaw) ? existingRaw : [];
  const nextSet = new Set(nextDates);

  // Remove stale date references
  for (const oldDate of existing) {
    if (!nextSet.has(oldDate)) {
      await redis.srem(`due:${oldDate}`, subHash);
    }
  }

  // Add new date references
  for (const dateStr of nextDates) {
    await redis.sadd(`due:${dateStr}`, subHash);
    await redis.expire(`due:${dateStr}`, DATE_KEY_TTL_SECONDS);
  }

  // Replace reverse index
  await redis.del(subDatesKey);
  if (nextDates.length > 0) {
    await redis.sadd(subDatesKey, ...nextDates);
    await redis.expire(subDatesKey, SUBSCRIPTION_TTL_SECONDS);
  }
}

async function deleteSubscriptionData(redis, subHash) {
  const subDatesKey = `sub_dates:${subHash}`;
  const existingRaw = await redis.smembers(subDatesKey);
  const existing = Array.isArray(existingRaw) ? existingRaw : [];

  for (const dateStr of existing) {
    await redis.srem(`due:${dateStr}`, subHash);
  }
  await redis.del(subDatesKey);
  await redis.del(`sub:${subHash}`);
}

module.exports = {
  DEFAULT_GENERIC_MESSAGE,
  MAX_GENERIC_MESSAGE_LENGTH,
  MAX_DATES_PER_SUBSCRIPTION,
  SUBSCRIPTION_TTL_SECONDS,
  DEDUPE_TTL_SECONDS,
  ALLOWED_PUSH_HOST_EXACT,
  ALLOWED_PUSH_HOST_SUFFIXES,
  setRedisClientForTest,
  initRedisClient,
  getRedisClient,
  validateUpstashConfig,
  validateVapidConfig,
  getRequestBody,
  hashEndpoint,
  isAllowedPushEndpoint,
  validateSubscription,
  isRealIsoDate,
  validateDates,
  sanitizeGenericMessage,
  getIstDateString,
  addDaysToIsoDate,
  verifyCronAuth,
  checkUpstashRateLimit,
  syncSubscriptionDates,
  deleteSubscriptionData,
};
