// Re-exports from public/languages.js (loaded via <script src="/languages.js">)
// so api/ stays unchanged CommonJS require("../public/languages.js") and there
// is a single source of truth for all 23 scheduled Indian languages + English.
const api = globalThis.NOTICE_LANGUAGES;

if (!api) {
  throw new Error("NOTICE_LANGUAGES is not loaded. Ensure /languages.js loads before the app bundle.");
}

export const LANGUAGES = api.LANGUAGES;
export const ALL_LANGUAGE_CODES = api.ALL_LANGUAGE_CODES;
export const MAYURA_LANGUAGE_CODES = api.MAYURA_LANGUAGE_CODES;
export const SARVAM_TRANSLATE_ONLY_CODES = api.SARVAM_TRANSLATE_ONLY_CODES;
export const TTS_LANGUAGE_CODES = api.TTS_LANGUAGE_CODES;
export const getLanguage = api.getLanguage;
export const isValidLanguageCode = api.isValidLanguageCode;
export const isMayuraLanguage = api.isMayuraLanguage;
export const isTtsSupported = api.isTtsSupported;
export const getTranslateModel = api.getTranslateModel;
export const formatLanguageLabel = api.formatLanguageLabel;
