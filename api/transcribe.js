const { ALL_LANGUAGE_CODES } = require("../public/languages.js");
const { checkRateLimit } = require("./_rate-limit.js");

const STT_URL = "https://api.sarvam.ai/speech-to-text";
const STT_MODEL = "saaras:v3";
const MAX_AUDIO_BYTES = 2.5 * 1024 * 1024; // 2.5 MB raw audio (~3.33 MB base64, under Vercel 4.5 MB limit)
const MAX_DURATION_SECONDS = 26; // 25s recording cap + 1s timer jitter tolerance
const RATE_LIMIT_MAX_REQUESTS = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;

const ALLOWED_AUDIO_TYPES = {
  "audio/webm": { ext: "webm", mime: "audio/webm" },
  "audio/ogg": { ext: "ogg", mime: "audio/ogg" },
  "audio/mp4": { ext: "m4a", mime: "audio/mp4" },
  "audio/m4a": { ext: "m4a", mime: "audio/mp4" },
  "audio/x-m4a": { ext: "m4a", mime: "audio/mp4" },
  "audio/wav": { ext: "wav", mime: "audio/wav" },
  "audio/x-wav": { ext: "wav", mime: "audio/wav" },
  "audio/mpeg": { ext: "mp3", mime: "audio/mpeg" },
  "audio/mp3": { ext: "mp3", mime: "audio/mpeg" },
  "audio/aac": { ext: "aac", mime: "audio/aac" },
  "audio/flac": { ext: "flac", mime: "audio/flac" },
};

const ALLOWED_LANGUAGES = ["unknown", ...ALL_LANGUAGE_CODES];

function getRequestBody(req) {
  if (!req.body) {
    return null;
  }
  if (typeof req.body === "string") {
    try {
      return JSON.parse(req.body);
    } catch {
      return null;
    }
  }
  return typeof req.body === "object" ? req.body : null;
}

function normalizeAudioMimeType(rawMime) {
  if (typeof rawMime !== "string") return "";
  return rawMime.split(";")[0].trim().toLowerCase();
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const rateLimit = checkRateLimit(req, res, {
    keyPrefix: "transcribe",
    maxRequests: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!rateLimit.allowed) {
    return res.status(429).json({
      error: "Too many voice requests. Please wait a minute and try again.",
    });
  }

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server configuration is missing." });
  }

  const body = getRequestBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  const baseMime = normalizeAudioMimeType(body.mime_type);
  const typeInfo = Object.hasOwn(ALLOWED_AUDIO_TYPES, baseMime)
    ? ALLOWED_AUDIO_TYPES[baseMime]
    : null;
  if (!typeInfo) {
    return res.status(400).json({
      error: "Unsupported audio format.",
    });
  }

  if (body.duration_seconds !== undefined && body.duration_seconds !== null) {
    const duration = Number(body.duration_seconds);
    if (!Number.isFinite(duration) || duration <= 0 || duration > MAX_DURATION_SECONDS) {
      return res.status(400).json({
        error: "Recording must be 25 seconds or shorter.",
      });
    }
  }

  const rawBase64 = typeof body.audio_base64 === "string" ? body.audio_base64.trim() : "";
  if (!rawBase64) {
    return res.status(400).json({ error: "No audio recording received." });
  }

  const base64Data = rawBase64.includes(",")
    ? rawBase64.slice(rawBase64.indexOf(",") + 1)
    : rawBase64;

  const audioBuffer = Buffer.from(base64Data, "base64");
  if (!audioBuffer.length) {
    return res.status(400).json({ error: "Uploaded audio data is empty or invalid." });
  }

  if (audioBuffer.length > MAX_AUDIO_BYTES) {
    return res.status(413).json({
      error: "Audio recording is too large. Please keep it under 25 seconds.",
    });
  }

  const rawLanguage =
    typeof body.language_code === "string" ? body.language_code.trim() : "";
  const languageCode = ALLOWED_LANGUAGES.includes(rawLanguage)
    ? rawLanguage
    : "unknown";

  try {
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: typeInfo.mime });
    formData.append("file", blob, `question.${typeInfo.ext}`);
    formData.append("model", STT_MODEL);
    formData.append("mode", "transcribe");
    formData.append("language_code", languageCode);

    const response = await fetch(STT_URL, {
      method: "POST",
      headers: {
        "api-subscription-key": apiKey,
      },
      body: formData,
    });

    let data = null;
    try {
      data = await response.json();
    } catch {
      data = null;
    }

    if (!response.ok) {
      const status =
        response.status >= 400 && response.status < 600 ? response.status : 500;
      const message =
        data?.error?.message ||
        data?.detail ||
        data?.message ||
        "Failed to transcribe audio. Please try again.";
      return res.status(status).json({ error: message });
    }

    const transcript =
      typeof data?.transcript === "string" ? data.transcript.trim() : "";
    if (!transcript) {
      return res.status(400).json({
        error: "Could not hear a clear question. Please try again or type your question.",
      });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      transcript,
      language_code: data?.language_code || languageCode,
      model: STT_MODEL,
    });
  } catch {
    return res
      .status(502)
      .json({ error: "Failed to transcribe audio. Please try again." });
  }
};
