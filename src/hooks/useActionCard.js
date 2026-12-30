import { useCallback, useEffect, useRef, useState } from "react";
import { getLanguage } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { translateCard } from "../services/api.js";
import { formatCardAsNoticeText, normalizeCardForStorage } from "../utils/card.js";
import { parseDeadlineDate, parseIsoDate } from "../utils/date.js";

export function useActionCard({ ensureUiStrings, getUiStrings, hasCachedUiStrings, invalidateUiCache }) {
  const [sourceCard, setSourceCard] = useState(null);
  const [sourceCardLang, setSourceCardLang] = useState("en-IN");
  const [displayedCard, setDisplayedCard] = useState(null);
  const [resolvedDeadlineOverride, setResolvedDeadlineOverride] = useState(undefined);
  // Session-only in-memory notice text (NEVER stored in localStorage or sessionStorage)
  const [sessionNoticeText, setSessionNoticeText] = useState("");
  const [isTranslating, setIsTranslating] = useState(false);
  const [translateStatus, setTranslateStatus] = useState({ message: "", type: "" });
  const [showRetryTranslate, setShowRetryTranslate] = useState(false);
  const [scrollTick, setScrollTick] = useState(0);

  const cardCacheRef = useRef({});
  const reqIdRef = useRef(0);
  const controllerRef = useRef(null);

  const getActiveResolvedDeadlineDate = useCallback(() => {
    if (resolvedDeadlineOverride !== undefined) {
      return parseIsoDate(resolvedDeadlineOverride);
    }
    return parseDeadlineDate(sourceCard?.deadline);
  }, [resolvedDeadlineOverride, sourceCard]);

  const showCardInLanguage = useCallback(
    async (card, cardSourceLang, langCode, { scrollIntoView = false } = {}) => {
      if (!card) return;
      if (controllerRef.current) {
        controllerRef.current.abort();
        controllerRef.current = null;
      }

      const reqId = ++reqIdRef.current;
      setShowRetryTranslate(false);

      if (cardCacheRef.current[langCode] && hasCachedUiStrings(langCode)) {
        setIsTranslating(false);
        setTranslateStatus({ message: "", type: "" });
        setDisplayedCard(cardCacheRef.current[langCode]);
        if (scrollIntoView) setScrollTick((t) => t + 1);
        return;
      }

      setDisplayedCard(card);
      if (scrollIntoView) setScrollTick((t) => t + 1);

      const controller = new AbortController();
      controllerRef.current = controller;
      const langMeta = getLanguage(langCode);
      const langDisplayName = langMeta ? langMeta.name : langCode;
      const cachedUi = getUiStrings(langCode);

      setIsTranslating(true);
      setTranslateStatus({
        message: cachedUi?.translating || `Translating card to ${langDisplayName}...`,
        type: "loading",
      });

      try {
        const uiPromise = ensureUiStrings(langCode, { signal: controller.signal });
        const cardPromise = cardCacheRef.current[langCode]
          ? Promise.resolve({ card: cardCacheRef.current[langCode], hasFailures: false })
          : translateCard(card, langCode, cardSourceLang, { signal: controller.signal });

        const [uiResult, cardResult] = await Promise.all([uiPromise, cardPromise]);
        if (reqId !== reqIdRef.current || controller.signal.aborted) return;

        if (!cardResult.hasFailures) {
          cardCacheRef.current[langCode] = cardResult.card;
        }
        setDisplayedCard(cardResult.card);

        if (uiResult.hasFailures || cardResult.hasFailures) {
          setTranslateStatus({
            message: uiResult.strings.partialTranslateError || I18N["en-IN"].partialTranslateError,
            type: "error",
          });
          setShowRetryTranslate(true);
        } else {
          setTranslateStatus({ message: "", type: "" });
          setShowRetryTranslate(false);
        }
      } catch (error) {
        if (
          error?.name === "AbortError" ||
          reqId !== reqIdRef.current ||
          controller.signal.aborted
        ) {
          return;
        }
        setDisplayedCard(card);
        setTranslateStatus({
          message:
            error.message ||
            getUiStrings(langCode).translateCardError ||
            I18N["en-IN"].translateCardError,
          type: "error",
        });
        setShowRetryTranslate(true);
      } finally {
        if (reqId === reqIdRef.current) {
          controllerRef.current = null;
          setIsTranslating(false);
        }
      }
    },
    [ensureUiStrings, getUiStrings, hasCachedUiStrings]
  );

  const loadNewCard = useCallback(
    async (card, targetLang, docSourceLang = "auto", rawNoticeText = "") => {
      const srcLang = docSourceLang || "auto";
      setSourceCard(card);
      setSourceCardLang(srcLang);
      setResolvedDeadlineOverride(undefined);
      setSessionNoticeText(
        typeof rawNoticeText === "string" && rawNoticeText.trim()
          ? rawNoticeText.trim()
          : formatCardAsNoticeText(card)
      );
      cardCacheRef.current = {};
      if (srcLang !== "auto" && srcLang !== "indic") {
        cardCacheRef.current[srcLang] = card;
      }
      await showCardInLanguage(card, srcLang, targetLang, { scrollIntoView: true });
    },
    [showCardInLanguage]
  );

  const loadSavedCard = useCallback(
    async (item, targetLang) => {
      if (!item || !item.card) return;
      const cleanCard = normalizeCardForStorage(item.card);
      const srcLang = item.source_language || "auto";
      setSourceCard(cleanCard);
      setSourceCardLang(srcLang);
      setResolvedDeadlineOverride(item.resolved_deadline || null);
      setSessionNoticeText(formatCardAsNoticeText(cleanCard));
      cardCacheRef.current = {};
      if (srcLang !== "auto" && srcLang !== "indic") {
        cardCacheRef.current[srcLang] = cleanCard;
      }
      await showCardInLanguage(cleanCard, srcLang, targetLang, { scrollIntoView: true });
    },
    [showCardInLanguage]
  );

  const retranslateForLanguage = useCallback(
    (langCode) => {
      if (sourceCard) {
        showCardInLanguage(sourceCard, sourceCardLang, langCode);
      }
    },
    [sourceCard, sourceCardLang, showCardInLanguage]
  );

  const retryTranslation = useCallback(
    (langCode) => {
      if (!sourceCard) return;
      delete cardCacheRef.current[langCode];
      invalidateUiCache(langCode);
      showCardInLanguage(sourceCard, sourceCardLang, langCode);
    },
    [sourceCard, sourceCardLang, invalidateUiCache, showCardInLanguage]
  );

  useEffect(() => {
    return () => {
      if (controllerRef.current) {
        controllerRef.current.abort();
      }
    };
  }, []);

  return {
    sourceCard,
    sourceCardLang,
    displayedCard,
    sessionNoticeText,
    isTranslating,
    translateStatus,
    showRetryTranslate,
    scrollTick,
    getActiveResolvedDeadlineDate,
    loadNewCard,
    loadSavedCard,
    retranslateForLanguage,
    retryTranslation,
  };
}
