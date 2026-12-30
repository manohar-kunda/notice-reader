const { ALL_LANGUAGE_CODES } = require("../public/languages.js");
const { checkRateLimit } = require("./_rate-limit.js");
const {
  MAX_PDF_PAGES,
  matchesMimeSignature,
  countPdfPages,
} = require("./_pdf-utils.js");

const EXTRACT_URL = "https://api.sarvam.ai/doc-ai/v1/job/extract";
const MAX_FILE_BYTES = 3 * 1024 * 1024; // 3 MB
const RATE_LIMIT_MAX_REQUESTS = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const ALLOWED_MIME_TYPES = {
  "image/jpeg": "notice.jpg",
  "image/png": "notice.png",
  "application/pdf": "notice.pdf",
};
const ALLOWED_LANGUAGES = ["indic", ...ALL_LANGUAGE_CODES];

const ACTION_CARD_SCHEMA = {
  type: "object",
  properties: {
    sender: {
      type: "string",
      description:
        "Name of the organization, bank, government office, utility, or person who sent the notice. Return null if not explicitly printed; never guess.",
    },
    what_it_is: {
      type: "string",
      description:
        "Short plain-language description of what this notice or document is (for example: electricity bill, bank alert, summons, KYC update). Return null if unclear; never guess.",
    },
    action_required: {
      type: "string",
      description:
        "What the recipient is asked to do, if explicitly stated. Return null if no action is stated or it is unclear; never guess.",
    },
    deadline: {
      type: "string",
      description:
        "Due date or deadline exactly as printed on the notice. Return null if no deadline is explicitly printed; never guess.",
    },
    amount: {
      type: "string",
      description:
        "Amount to pay or mentioned as due, including currency symbol if printed. Return null if no amount is explicitly stated; never guess.",
    },
    documents_needed: {
      type: "array",
      items: { type: "string" },
      description:
        "List of specific documents the recipient is asked to bring, upload, or submit. Return null if no documents are explicitly requested; never guess.",
    },
    asks_for_otp_pin_or_link_payment: {
      type: "boolean",
      description:
        "True if the notice explicitly asks the recipient to share an OTP, PIN, or password, or to pay by clicking a link or scanning a QR code. False if it clearly does not. Return null if it cannot be determined from the document; never guess.",
    },
  },
};

const ACTION_CARD_INSTRUCTIONS = [
  "Extract only information explicitly printed in the document.",
  "Unknown, missing, unreadable, or ambiguous values must be null. Never guess or infer.",
  "Keep dates and amounts faithful to what is printed.",
  "For asks_for_otp_pin_or_link_payment, set true only if the document explicitly asks for an OTP, PIN, password, or payment via a link or QR code.",
].join(" ");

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

  const rateLimit = checkRateLimit(req, res, {
    keyPrefix: "extract-start",
    maxRequests: RATE_LIMIT_MAX_REQUESTS,
    windowMs: RATE_LIMIT_WINDOW_MS,
  });
  if (!rateLimit.allowed) {
    return res.status(429).json({
      error: "Too many upload requests. Please wait a minute and try again.",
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

  const mimeType = typeof body.mime_type === "string" ? body.mime_type.trim() : "";
  if (!Object.hasOwn(ALLOWED_MIME_TYPES, mimeType)) {
    return res.status(400).json({
      error: "Unsupported file type. Please upload a JPG, PNG, or PDF file.",
    });
  }

  const rawBase64 =
    typeof body.file_base64 === "string"
      ? body.file_base64.trim()
      : typeof body.image_base64 === "string"
        ? body.image_base64.trim()
        : "";
  if (!rawBase64) {
    return res.status(400).json({ error: "Please upload a JPG, PNG, or PDF file." });
  }

  // Strip optional data URL prefix if sent.
  const base64Data = rawBase64.includes(",")
    ? rawBase64.slice(rawBase64.indexOf(",") + 1)
    : rawBase64;

  const fileBuffer = Buffer.from(base64Data, "base64");
  if (!fileBuffer.length) {
    return res.status(400).json({ error: "Uploaded file data is empty or invalid." });
  }

  if (fileBuffer.length > MAX_FILE_BYTES) {
    return res.status(413).json({
      error:
        mimeType === "application/pdf"
          ? "PDF must be 3 MB or smaller. Please upload a smaller PDF."
          : "Compressed image must be 3 MB or smaller.",
    });
  }

  if (!matchesMimeSignature(fileBuffer, mimeType)) {
    return res.status(400).json({
      error:
        mimeType === "application/pdf"
          ? "Uploaded file is not a valid PDF."
          : "Uploaded file does not match the selected image type.",
    });
  }

  if (mimeType === "application/pdf") {
    const pageCount = countPdfPages(fileBuffer);
    if (pageCount !== null && pageCount > MAX_PDF_PAGES) {
      return res.status(400).json({
        error: `PDF exceeds the ${MAX_PDF_PAGES}-page limit (found ${pageCount} pages). Please split the PDF and try again.`,
      });
    }
  }

  const language =
    typeof body.language === "string" && ALLOWED_LANGUAGES.includes(body.language.trim())
      ? body.language.trim()
      : "en-IN";

  try {
    const formData = new FormData();
    const blob = new Blob([fileBuffer], { type: mimeType });
    formData.append("file", blob, ALLOWED_MIME_TYPES[mimeType]);
    formData.append("schema", JSON.stringify(ACTION_CARD_SCHEMA));
    formData.append("instructions", ACTION_CARD_INSTRUCTIONS);
    formData.append("output_format", "json");
    formData.append("mode", "basic");
    formData.append("auto_orient", "true");
    formData.append("language", language);

    const response = await fetch(EXTRACT_URL, {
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
        "Failed to start Document AI Extract job.";
      return res.status(status).json({ error: message });
    }

    if (!data?.job_id) {
      return res
        .status(502)
        .json({ error: "No job_id returned by Document AI Extract service." });
    }

    res.setHeader("Cache-Control", "no-store");
    return res.status(202).json({
      job_id: data.job_id,
      status: data.status || "pending",
      run_id: data.run_id || null,
    });
  } catch {
    return res
      .status(502)
      .json({ error: "Failed to start Document AI Extract job. Please try again." });
  }
};
