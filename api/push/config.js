const { checkUpstashRateLimit, getRedisClient } = require("../_push-utils.js");

const RATE_LIMIT_MAX = 30;
const RATE_LIMIT_WINDOW_SECONDS = 60;

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const redis = getRedisClient();
  if (!publicKey || !redis) {
    return res.status(503).json({
      error: "Deadline reminders are not configured on this server yet.",
      enabled: false,
    });
  }

  try {
    const rl = await checkUpstashRateLimit(redis, req, res, {
      keyPrefix: "push-config",
      maxRequests: RATE_LIMIT_MAX,
      windowSeconds: RATE_LIMIT_WINDOW_SECONDS,
    });
    if (!rl.allowed) {
      return res.status(429).json({
        error: "Too many requests. Please wait a minute and try again.",
      });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ publicKey, enabled: true });
  } catch {
    return res.status(500).json({
      error: "Could not load reminder settings. Please try again.",
    });
  }
};
