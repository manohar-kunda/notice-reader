import { useCallback, useEffect, useRef, useState } from "react";
import { isValidLanguageCode } from "../i18n/languages.js";
import { I18N, TRANSLATABLE_UI_KEYS } from "../i18n/strings.js";
import { translateString } from "../services/api.js";
import {
  loadSavedLanguage,
  loadUiStringsCache,
  saveLanguage,
  saveUiStringsCache,
} from "../utils/storage.js";

export function useLanguage() {
  const [currentLang, setCurrentLang] = useState(() => loadSavedLanguage());
  const cacheRef = useRef(null);
  if (cacheRef.current === null) {
    cacheRef.current = loadUiStringsCache();
  }
  const [, setCacheVersion] = useState(0);
  const reqIdRef = useRef(0);
  const controllerRef = useRef(null);

  const ensureUiStrings = useCallback(async (langCode, { signal } = {}) => {
    if (cacheRef.current[langCode]) {
      return { strings: cacheRef.current[langCode], hasFailures: false };
    }

    const fallback = I18N["en-IN"];
    const translated = { ...fallback };
    let hasFailures = false;
    let aborted = false;

    await Promise.all(
      TRANSLATABLE_UI_KEYS.map(async (key) => {
        try {
          const val = await translateString(fallback[key], langCode, "en-IN", { signal });
          if (val && val.trim()) {
            translated[key] = val.trim();
          } else {
            hasFailures = true;
          }
        } catch (error) {
          if (error?.name === "AbortError" || (signal && signal.aborted)) {
            aborted = true;
            return;
          }
          hasFailures = true;
          translated[key] = fallback[key];
        }
      })
    );

    if (aborted || (signal && signal.aborted)) {
      throw new DOMException("Aborted", "AbortError");
    }

    // Never allow blank warning banner or disclaimer
    translated.verifyWarning = translated.verifyWarning || fallback.verifyWarning;
    translated.disclaimer = translated.disclaimer || fallback.disclaimer;

    // Cache permanently only when every string succeeded so partial failures retry later
    if (!hasFailures) {
      cacheRef.current = { ...cacheRef.current, [langCode]: translated };
      saveUiStringsCache(cacheRef.current);
      setCacheVersion((v) => v + 1);
    }

    return { strings: translated, hasFailures };
  }, []);

  const applyUiLanguage = useCallback(
    async (langCode) => {
      if (controllerRef.current) {
        controllerRef.current.abort();
        controllerRef.current = null;
      }
      const reqId = ++reqIdRef.current;

      if (cacheRef.current[langCode]) {
        return;
      }

      const controller = new AbortController();
      controllerRef.current = controller;
      try {
        await ensureUiStrings(langCode, { signal: controller.signal });
      } catch {
        // Fallback to English strings already shown
      } finally {
        if (reqId === reqIdRef.current) {
          controllerRef.current = null;
        }
      }
    },
    [ensureUiStrings]
  );

  useEffect(() => {
    applyUiLanguage(currentLang);
  }, [currentLang, applyUiLanguage]);

  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
    };
  }, []);

  const changeLanguage = useCallback((langCode) => {
    if (!isValidLanguageCode(langCode)) return;
    saveLanguage(langCode);
    setCurrentLang(langCode);
  }, []);

  const invalidateUiCache = useCallback((langCode) => {
    if (!Object.prototype.hasOwnProperty.call(I18N, langCode)) {
      const next = { ...cacheRef.current };
      delete next[langCode];
      cacheRef.current = next;
    }
  }, []);

  const getUiStrings = useCallback((langCode) => {
    const code = langCode || currentLang;
    return cacheRef.current[code] || I18N[code] || I18N["en-IN"];
  }, [currentLang]);

  const hasCachedUiStrings = useCallback((langCode) => {
    return Boolean(cacheRef.current[langCode]);
  }, []);

  const strings = cacheRef.current[currentLang] || I18N[currentLang] || I18N["en-IN"];

  return {
    currentLang,
    strings,
    changeLanguage,
    ensureUiStrings,
    getUiStrings,
    hasCachedUiStrings,
    invalidateUiCache,
  };
}
