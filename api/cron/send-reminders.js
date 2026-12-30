const {
  DEDUPE_TTL_SECONDS,
  DEFAULT_GENERIC_MESSAGE,
  addDaysToIsoDate,
  deleteSubscriptionData,
  getIstDateString,
  initRedisClient,
  isAllowedPushEndpoint,
  validateVapidConfig,
  verifyCronAuth,
} = require("../_push-utils.js");

let testWebPushOverride = null;
let webPushModulePromise = null;

function setWebPushForTest(mock) {
  testWebPushOverride = mock;
}

// web-push 4.0.0 is ESM-only; load it with dynamic import() so this CommonJS
// serverless function works across all Vercel Node versions without ERR_REQUIRE_ESM.
async function getPushSender() {
  if (testWebPushOverride) return testWebPushOverride;
  if (!webPushModulePromise) {
    webPushModulePromise = import("web-push").then((mod) => ({
      setVapidDetails: mod.setVapidDetails || mod.default?.setVapidDetails,
      sendNotification: mod.sendNotification || mod.default?.sendNotification,
    }));
  }
  return webPushModulePromise;
}

function classifyVapidErrorVariable(err) {
  const msg = String(err?.message || "").toLowerCase();
  if (msg.includes("subject")) return "VAPID_SUBJECT";
  if (msg.includes("public")) return "VAPID_PUBLIC_KEY";
  if (msg.includes("private")) return "VAPID_PRIVATE_KEY";
  return "VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY / VAPID_SUBJECT";
}

async function processDueDate(redis, sender, { dateStr, kind, stats }) {
  const membersRaw = await redis.smembers(`due:${dateStr}`);
  const subHashes = Array.isArray(membersRaw) ? membersRaw : [];

  for (const subHash of subHashes) {
    // Atomic idempotency guard: prevent duplicate sends for the same device, date, and reminder kind.
    const dedupeKey = `sent:${kind}:${dateStr}:${subHash}`;
    const lockResult = await redis.set(dedupeKey, "1", {
      nx: true,
      ex: DEDUPE_TTL_SECONDS,
    });
    if (lockResult !== "OK") {
      stats.skipped_duplicate += 1;
      continue;
    }

    const rawRecord = await redis.get(`sub:${subHash}`);
    if (!rawRecord) {
      await redis.srem(`due:${dateStr}`, subHash);
      await redis.del(dedupeKey);
      stats.removed_expired += 1;
      continue;
    }

    let record;
    try {
      record = typeof rawRecord === "string" ? JSON.parse(rawRecord) : rawRecord;
    } catch {
      await deleteSubscriptionData(redis, subHash);
      stats.removed_expired += 1;
      continue;
    }

    const sub = record?.subscription;
    if (!sub || !isAllowedPushEndpoint(sub.endpoint)) {
      await deleteSubscriptionData(redis, subHash);
      stats.removed_expired += 1;
      continue;
    }

    const payload = JSON.stringify({
      title: "Notice Reader",
      body:
        typeof record.message === "string" && record.message.trim()
          ? record.message.trim()
          : DEFAULT_GENERIC_MESSAGE,
      url: "/",
      kind,
      date: dateStr,
    });

    try {
      await sender.sendNotification(sub, payload);
      stats.sent += 1;
    } catch (error) {
      const statusCode = error?.statusCode;
      if (statusCode === 404 || statusCode === 410) {
        await deleteSubscriptionData(redis, subHash);
        stats.removed_expired += 1;
      } else {
        // Release dedupe lock on transient failure so a retry can deliver it.
        await redis.del(dedupeKey);
        stats.failed += 1;
      }
    }
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  if (!verifyCronAuth(req, process.env.CRON_SECRET)) {
    return res.status(401).json({ error: "Unauthorized." });
  }

  let redis;
  let sender;
  try {
    const redisCheck = initRedisClient();
    if (!redisCheck.ok) {
      return res.status(redisCheck.status || 500).json({
        error: redisCheck.error,
        variable: redisCheck.variable,
      });
    }
    redis = redisCheck.redis;

    const vapidCheck = validateVapidConfig({
      requirePrivate: true,
      requireSubject: true,
    });
    if (!vapidCheck.ok) {
      return res.status(vapidCheck.status || 500).json({
        error: vapidCheck.error,
        variable: vapidCheck.variable,
      });
    }

    try {
      sender = await getPushSender();
    } catch {
      return res.status(500).json({
        error: "Failed to load push notification library.",
      });
    }

    try {
      if (typeof sender.setVapidDetails === "function") {
        sender.setVapidDetails(
          vapidCheck.subject,
          vapidCheck.publicKey,
          vapidCheck.privateKey
        );
      }
    } catch (err) {
      // Never echo err.message since web-push may embed the invalid value inside it.
      const variable = classifyVapidErrorVariable(err);
      return res.status(500).json({
        error: `Invalid ${variable} configuration.`,
        variable,
      });
    }
  } catch {
    return res.status(500).json({
      error: "Invalid notification server configuration.",
    });
  }

  const todayIst = getIstDateString();
  const tomorrowIst = addDaysToIsoDate(todayIst, 1);
  const yesterdayIst = addDaysToIsoDate(todayIst, -1);

  const stats = {
    sent: 0,
    skipped_duplicate: 0,
    removed_expired: 0,
    failed: 0,
  };

  try {
    // Remind on the due date AND one day before in Asia/Kolkata time.
    await processDueDate(redis, sender, { dateStr: todayIst, kind: "today", stats });
    await processDueDate(redis, sender, { dateStr: tomorrowIst, kind: "tomorrow", stats });

    // Clean up yesterday's date index to keep storage minimal.
    await redis.del(`due:${yesterdayIst}`);

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      ok: true,
      timezone: "Asia/Kolkata",
      today_ist: todayIst,
      tomorrow_ist: tomorrowIst,
      ...stats,
    });
  } catch {
    return res.status(502).json({
      error: "Failed to run deadline reminder job.",
    });
  }
};

module.exports.setWebPushForTest = setWebPushForTest;
module.exports.getPushSenderForTest = getPushSender;
