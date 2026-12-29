const { SarvamAIClient } = require("sarvamai");

const MAX_TEXT_LENGTH = 4000;
const DEFAULT_CHAT_MODEL = "sarvam-105b";

const ACTION_CARD_KEYS = [
  "sender",
  "what_it_is",
  "action_required",
  "deadline",
  "amount",
  "documents_needed",
  "asks_for_otp_pin_or_link_payment",
];

const SYSTEM_PROMPT = [
  "You extract structured action cards from pasted notices, bills, alerts, SMS messages, emails, or official letters.",
  "Return ONLY a valid JSON object with exactly these keys:",
  "- sender: string or null (organization, bank, government office, utility, or person who sent the notice)",
  "- what_it_is: string or null (short plain-language description of what this notice is)",
  "- action_required: string or null (what the recipient is asked to do)",
  "- deadline: string or null (due date or deadline faithfully transcribed in English)",
  "- amount: string or null (amount to pay or mentioned as due, including currency if written)",
  "- documents_needed: array of strings, or null (specific documents to bring, carry, upload, or submit)",
  "- asks_for_otp_pin_or_link_payment: boolean or null (true ONLY if it explicitly asks for an OTP, PIN, password, or payment via a link/QR code; false if clearly not; null if unclear)",
  "Rules:",
  "1. Extract only information explicitly stated in the text.",
  "2. Unknown, missing, or ambiguous values must be null. Never guess or infer.",
  "3. Keep dates and amounts faithful to the original text.",
  "4. Return all extracted text values in clear English, even if the pasted notice is in another language. Keep proper nouns, numbers, dates, and currency amounts accurate.",
  "5. Output raw JSON only, with no markdown fences or extra commentary.",
].join("\n");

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

function normalizeValue(key, value) {
  if (value === undefined || value === null) {
    return null;
  }

  if (key === "asks_for_otp_pin_or_link_payment") {
    return typeof value === "boolean" ? value : null;
  }

  if (key === "documents_needed") {
    if (Array.isArray(value)) {
      const items = value
        .filter((item) => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean);
      return items.length ? items : null;
    }
    if (typeof value === "string") {
      const trimmed = value.trim();
      return trimmed ? [trimmed] : null;
    }
    return null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed || trimmed.toLowerCase() === "null" || trimmed.toLowerCase() === "none") {
      return null;
    }
    return trimmed;
  }

  return null;
}

function normalizeActionCard(rawResult) {
  const source =
    rawResult && typeof rawResult === "object" && !Array.isArray(rawResult)
      ? rawResult
      : {};
  const card = {};
  for (const key of ACTION_CARD_KEYS) {
    card[key] = normalizeValue(key, source[key]);
  }
  return card;
}

function parseJsonFromContent(content) {
  if (typeof content !== "string") {
    return null;
  }
  const trimmed = content.trim();
  if (!trimmed) {
    return null;
  }

  // Strip optional markdown code fences
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenceMatch ? fenceMatch[1].trim() : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Fallback: find the outermost JSON object
    const start = candidate.indexOf("{");
    const end = candidate.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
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

  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) {
    return res.status(400).json({ error: "Please paste some notice text to analyze." });
  }

  if (text.length > MAX_TEXT_LENGTH) {
    return res
      .status(400)
      .json({ error: `Text must be ${MAX_TEXT_LENGTH} characters or fewer.` });
  }

  const model = process.env.SARVAM_CHAT_MODEL || DEFAULT_CHAT_MODEL;

  try {
    const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
    const response = await client.chat.completions({
      model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content: text },
      ],
      temperature: 0.1,
      reasoning_effort: null,
      max_tokens: 700,
      response_format: { type: "json_object" },
    });

    const content = response?.choices?.[0]?.message?.content;
    const parsed = parseJsonFromContent(content);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return res.status(502).json({
        error: "Could not parse a structured action card from the notice text. Please try again.",
      });
    }

    const actionCard = normalizeActionCard(parsed);

    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({
      action_card: actionCard,
      source_language: "en-IN",
      model,
    });
  } catch (error) {
    const status =
      error?.statusCode >= 400 && error?.statusCode < 600
        ? error.statusCode
        : 502;
    const message =
      error?.body?.error?.message ||
      error?.message ||
      "Failed to analyze notice text. Please try again.";
    return res.status(status).json({ error: message });
  }
};
