const { ALL_LANGUAGE_CODES } = require("../../public/languages.js");
const {
  SUBSCRIPTION_TTL_SECONDS,
  checkUpstashRateLimit,
  getRedisClient,
  getRequestBody,
  hashEndpoint,
  isAllowedPushEndpoint,
  sanitizeGenericMessage,
  syncSubscriptionDates,
  validateDates,
} = require("../_push-utils.js");

const RATE_LIMIT_MAX = 20;
const RATE_LIMIT_WINDOW_SECONDS = 60;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const redis = getRedisClient();
  if (!redis) {
    return res.status(503).json({
      error: "Deadline reminders are not configured on this server yet.",
    });
  }

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-sync",
      maxRequests: RATE_LIMIT_MAX,
      windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        error: "Too many sync requests. Please wait a minute and try again.",
      });
    }
  } catch {
    return res.status(502).json({ error: "Storage service unavailable. Please try again." });
  }

  const body = getRequestBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  const endpoint = typeof body.endpoint === "string" ? body.endpoint.trim() : "";
  if (!isAllowedPushEndpoint(endpoint)) {
    return res.status(400).json({
      error: "Invalid or unsupported push subscription endpoint.",
    });
  }

  const dates = validateDates(body.dates);
  if (dates === null) {
    return res.status(400).json({
      error: "Invalid dates list. Provide up to 100 YYYY-MM-DD dates.",
    });
  }

  const subHash = hashEndpoint(endpoint);
  const subKey = `sub:${subHash}`;

  try {
    const existingRaw = await redis.get(subKey);
    if (!existingRaw) {
      return res.status(404).json({
        error: "Subscription not found. Please turn reminders off and on again.",
      });
    }

    const existing =
      typeof existingRaw === "string" ? JSON.parse(existingRaw) : existingRaw;

    const updatedRecord = {
      subscription: existing.subscription,
      message:
        body.message !== undefined
          ? sanitizeGenericMessage(body.message)
          : existing.message,
      language_code:
        typeof body.language_code === "string" &&
        ALL_LANGUAGE_CODES.includes(body.language_code.trim())
          ? body.language_code.trim()
          : existing.language_code || "en-IN",
    };

    await redis.set(subKey, JSON.stringify(updatedRecord), {
      ex: SUBSCRIPTION_TTL_SECONDS,
    });
    await syncSubscriptionDates(redis, subHash, dates);

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      ok: true,
      date_count: dates.length,
    });
  } catch {
    return res.status(502).json({
      error: "Could not sync reminder dates. Please try again.",
    });
  }
};
