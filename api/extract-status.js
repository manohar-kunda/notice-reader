const JOB_BASE_URL = "https://api.sarvam.ai/doc-ai/v1/job";
const JOB_ID_PATTERN = /^[a-zA-Z0-9_-]{1,128}$/;

const TERMINAL_SUCCESS_STATUSES = new Set(["completed", "partially_completed"]);
const TERMINAL_FAILURE_STATUSES = new Set(["failed", "rejected"]);

const ACTION_CARD_KEYS = [
  "sender",
  "what_it_is",
  "action_required",
  "deadline",
  "amount",
  "documents_needed",
  "asks_for_otp_pin_or_link_payment",
];

function normalizeValue(key, value) {
  if (value === undefined || value === null) {
    return null;
  }

  if (key === "asks_for_otp_pin_or_link_payment") {
    return typeof value === "boolean" ? value : null;
  }

  if (key === "documents_needed") {
    if (!Array.isArray(value)) {
      return null;
    }
    const items = value
      .filter((item) => typeof item === "string")
      .map((item) => item.trim())
      .filter(Boolean);
    return items.length ? items : null;
  }

  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? trimmed : null;
  }

  return value;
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

async function readJsonSafely(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed. Use GET." });
  }

  const apiKey = process.env.SARVAM_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server configuration is missing." });
  }

  const jobId =
    typeof req.query?.job_id === "string" ? req.query.job_id.trim() : "";

  if (!jobId || !JOB_ID_PATTERN.test(jobId)) {
    return res.status(400).json({ error: "Invalid or missing job_id parameter." });
  }

  const encodedId = encodeURIComponent(jobId);

  try {
    const statusResponse = await fetch(`${JOB_BASE_URL}/${encodedId}/status`, {
      method: "GET",
      headers: {
        "api-subscription-key": apiKey,
      },
    });

    const statusData = await readJsonSafely(statusResponse);
    if (!statusResponse.ok) {
      const status =
        statusResponse.status >= 400 && statusResponse.status < 600
          ? statusResponse.status
          : 500;
      const message =
        statusData?.error?.message ||
        statusData?.detail ||
        statusData?.message ||
        "Failed to check extraction job status.";
      return res.status(status).json({ error: message });
    }

    const jobStatus = statusData?.status || "unknown";
    res.setHeader("Cache-Control", "no-store");

    if (TERMINAL_FAILURE_STATUSES.has(jobStatus)) {
      return res.status(200).json({
        job_id: jobId,
        status: jobStatus,
        error:
          statusData?.error?.message ||
          `Extraction job ended with status: ${jobStatus}.`,
        raw_status: statusData,
      });
    }

    if (!TERMINAL_SUCCESS_STATUSES.has(jobStatus)) {
      return res.status(200).json({
        job_id: jobId,
        status: jobStatus,
        updated_at: statusData?.updated_at || null,
      });
    }

    const resultsResponse = await fetch(`${JOB_BASE_URL}/${encodedId}/results`, {
      method: "GET",
      headers: {
        "api-subscription-key": apiKey,
      },
    });

    const resultsData = await readJsonSafely(resultsResponse);
    if (!resultsResponse.ok) {
      const status =
        resultsResponse.status >= 400 && resultsResponse.status < 600
          ? resultsResponse.status
          : 500;
      const message =
        resultsData?.error?.message ||
        resultsData?.detail ||
        resultsData?.message ||
        "Failed to fetch extraction results.";
      return res.status(status).json({ error: message });
    }

    const actionCard = normalizeActionCard(resultsData?.result);

    return res.status(200).json({
      job_id: jobId,
      status: jobStatus,
      action_card: actionCard,
      raw_response: resultsData,
    });
  } catch {
    return res
      .status(502)
      .json({ error: "Failed to check extraction job status. Please try again." });
  }
};
