import {
  TRANSLATE_CHUNK_LIMIT,
  TRANSLATE_MAX_CONCURRENCY,
  TRANSLATE_MAX_RETRIES,
  TRANSLATE_RETRY_DELAYS_MS,
} from "../utils/constants.js";
import {
  createRequestLimiter,
  isRetryableStatus,
  shouldSkipTranslation,
  sleep,
  splitIntoChunks,
} from "../utils/translateHelpers.js";

const translateLimiter = createRequestLimiter(TRANSLATE_MAX_CONCURRENCY);

async function parseJsonSafely(response) {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

export async function startExtractJob({ fileBase64, mimeType, language }, signal) {
  const response = await fetch("/api/extract-start", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      file_base64: fileBase64,
      mime_type: mimeType,
      language,
    }),
    signal,
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to start extraction job.");
  }
  if (!data?.job_id) {
    throw new Error("No job_id returned by extraction service.");
  }
  return data;
}

export async function getExtractStatus(jobId, signal) {
  const response = await fetch(
    `/api/extract-status?job_id=${encodeURIComponent(jobId)}`,
    { signal }
  );
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to check extraction status.");
  }
  return data;
}

export async function extractFromText(text) {
  const response = await fetch("/api/extract-text", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to analyze notice text. Please try again.");
  }
  return data;
}

async function fetchTranslateChunk(chunk, sourceLang, targetLang, signal) {
  let lastError = null;

  for (let attempt = 0; attempt <= TRANSLATE_MAX_RETRIES; attempt += 1) {
    if (signal && signal.aborted) {
      throw new DOMException("Aborted", "AbortError");
    }

    let response;
    try {
      response = await translateLimiter(
        () =>
          fetch("/api/translate", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              input: chunk,
              source_language_code: sourceLang,
              target_language_code: targetLang,
            }),
            signal,
          }),
        signal
      );
    } catch (error) {
      if (error?.name === "AbortError" || (signal && signal.aborted)) {
        throw new DOMException("Aborted", "AbortError");
      }
      lastError = error;
      if (attempt < TRANSLATE_MAX_RETRIES) {
        await sleep(TRANSLATE_RETRY_DELAYS_MS[attempt], signal);
        continue;
      }
      throw lastError;
    }

    const data = await parseJsonSafely(response);
    if (response.ok) {
      if (!data?.translated_text) {
        throw new Error("No translated text returned by translation service.");
      }
      return data.translated_text.trim();
    }

    lastError = new Error(data?.error || "Failed to translate notice card.");
    lastError.status = response.status;

    if (isRetryableStatus(response.status) && attempt < TRANSLATE_MAX_RETRIES) {
      await sleep(TRANSLATE_RETRY_DELAYS_MS[attempt], signal);
      continue;
    }
    throw lastError;
  }

  throw lastError || new Error("Failed to translate notice card.");
}

export async function translateString(text, targetLang, sourceLang = "auto", { signal } = {}) {
  const cleaned = typeof text === "string" ? text.trim() : "";
  if (!cleaned) return null;
  if (shouldSkipTranslation(cleaned, targetLang, sourceLang)) return cleaned;

  const chunks = splitIntoChunks(cleaned, TRANSLATE_CHUNK_LIMIT);
  const translatedChunks = [];

  for (const chunk of chunks) {
    const translatedChunk = await fetchTranslateChunk(chunk, sourceLang, targetLang, signal);
    translatedChunks.push(translatedChunk);
  }

  return translatedChunks.join(" ");
}

export async function translateCard(card, targetLang, sourceLang = "auto", { signal } = {}) {
  const result = {
    sender: card.sender || null,
    what_it_is: card.what_it_is || null,
    action_required: card.action_required || null,
    deadline: card.deadline || null,
    amount: card.amount || null,
    documents_needed: Array.isArray(card.documents_needed) ? [...card.documents_needed] : null,
    asks_for_otp_pin_or_link_payment: card.asks_for_otp_pin_or_link_payment === true,
  };

  const tasks = [];
  let hasFailures = false;
  let aborted = false;

  for (const key of ["sender", "what_it_is", "action_required", "deadline", "amount"]) {
    if (result[key]) {
      const originalValue = result[key];
      tasks.push(
        translateString(originalValue, targetLang, sourceLang, { signal })
          .then((translated) => {
            if (translated && translated.trim()) {
              result[key] = translated;
            } else {
              hasFailures = true;
              result[key] = originalValue;
            }
          })
          .catch((error) => {
            if (error?.name === "AbortError" || (signal && signal.aborted)) {
              aborted = true;
              return;
            }
            hasFailures = true;
            result[key] = originalValue;
          })
      );
    }
  }

  if (result.documents_needed && result.documents_needed.length > 0) {
    const items = result.documents_needed;
    tasks.push(
      Promise.all(
        items.map((item) =>
          translateString(item, targetLang, sourceLang, { signal })
            .then((translated) => {
              if (translated && translated.trim()) {
                return translated;
              }
              hasFailures = true;
              return item;
            })
            .catch((error) => {
              if (error?.name === "AbortError" || (signal && signal.aborted)) {
                aborted = true;
                return item;
              }
              hasFailures = true;
              return item;
            })
        )
      ).then((translatedItems) => {
        result.documents_needed = translatedItems.filter(Boolean);
      })
    );
  }

  await Promise.all(tasks);
  if (aborted || (signal && signal.aborted)) {
    throw new DOMException("Aborted", "AbortError");
  }
  return { card: result, hasFailures };
}

export async function generateSpeechBlob(text, languageCode) {
  const response = await fetch("/api/speak", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: languageCode,
    }),
  });

  if (!response.ok) {
    const data = await parseJsonSafely(response);
    throw new Error(data?.error || "Failed to generate audio. Please try again.");
  }

  return response.blob();
}

export async function transcribeQuestion({ audioBase64, mimeType, languageCode, durationSeconds }) {
  const response = await fetch("/api/transcribe", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      audio_base64: audioBase64,
      mime_type: mimeType,
      language_code: languageCode,
      duration_seconds: durationSeconds,
    }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to transcribe your question.");
  }
  return data;
}

export async function askNoticeQuestion({ question, noticeText, languageCode }) {
  const response = await fetch("/api/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      question,
      notice_text: noticeText,
      language_code: languageCode,
    }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to answer question.");
  }
  return data;
}

export async function generateReplyLetter({ requestType, languageCode, card, userDetails }) {
  const response = await fetch("/api/reply-letter", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      request_type: requestType,
      language_code: languageCode,
      card,
      user_details: userDetails,
    }),
  });
  const data = await parseJsonSafely(response);
  if (!response.ok) {
    throw new Error(data?.error || "Failed to generate request letter.");
  }
  return data;
}
