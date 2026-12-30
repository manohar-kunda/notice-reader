const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const pushUtils = require("../api/_push-utils.js");
const pushHandler = require("../api/push.js");
const cronHandler = require("../api/cron/send-reminders.js");

function makeTestVapidKeys() {
  const ecdh = crypto.createECDH("prime256v1");
  ecdh.generateKeys();
  return {
    publicKey: ecdh.getPublicKey().toString("base64url"),
    privateKey: ecdh.getPrivateKey().toString("base64url"),
  };
}

const MAX_VERCEL_HOBBY_FUNCTIONS = 12;
const SERVERLESS_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".mts", ".cts"]);

function listServerlessFunctions(dir, baseDir = dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    // Vercel ignores files and directories starting with "_" or "."
    if (entry.name.startsWith("_") || entry.name.startsWith(".")) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listServerlessFunctions(full, baseDir));
    } else if (SERVERLESS_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(path.relative(baseDir, full).replace(/\\/g, "/"));
    }
  }
  return results.sort();
}

function createMockRedis() {
  const kv = new Map();
  const sets = new Map();
  return {
    kv,
    sets,
    async get(k) { return kv.has(k) ? kv.get(k) : null; },
    async set(k, v, opts) {
      if (opts && opts.nx && kv.has(k)) return null;
      kv.set(k, v);
      return "OK";
    },
    async del(k) { kv.delete(k); sets.delete(k); return 1; },
    async incr(k) {
      const next = Number(kv.get(k) || 0) + 1;
      kv.set(k, String(next));
      return next;
    },
    async expire() { return 1; },
    async sadd(k, ...members) {
      if (!sets.has(k)) sets.set(k, new Set());
      const s = sets.get(k);
      for (const m of members) s.add(m);
      return members.length;
    },
    async srem(k, ...members) {
      const s = sets.get(k);
      if (!s) return 0;
      for (const m of members) s.delete(m);
      return members.length;
    },
    async smembers(k) {
      return sets.has(k) ? Array.from(sets.get(k)) : [];
    },
  };
}

function makeRes() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: null,
    setHeader(k, v) { headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
  };
}

test("api/ stays within Vercel Hobby limit of 12 serverless functions", () => {
  const fns = listServerlessFunctions(path.join(__dirname, "..", "api"));
  assert.ok(
    fns.length <= MAX_VERCEL_HOBBY_FUNCTIONS,
    `Expected <= ${MAX_VERCEL_HOBBY_FUNCTIONS} functions, found ${fns.length}: ${fns.join(", ")}`
  );
  assert.equal(fns.includes("push.js"), true);
  assert.equal(fns.includes("cron/send-reminders.js"), true);
  assert.equal(fns.some((f) => f.startsWith("push/")), false);
});

test("vercel.json keeps push rewrites and daily cron schedule", () => {
  const vercel = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "vercel.json"), "utf8")
  );
  const rewriteMap = Object.fromEntries(
    (vercel.rewrites || []).map((r) => [r.source, r.destination])
  );
  assert.equal(rewriteMap["/api/push/config"], "/api/push?action=config");
  assert.equal(rewriteMap["/api/push/subscribe"], "/api/push?action=subscribe");
  assert.equal(rewriteMap["/api/push/sync-dates"], "/api/push?action=sync-dates");
  assert.equal(rewriteMap["/api/push/unsubscribe"], "/api/push?action=unsubscribe");
  assert.deepEqual(vercel.crons, [
    { path: "/api/cron/send-reminders", schedule: "30 3 * * *" },
  ]);
});

