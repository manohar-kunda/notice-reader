const {
  ALL_LANGUAGE_CODES,
  isValidLanguageCode,
  getTranslateModel,
} = require("../public/languages.js");

const MAX_LENGTH = 500;
const ALLOWED_TARGETS = ALL_LANGUAGE_CODES;
const TRANSLATE_URL = "https://api.sarvam.ai/translate";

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
  if (!apiKey) {
    return res.status(500).json({ error: "Server configuration is missing." });
  }

  const body = getRequestBody(req);
  if (!body) {
    return res.status(400).json({ error: "Invalid JSON body." });
  }

  const input = typeof body.input === "string" ? body.input.trim() : "";
  const targetLanguageCode = body.target_language_code;
  const rawSourceCode =
    typeof body.source_language_code === "string" ? body.source_language_code.trim() : "";

  if (!input) {
    return res.status(400).json({ error: "Please enter some text to translate." });
  }

  if (input.length > MAX_LENGTH) {
    return res
      .status(400)
      .json({ error: `Text must be ${MAX_LENGTH} characters or fewer.` });
  }

  if (
    typeof targetLanguageCode !== "string" ||
    !ALLOWED_TARGETS.includes(targetLanguageCode)
  ) {
    return res.status(400).json({
      error: `Unsupported target language. Allowed: ${ALLOWED_TARGETS.join(", ")}.`,
    });
  }

  const normalizedSource =
    rawSourceCode === "indic" || rawSourceCode === "" ? "auto" : rawSourceCode;

  if (normalizedSource !== "auto" && !isValidLanguageCode(normalizedSource)) {
    return res.status(400).json({
      error: `Unsupported source language. Allowed: auto, ${ALLOWED_TARGETS.join(", ")}.`,
    });
  }

  if (normalizedSource !== "auto" && normalizedSource === targetLanguageCode) {
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      translated_text: input,
      model: null,
      skipped: true,
    });
  }

  const model = getTranslateModel(normalizedSource, targetLanguageCode);
  // sarvam-translate:v1 requires an explicit source_language_code (not "auto").
  const sourceLanguageCode =
    model === "sarvam-translate:v1" && normalizedSource === "auto"
      ? "en-IN"
      : normalizedSource;

  const payload = {
    input,
    source_language_code: sourceLanguageCode,
    target_language_code: targetLanguageCode,
    model,
  };
  if (model === "sarvam-translate:v1") {
    payload.mode = "formal";
  }

  try {
    const response = await fetch(TRANSLATE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify(payload),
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
        data?.message ||
        "Failed to translate text. Please try again.";
      return res.status(status).json({ error: message });
    }

    const translatedText =
      typeof data?.translated_text === "string"
        ? data.translated_text.trim()
        : "";
    if (!translatedText) {
      return res
        .status(502)
        .json({ error: "No translated text returned by translation service." });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ translated_text: translatedText, model });
  } catch {
    return res
      .status(502)
      .json({ error: "Failed to translate text. Please try again." });
  }
};
