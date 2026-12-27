const MAX_LENGTH = 500;
const ALLOWED_TARGETS = ["en-IN", "hi-IN", "te-IN"];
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

  try {
    const response = await fetch(TRANSLATE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "api-subscription-key": apiKey,
      },
      body: JSON.stringify({
        input,
        source_language_code: "auto",
        target_language_code: targetLanguageCode,
        model: "mayura:v1",
      }),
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
    return res.status(200).json({ translated_text: translatedText });
  } catch {
    return res
      .status(502)
      .json({ error: "Failed to translate text. Please try again." });
  }
};
