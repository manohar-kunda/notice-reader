const { SarvamAIClient } = require("sarvamai");
const { TTS_LANGUAGE_CODES } = require("../public/languages.js");

const MAX_LENGTH = 2500;
const ALLOWED_LANGUAGES = TTS_LANGUAGE_CODES;

function getDefaultSpeaker(model) {
  return model === "bulbul:v3" ? "simran" : "simran_en_customer";
}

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

module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({ error: "Method not allowed. Use POST." });
  }

  const apiKey = process.env.SARVAM_API_KEY;
  const model = process.env.SARVAM_TTS_MODEL;

  if (!apiKey || !model) {
    return res.status(500).json({ error: "Server configuration is missing." });
  }

  const body = getRequestBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  const text = typeof body.text === "string" ? body.text.trim() : "";
  const languageCode = body.language_code;

  if (!text) {
    return res.status(400).json({ error: "Please enter some text to read." });
  }

  if (text.length > MAX_LENGTH) {
    return res
      .status(400)
      .json({ error: `Text must be ${MAX_LENGTH} characters or fewer.` });
  }

  if (typeof languageCode !== "string" || !ALLOWED_LANGUAGES.includes(languageCode)) {
    return res.status(400).json({
      error: `Unsupported language. Allowed: ${ALLOWED_LANGUAGES.join(", ")}.`,
    });
  }

  try {
    const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
    const response = await client.textToSpeech.convert({
      text,
      language_code: languageCode,
      model,
      speaker: getDefaultSpeaker(model),
    });

    const base64Audio = response?.audios?.[0];
    if (!base64Audio) {
      return res.status(502).json({ error: "No audio returned by TTS service." });
    }

    const audioBuffer = Buffer.from(base64Audio, "base64");
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(audioBuffer);
  } catch (error) {
    const status =
      error?.statusCode >= 400 && error?.statusCode < 600
        ? error.statusCode
        : 500;
    const message =
      error?.body?.error?.message || "Failed to generate speech. Please try again.";
    return res.status(status).json({ error: message });
  }
};
