const { ALL_LANGUAGE_CODES } = require("../../public/languages.js");
const {
  SUBSCRIPTION_TTL_SECONDS,
  checkUpstashRateLimit,
  getRedisClient,
  getRequestBody,
  hashEndpoint,
  sanitizeGenericMessage,
  syncSubscriptionDates,
  validateDates,
  validateSubscription,
} = require("../_push-utils.js");

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_SECONDS = 60;

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const redis = getRedisClient();
  if (!redis || !process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return res.status(503).json({
      error: "Deadline reminders are not configured on this server yet.",
    });
  }

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-subscribe",
      maxRequests: RATE_LIMIT_MAX,
      windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        error: "Too many requests. Please wait a minute and try again.",
      });
    }
  } catch {
    return res.status(502).json({ error: "Storage service unavailable. Please try again." });
  }

  const body = getRequestBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  const subscription = validateSubscription(body.subscription);
  if (!subscription) {
    return res.status(400).json({
      error: "Invalid or unsupported push subscription endpoint.",
    });
  }

  const dates = body.dates === undefined ? [] : validateDates(body.dates);
  if (dates === null) {
    return res.status(400).json({
      error: "Invalid dates list. Provide up to 100 YYYY-MM-DD dates.",
    });
  }

  const rawLang = typeof body.language_code === "string" ? body.language_code.trim() : "";
  const languageCode = ALL_LANGUAGE_CODES.includes(rawLang) ? rawLang : "en-IN";
  const message = sanitizeGenericMessage(body.message);
  const subHash = hashEndpoint(subscription.endpoint);

  // Store ONLY the push subscription, generic message, language code, and due dates.
  const record = {
    subscription,
    message,
    language_code: languageCode,
  };

  try {
    await redis.set(`sub:${subHash}`, JSON.stringify(record), {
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
      error: "Could not save reminder subscription. Please try again.",
    });
  }
};
