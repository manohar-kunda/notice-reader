import {
  LANG_STORAGE_KEY,
  UI_CACHE_STORAGE_KEY,
  IOS_HINT_DISMISSED_KEY,
  LARGE_TEXT_STORAGE_KEY,
  SAVED_NOTICES_STORAGE_KEY,
  TITLE_CACHE_STORAGE_KEY,
  PUSH_ENABLED_STORAGE_KEY,
} from "./constants.js";
import { isValidLanguageCode } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";

export function isQuotaError(error) {
  if (!error) return false;
  return (
    error.name === "QuotaExceededError" ||
    error.name === "NS_ERROR_DOM_QUOTA_REACHED" ||
    error.code === 22 ||
    error.code === 1014
  );
}

export function loadSavedLanguage() {
  try {
    const saved = localStorage.getItem(LANG_STORAGE_KEY);
    if (saved && isValidLanguageCode(saved)) {
      return saved;
    }
  } catch {
    // Ignore storage errors
  }
  return "en-IN";
}

export function saveLanguage(langCode) {
  if (!isValidLanguageCode(langCode)) return;
  try {
    localStorage.setItem(LANG_STORAGE_KEY, langCode);
  } catch {
    // Ignore storage errors
  }
}

export function loadUiStringsCache() {
  const cache = {};
  for (const [code, strings] of Object.entries(I18N)) {
    cache[code] = { ...strings };
  }
  try {
    const raw = localStorage.getItem(UI_CACHE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        for (const [code, strings] of Object.entries(parsed)) {
          if (
            !cache[code] &&
            isValidLanguageCode(code) &&
            strings &&
            typeof strings === "object"
          ) {
            cache[code] = { ...I18N["en-IN"], ...strings };
          }
        }
      }
    }
  } catch {
    // Ignore storage errors
  }
  return cache;
}

export function saveUiStringsCache(uiStringsCache) {
  try {
    const persistable = {};
    for (const [code, strings] of Object.entries(uiStringsCache)) {
      if (!Object.prototype.hasOwnProperty.call(I18N, code)) {
        persistable[code] = strings;
      }
    }
    localStorage.setItem(UI_CACHE_STORAGE_KEY, JSON.stringify(persistable));
  } catch {
    // Ignore storage errors
  }
}

export function loadNoticeTitleCache() {
  try {
    const raw = localStorage.getItem(TITLE_CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveNoticeTitleCache(cache) {
  try {
    localStorage.setItem(TITLE_CACHE_STORAGE_KEY, JSON.stringify(cache));
  } catch {
    // Ignore storage errors
  }
}

export function readSavedNotices() {
  try {
    const raw = localStorage.getItem(SAVED_NOTICES_STORAGE_KEY);
    if (!raw) return { notices: [], error: null };
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return { notices: [], error: null };
    const valid = parsed.filter(
      (item) => item && typeof item === "object" && item.card && typeof item.card === "object"
    );
    return { notices: valid, error: null };
  } catch {
    return { notices: [], error: "unavailable" };
  }
}

export function writeSavedNotices(notices) {
  try {
    localStorage.setItem(SAVED_NOTICES_STORAGE_KEY, JSON.stringify(notices));
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: isQuotaError(error) ? "quota" : "unavailable" };
  }
}

export function loadLargeTextPreference() {
  try {
    return localStorage.getItem(LARGE_TEXT_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveLargeTextPreference(enabled) {
  try {
    localStorage.setItem(LARGE_TEXT_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}

export function isIosHintDismissed() {
  try {
    return localStorage.getItem(IOS_HINT_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissIosHint() {
  try {
    localStorage.setItem(IOS_HINT_DISMISSED_KEY, "1");
  } catch {
    // Ignore storage errors
  }
}

export function loadPushEnabledPreference() {
  try {
    return localStorage.getItem(PUSH_ENABLED_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

export function savePushEnabledPreference(enabled) {
  try {
    localStorage.setItem(PUSH_ENABLED_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Ignore storage errors
  }
}
