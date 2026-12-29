(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.NOTICE_LANGUAGES = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  // English + all 22 scheduled Indian languages.
  // Odia uses "od-IN" for Sarvam Translate, Text-to-Speech, and Document AI.
  const LANGUAGES = [
    { code: "en-IN", name: "English", nativeName: "English", model: "mayura:v1", tts: true, rtl: false },
    { code: "as-IN", name: "Assamese", nativeName: "অসমীয়া", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "bn-IN", name: "Bengali", nativeName: "বাংলা", model: "mayura:v1", tts: true, rtl: false },
    { code: "brx-IN", name: "Bodo", nativeName: "बड़ो", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "doi-IN", name: "Dogri", nativeName: "डोगरी", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "gu-IN", name: "Gujarati", nativeName: "ગુજરાતી", model: "mayura:v1", tts: true, rtl: false },
    { code: "hi-IN", name: "Hindi", nativeName: "हिन्दी", model: "mayura:v1", tts: true, rtl: false },
    { code: "kn-IN", name: "Kannada", nativeName: "ಕನ್ನಡ", model: "mayura:v1", tts: true, rtl: false },
    { code: "ks-IN", name: "Kashmiri", nativeName: "کٲشُر", model: "sarvam-translate:v1", tts: false, rtl: true },
    { code: "kok-IN", name: "Konkani", nativeName: "कोंकणी", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "mai-IN", name: "Maithili", nativeName: "मैथिली", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "ml-IN", name: "Malayalam", nativeName: "മലയാളം", model: "mayura:v1", tts: true, rtl: false },
    { code: "mni-IN", name: "Manipuri", nativeName: "মৈতৈলোন্", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "mr-IN", name: "Marathi", nativeName: "मराठी", model: "mayura:v1", tts: true, rtl: false },
    { code: "ne-IN", name: "Nepali", nativeName: "नेपाली", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "od-IN", name: "Odia", nativeName: "ଓଡ଼ିଆ", model: "mayura:v1", tts: true, rtl: false },
    { code: "pa-IN", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", model: "mayura:v1", tts: true, rtl: false },
    { code: "sa-IN", name: "Sanskrit", nativeName: "संस्कृतम्", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "sat-IN", name: "Santali", nativeName: "ᱥᱟᱱᱛᱟᱲᱤ", model: "sarvam-translate:v1", tts: false, rtl: false },
    { code: "sd-IN", name: "Sindhi", nativeName: "سنڌي", model: "sarvam-translate:v1", tts: false, rtl: true },
    { code: "ta-IN", name: "Tamil", nativeName: "தமிழ்", model: "mayura:v1", tts: true, rtl: false },
    { code: "te-IN", name: "Telugu", nativeName: "తెలుగు", model: "mayura:v1", tts: true, rtl: false },
    { code: "ur-IN", name: "Urdu", nativeName: "اردو", model: "sarvam-translate:v1", tts: false, rtl: true },
  ];

  const LANGUAGE_MAP = Object.create(null);
  for (const lang of LANGUAGES) {
    LANGUAGE_MAP[lang.code] = lang;
  }

  const ALL_LANGUAGE_CODES = LANGUAGES.map((l) => l.code);
  const MAYURA_LANGUAGE_CODES = LANGUAGES.filter((l) => l.model === "mayura:v1").map((l) => l.code);
  const SARVAM_TRANSLATE_ONLY_CODES = LANGUAGES.filter((l) => l.model === "sarvam-translate:v1").map((l) => l.code);
  const TTS_LANGUAGE_CODES = LANGUAGES.filter((l) => l.tts).map((l) => l.code);

  function getLanguage(code) {
    return typeof code === "string" && Object.prototype.hasOwnProperty.call(LANGUAGE_MAP, code)
      ? LANGUAGE_MAP[code]
      : null;
  }

  function isValidLanguageCode(code) {
    return Boolean(getLanguage(code));
  }

  function isMayuraLanguage(code) {
    const lang = getLanguage(code);
    return Boolean(lang && lang.model === "mayura:v1");
  }

  function isTtsSupported(code) {
    const lang = getLanguage(code);
    return Boolean(lang && lang.tts);
  }

  function getTranslateModel(sourceCode, targetCode) {
    const targetOk = isMayuraLanguage(targetCode);
    const sourceOk = !sourceCode || sourceCode === "auto" || isMayuraLanguage(sourceCode);
    return targetOk && sourceOk ? "mayura:v1" : "sarvam-translate:v1";
  }

  function formatLanguageLabel(lang) {
    if (!lang) return "";
    if (lang.nativeName === lang.name) {
      return lang.name;
    }
    return `${lang.nativeName} (${lang.name})`;
  }

  return {
    LANGUAGES,
    ALL_LANGUAGE_CODES,
    MAYURA_LANGUAGE_CODES,
    SARVAM_TRANSLATE_ONLY_CODES,
    TTS_LANGUAGE_CODES,
    getLanguage,
    isValidLanguageCode,
    isMayuraLanguage,
    isTtsSupported,
    getTranslateModel,
    formatLanguageLabel,
  };
});
