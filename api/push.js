const { ALL_LANGUAGE_CODES } = require("../public/languages.js");
const {
  SUBSCRIPTION_TTL_SECONDS,
  checkUpstashRateLimit,
  deleteSubscriptionData,
  getRequestBody,
  hashEndpoint,
  initRedisClient,
  isAllowedPushEndpoint,
  sanitizeGenericMessage,
  syncSubscriptionDates,
  validateDates,
  validateSubscription,
  validateVapidConfig,
} = require("./_push-utils.js");

const RATE_LIMIT_WINDOW_SECONDS = 60;

function resolveAction(req) {
  if (typeof req?.query?.action === "string" && req.query.action.trim()) {
    return req.query.action.trim();
  }
  if (typeof req?.url === "string" && req.url.includes("?")) {
    try {
      const parsed = new URL(req.url, "http://localhost");
      const action = parsed.searchParams.get("action");
      return action ? action.trim() : "";
    } catch {
      return "";
    }
  }
  return "";
}

async function handleConfig(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  let vapidCheck;
  let redisCheck;
  try {
    vapidCheck = validateVapidConfig({ requirePrivate: false, requireSubject: false });
    if (!vapidCheck.ok) {
      return res.status(vapidCheck.status || 500).json({
        error: vapidCheck.error,
        variable: vapidCheck.variable,
        enabled: false,
      });
    }
    redisCheck = initRedisClient();
    if (!redisCheck.ok) {
      return res.status(redisCheck.status || 500).json({
        error: redisCheck.error,
        variable: redisCheck.variable,
        enabled: false,
      });
    }
  } catch {
    return res.status(500).json({
      error: "Invalid reminder server configuration.",
      enabled: false,
    });
  }

  const redis = redisCheck.redis;

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-config",
      maxRequests: 30,
      windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        error: "Too many requests. Please wait a minute and try again.",
      });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ publicKey: vapidCheck.publicKey, enabled: true });
  } catch {
    return res.status(500).json({
      error: "Could not load reminder settings. Please try again.",
    });
  }
}

async function handleSubscribe(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  let vapidCheck;
  let redisCheck;
  try {
    vapidCheck = validateVapidConfig({ requirePrivate: true, requireSubject: false });
    if (!vapidCheck.ok) {
      return res.status(vapidCheck.status || 500).json({
        error: vapidCheck.error,
        variable: vapidCheck.variable,
      });
    }
    redisCheck = initRedisClient();
    if (!redisCheck.ok) {
      return res.status(redisCheck.status || 500).json({
        error: redisCheck.error,
        variable: redisCheck.variable,
      });
    }
  } catch {
    return res.status(500).json({
      error: "Invalid reminder server configuration.",
    });
  }

  const redis = redisCheck.redis;

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-subscribe",
      maxRequests: 10,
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
}

async function handleSyncDates(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  let redisCheck;
  try {
    redisCheck = initRedisClient();
    if (!redisCheck.ok) {
      return res.status(redisCheck.status || 500).json({
        error: redisCheck.error,
        variable: redisCheck.variable,
      });
    }
  } catch {
    return res.status(500).json({
      error: "Invalid UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN configuration.",
    });
  }

  const redis = redisCheck.redis;

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-sync",
      maxRequests: 20,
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
}

async function handleUnsubscribe(req, res) {
  if (req.method !== "DELETE" && req.method !== "POST") {
    res.setHeader("Allow", "DELETE, POST");
    return res.status(405).json({ error: "Method not allowed. Use DELETE or POST." });
  }

  let redisCheck;
  try {
    redisCheck = initRedisClient();
    if (!redisCheck.ok) {
      return res.status(redisCheck.status || 500).json({
        error: redisCheck.error,
        variable: redisCheck.variable,
      });
    }
  } catch {
    return res.status(500).json({
      error: "Invalid UPSTASH_REDIS_REST_URL or UPSTASH_REDIS_REST_TOKEN configuration.",
    });
  }

  const redis = redisCheck.redis;

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-unsubscribe",
      maxRequests: 10,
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
  const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
  if (!isAllowedPushEndpoint(endpoint)) {
    return res.status(400).json({
      error: "Invalid or unsupported push subscription endpoint.",
    });
  }

  const subHash = hashEndpoint(endpoint);

  try {
    await deleteSubscriptionData(redis, subHash);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ ok: true, deleted: true });
  } catch {
    return res.status(502).json({
      error: "Could not delete reminder data. Please try again.",
    });
  }
}

const ACTION_HANDLERS = {
  config: handleConfig,
  subscribe: handleSubscribe,
  "sync-dates": handleSyncDates,
  unsubscribe: handleUnsubscribe,
};

module.exports = async function handler(req, res) {
  const action = resolveAction(req);
  const fn = Object.hasOwn(ACTION_HANDLERS, action) ? ACTION_HANDLERS[action] : null;
  if (!fn) {
    return res.status(404).json({ error: "Unknown push action." });
  }
  return fn(req, res);
};
