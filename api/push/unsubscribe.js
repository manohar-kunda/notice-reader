const {
  checkUpstashRateLimit,
  deleteSubscriptionData,
  getRedisClient,
  getRequestBody,
  hashEndpoint,
  isAllowedPushEndpoint,
} = require("../_push-utils.js");

const RATE_LIMIT_MAX = 10;
const RATE_LIMIT_WINDOW_SECONDS = 60;

module.exports = async function handler(req, res) {
  if (req.method !== "DELETE" && req.method !== "POST") {
    res.setHeader("Allow", "DELETE, POST");
    return res.status(405).json({ error: "Method not allowed. Use DELETE or POST." });
  }

  const redis = getRedisClient();
  if (!redis) {
    return res.status(503).json({
      error: "Deadline reminders are not configured on this server yet.",
    });
  }

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-unsubscribe",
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
};