test("api/push.js dispatches all actions, enforces methods, host allowlist, rate limits, and deduped cron", async () => {
  const redis = createMockRedis();
  pushUtils.setRedisClientForTest(redis);

  const savedEnv = {
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    CRON_SECRET: process.env.CRON_SECRET,
  };
  const testKeys = makeTestVapidKeys();
  process.env.VAPID_PUBLIC_KEY = testKeys.publicKey;
  process.env.VAPID_PRIVATE_KEY = testKeys.privateKey;
  process.env.VAPID_SUBJECT = "mailto:test@example.com";
  process.env.CRON_SECRET = "cron-secret-test";

  const sent = [];
  cronHandler.setWebPushForTest({
    setVapidDetails() {},
    async sendNotification(sub, payload) {
      sent.push({ sub, payload: JSON.parse(payload) });
    },
  });

  try {
    // Unknown action -> 404
    let res = makeRes();
    await pushHandler({ method: "GET", query: { action: "nope" }, headers: {} }, res);
    assert.equal(res.statusCode, 404);

    // Method checks -> 405
    res = makeRes();
    await pushHandler({ method: "POST", query: { action: "config" }, headers: {} }, res);
    assert.equal(res.statusCode, 405);
    res = makeRes();
    await pushHandler({ method: "GET", query: { action: "subscribe" }, headers: {} }, res);
    assert.equal(res.statusCode, 405);
    res = makeRes();
    await pushHandler({ method: "GET", query: { action: "sync-dates" }, headers: {} }, res);
    assert.equal(res.statusCode, 405);
    res = makeRes();
    await pushHandler({ method: "GET", query: { action: "unsubscribe" }, headers: {} }, res);
    assert.equal(res.statusCode, 405);

    // Config via URL query fallback (no req.query)
    res = makeRes();
    await pushHandler({ method: "GET", url: "/api/push?action=config", headers: { "x-forwarded-for": "1.1.1.1" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.publicKey, testKeys.publicKey);

    const validSub = {
      endpoint: "https://fcm.googleapis.com/fcm/send/device-abc123",
      keys: { p256dh: "B".repeat(87), auth: "A".repeat(22) },
    };
    const todayIst = pushUtils.getIstDateString();
    const tomorrowIst = pushUtils.addDaysToIsoDate(todayIst, 1);

    // Disallowed host -> 400
    res = makeRes();
    await pushHandler({
      method: "POST",
      query: { action: "subscribe" },
      headers: { "x-forwarded-for": "1.1.1.2" },
      body: { subscription: { ...validSub, endpoint: "https://evil.example.com/x" }, dates: [todayIst] },
    }, res);
    assert.equal(res.statusCode, 400);

    // Subscribe -> 200
    res = makeRes();
    await pushHandler({
      method: "POST",
      query: { action: "subscribe" },
      headers: { "x-forwarded-for": "1.1.1.3" },
      body: { subscription: validSub, dates: [todayIst, tomorrowIst], message: "Generic reminder", language_code: "hi-IN" },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.date_count, 2);

    // Sync-dates -> 200
    res = makeRes();
    await pushHandler({
      method: "POST",
      query: { action: "sync-dates" },
      headers: { "x-forwarded-for": "1.1.1.4" },
      body: { endpoint: validSub.endpoint, dates: [todayIst, tomorrowIst] },
    }, res);
    assert.equal(res.statusCode, 200);

    // Cron sends both today & tomorrow once, skips duplicates on repeat run
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 2);
    assert.equal(res.body.skipped_duplicate, 0);

    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.sent, 0);
    assert.equal(res.body.skipped_duplicate, 2);

    // Unsubscribe (DELETE) -> 200, subsequent sync-dates -> 404
    res = makeRes();
    await pushHandler({
      method: "DELETE",
      query: { action: "unsubscribe" },
      headers: { "x-forwarded-for": "1.1.1.5" },
      body: { endpoint: validSub.endpoint },
    }, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.deleted, true);

    res = makeRes();
    await pushHandler({
      method: "POST",
      query: { action: "sync-dates" },
      headers: { "x-forwarded-for": "1.1.1.6" },
      body: { endpoint: validSub.endpoint, dates: [todayIst] },
    }, res);
    assert.equal(res.statusCode, 404);

    // Rate limit on subscribe -> 11th request returns 429
    for (let i = 0; i < 10; i++) {
      res = makeRes();
      await pushHandler({
        method: "POST",
        query: { action: "subscribe" },
        headers: { "x-forwarded-for": "9.9.9.9" },
        body: { subscription: validSub, dates: [] },
      }, res);
      assert.equal(res.statusCode, 200);
    }
    res = makeRes();
    await pushHandler({
      method: "POST",
      query: { action: "subscribe" },
      headers: { "x-forwarded-for": "9.9.9.9" },
      body: { subscription: validSub, dates: [] },
    }, res);
    assert.equal(res.statusCode, 429);
    assert.ok(res.headers["Retry-After"]);
  } finally {
    pushUtils.setRedisClientForTest(null);
    cronHandler.setWebPushForTest(null);
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("dynamic import loads ESM-only web-push without require()", async () => {
  const cronSrc = fs.readFileSync(
    path.join(__dirname, "..", "api", "cron", "send-reminders.js"),
    "utf8"
  );
  assert.equal(/require\(\s*["']web-push["']\s*\)/.test(cronSrc), false);

  cronHandler.setWebPushForTest(null);
  const sender = await cronHandler.getPushSenderForTest();
  assert.equal(typeof sender.setVapidDetails, "function");
  assert.equal(typeof sender.sendNotification, "function");
});

test("invalid Upstash and VAPID env vars return clear errors naming the variable, never its value", async () => {
  const validKeys = makeTestVapidKeys();
  const saved = {
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN,
    VAPID_PUBLIC_KEY: process.env.VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY: process.env.VAPID_PRIVATE_KEY,
    VAPID_SUBJECT: process.env.VAPID_SUBJECT,
    CRON_SECRET: process.env.CRON_SECRET,
  };

  pushUtils.setRedisClientForTest(null);
  try {
    process.env.CRON_SECRET = "cron-secret-test";

    // Invalid UPSTASH_REDIS_REST_URL (cron + push)
    const badUrl = "not-a-valid-secret-url-12345";
    process.env.UPSTASH_REDIS_REST_URL = badUrl;
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok-secret-999";
    process.env.VAPID_PUBLIC_KEY = validKeys.publicKey;
    process.env.VAPID_PRIVATE_KEY = validKeys.privateKey;
    process.env.VAPID_SUBJECT = "mailto:test@example.com";

    let res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "UPSTASH_REDIS_REST_URL");
    assert.match(res.body.error, /UPSTASH_REDIS_REST_URL/);
    assert.equal(JSON.stringify(res.body).includes(badUrl), false);

    res = makeRes();
    await pushHandler({ method: "GET", query: { action: "config" }, headers: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "UPSTASH_REDIS_REST_URL");
    assert.equal(JSON.stringify(res.body).includes(badUrl), false);

    res = makeRes();
    await pushHandler({ method: "POST", query: { action: "sync-dates" }, headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "UPSTASH_REDIS_REST_URL");
    assert.equal(JSON.stringify(res.body).includes(badUrl), false);

    // Invalid http:// Upstash URL rejected
    process.env.UPSTASH_REDIS_REST_URL = "http://insecure.upstash.io";
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "UPSTASH_REDIS_REST_URL");
    assert.equal(JSON.stringify(res.body).includes("insecure.upstash.io"), false);

    // Missing UPSTASH_REDIS_REST_TOKEN
    process.env.UPSTASH_REDIS_REST_URL = "https://example.upstash.io";
    process.env.UPSTASH_REDIS_REST_TOKEN = "";
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 503);
    assert.equal(res.body.variable, "UPSTASH_REDIS_REST_TOKEN");
    assert.match(res.body.error, /UPSTASH_REDIS_REST_TOKEN/);

    // Invalid VAPID_PUBLIC_KEY
    const badPub = "bad-public-key-secret-value";
    process.env.UPSTASH_REDIS_REST_TOKEN = "tok-secret-999";
    process.env.VAPID_PUBLIC_KEY = badPub;
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_PUBLIC_KEY");
    assert.equal(JSON.stringify(res.body).includes(badPub), false);

    res = makeRes();
    await pushHandler({ method: "GET", query: { action: "config" }, headers: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_PUBLIC_KEY");
    assert.equal(JSON.stringify(res.body).includes(badPub), false);

    // Invalid VAPID_PRIVATE_KEY
    const badPriv = "bad-private-key-secret-value";
    process.env.VAPID_PUBLIC_KEY = validKeys.publicKey;
    process.env.VAPID_PRIVATE_KEY = badPriv;
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_PRIVATE_KEY");
    assert.equal(JSON.stringify(res.body).includes(badPriv), false);

    res = makeRes();
    await pushHandler({ method: "POST", query: { action: "subscribe" }, headers: {}, body: {} }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_PRIVATE_KEY");
    assert.equal(JSON.stringify(res.body).includes(badPriv), false);

    // Invalid VAPID_SUBJECT
    const badSubj = "http://bad-subject-value.example";
    process.env.VAPID_PRIVATE_KEY = validKeys.privateKey;
    process.env.VAPID_SUBJECT = badSubj;
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_SUBJECT");
    assert.equal(JSON.stringify(res.body).includes(badSubj), false);

    // Thrown error from setVapidDetails is caught and never leaks raw message/value
    process.env.VAPID_SUBJECT = "mailto:test@example.com";
    cronHandler.setWebPushForTest({
      setVapidDetails() {
        throw new Error("Bad subject: SUPER_SECRET_VALUE_XYZ");
      },
      async sendNotification() {},
    });
    res = makeRes();
    await cronHandler({ method: "GET", headers: { authorization: "Bearer cron-secret-test" } }, res);
    assert.equal(res.statusCode, 500);
    assert.equal(res.body.variable, "VAPID_SUBJECT");
    assert.equal(JSON.stringify(res.body).includes("SUPER_SECRET_VALUE_XYZ"), false);
  } finally {
    pushUtils.setRedisClientForTest(null);
    cronHandler.setWebPushForTest(null);
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
