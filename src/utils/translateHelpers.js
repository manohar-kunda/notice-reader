import {
  TRANSLATE_CHUNK_LIMIT,
  TRANSLATE_MAX_CONCURRENCY,
  TRANSLATE_MAX_RETRIES,
  TRANSLATE_RETRY_DELAYS_MS,
} from "./constants.js";

export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    if (signal) {
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          reject(new DOMException("Aborted", "AbortError"));
        },
        { once: true }
      );
    }
  });
}

export function shouldSkipTranslation(text, targetLang, sourceLang) {
  if (
    sourceLang &&
    sourceLang !== "auto" &&
    sourceLang !== "indic" &&
    sourceLang === targetLang
  ) {
    return true;
  }
  if (targetLang === "en-IN") {
    try {
      return !/[^\p{Script=Latin}\P{L}]/u.test(text);
    } catch {
      return !/[\u0900-\u0DFF\u0600-\u06FF\u1C50-\u1C7F\uABC0-\uABFF]/.test(text);
    }
  }
  return false;
}

export function splitIntoChunks(text, maxLen = TRANSLATE_CHUNK_LIMIT) {
  const trimmed = String(text || "").trim();
  if (!trimmed) return [];
  if (trimmed.length <= maxLen) return [trimmed];

  const chunks = [];
  let remaining = trimmed;

  while (remaining.length > maxLen) {
    const slice = remaining.slice(0, maxLen);
    let splitIdx = Math.max(
      slice.lastIndexOf("\n"),
      slice.lastIndexOf(". "),
      slice.lastIndexOf("। "),
      slice.lastIndexOf("? "),
      slice.lastIndexOf("! "),
      slice.lastIndexOf("; "),
      slice.lastIndexOf(", ")
    );
    if (splitIdx < Math.floor(maxLen * 0.4)) {
      splitIdx = slice.lastIndexOf(" ");
    }
    if (splitIdx <= 0) {
      splitIdx = maxLen;
    } else {
      const charAt = remaining[splitIdx];
      if (
        charAt === "." ||
        charAt === "।" ||
        charAt === "?" ||
        charAt === "!" ||
        charAt === ";" ||
        charAt === ","
      ) {
        splitIdx += 1;
      }
    }
    const chunk = remaining.slice(0, splitIdx).trim();
    if (chunk) chunks.push(chunk);
    remaining = remaining.slice(splitIdx).trim();
  }

  if (remaining) chunks.push(remaining);
  return chunks;
}

export function createRequestLimiter(maxConcurrent = TRANSLATE_MAX_CONCURRENCY) {
  let activeCount = 0;
  const queue = [];

  function runNext() {
    while (activeCount < maxConcurrent && queue.length > 0) {
      const item = queue.shift();
      if (item.signal && item.signal.aborted) {
        item.reject(new DOMException("Aborted", "AbortError"));
        continue;
      }
      activeCount += 1;
      Promise.resolve()
        .then(() => item.fn())
        .then(item.resolve, item.reject)
        .finally(() => {
          activeCount -= 1;
          runNext();
        });
    }
  }

  return function limit(fn, signal) {
    if (signal && signal.aborted) {
      return Promise.reject(new DOMException("Aborted", "AbortError"));
    }
    return new Promise((resolve, reject) => {
      queue.push({ fn, signal, resolve, reject });
      runNext();
    });
  };
}

export function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

export { TRANSLATE_MAX_RETRIES, TRANSLATE_RETRY_DELAYS_MS };
