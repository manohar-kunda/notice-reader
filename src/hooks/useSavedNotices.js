import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18N } from "../i18n/strings.js";
import { translateString } from "../services/api.js";
import {
  buildNoticeFingerprint,
  getSavedNoticeSourceTitle,
  normalizeCardForStorage,
  sortSavedNotices,
} from "../utils/card.js";
import { formatIsoDate } from "../utils/date.js";
import {
  loadNoticeTitleCache,
  readSavedNotices,
  saveNoticeTitleCache,
  writeSavedNotices,
} from "../utils/storage.js";
import { shouldSkipTranslation } from "../utils/translateHelpers.js";

export function useSavedNotices(currentLang, strings) {
  const [state, setState] = useState(() => readSavedNotices());
  const [titleCache, setTitleCache] = useState(() => loadNoticeTitleCache());
  const [storageStatus, setStorageStatus] = useState({ message: "", type: "" });
  const [saveStatus, setSaveStatus] = useState({ message: "", type: "" });
  const [pendingDeleteId, setPendingDeleteId] = useState(null);
  const [pendingDeleteAll, setPendingDeleteAll] = useState(false);

  const titleReqIdRef = useRef(0);
  const titleControllerRef = useRef(null);

  const activeNotices = useMemo(
    () => sortSavedNotices(state.notices.filter((item) => !item.done)),
    [state.notices]
  );
  const doneNotices = useMemo(
    () => sortSavedNotices(state.notices.filter((item) => Boolean(item.done))),
    [state.notices]
  );

  useEffect(() => {
    if (state.error === "unavailable") {
      setStorageStatus({
        message: strings.storageBlocked || I18N["en-IN"].storageBlocked,
        type: "error",
      });
    } else {
      setStorageStatus({ message: "", type: "" });
    }
  }, [state.error, strings.storageBlocked]);

  const translateMissingTitles = useCallback(
    async (langCode) => {
      if (titleControllerRef.current) {
        titleControllerRef.current.abort();
        titleControllerRef.current = null;
      }

      const entries = state.notices
        .map((item) => ({
          item,
          sourceTitle: getSavedNoticeSourceTitle(item),
        }))
        .filter(
          ({ item, sourceTitle }) =>
            sourceTitle &&
            !titleCache[item.id]?.[langCode] &&
            !shouldSkipTranslation(sourceTitle, langCode, item.source_language || "auto")
        );

      if (!entries.length) return;

      const reqId = ++titleReqIdRef.current;
      const controller = new AbortController();
      titleControllerRef.current = controller;

      const updates = {};
      await Promise.all(
        entries.map(async ({ item, sourceTitle }) => {
          try {
            const translated = await translateString(
              sourceTitle,
              langCode,
              item.source_language || "auto",
              { signal: controller.signal }
            );
            if (reqId !== titleReqIdRef.current || controller.signal.aborted) return;
            if (translated && translated.trim()) {
              updates[item.id] = translated.trim();
            }
          } catch {
            // Keep source/English title and do not cache failures
          }
        })
      );

      if (Object.keys(updates).length > 0 && reqId === titleReqIdRef.current) {
        setTitleCache((prev) => {
          const next = { ...prev };
          for (const [id, title] of Object.entries(updates)) {
            next[id] = { ...(next[id] || {}), [langCode]: title };
          }
          saveNoticeTitleCache(next);
          return next;
        });
      }
      if (reqId === titleReqIdRef.current) {
        titleControllerRef.current = null;
      }
    },
    [state.notices, titleCache]
  );

  useEffect(() => {
    return () => {
      if (titleControllerRef.current) {
        titleControllerRef.current.abort();
      }
    };
  }, []);

  const isCardSaved = useCallback(
    (card, resolvedDateObj) => {
      if (!card) return false;
      const resolvedIso = formatIsoDate(resolvedDateObj);
      const fp = buildNoticeFingerprint(card, resolvedIso);
      return state.notices.some((item) => item.fingerprint === fp);
    },
    [state.notices]
  );

  const saveNotice = useCallback(
    (sourceCard, sourceCardLang, resolvedDateObj) => {
      if (!sourceCard) return;
      const fallback = I18N["en-IN"];
      const resolvedIso = formatIsoDate(resolvedDateObj);
      const cleanCard = normalizeCardForStorage(sourceCard);
      const fingerprint = buildNoticeFingerprint(cleanCard, resolvedIso);

      const fresh = readSavedNotices();
      if (fresh.error === "unavailable") {
        setSaveStatus({
          message: strings.storageBlocked || fallback.storageBlocked,
          type: "error",
        });
        return;
      }

      if (fresh.notices.some((item) => item.fingerprint === fingerprint)) {
        setSaveStatus({
          message: strings.alreadySaved || fallback.alreadySaved,
          type: "info",
        });
        return;
      }

      const newNotice = {
        id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fingerprint,
        card: cleanCard,
        source_language: sourceCardLang || "auto",
        saved_at: new Date().toISOString(),
        resolved_deadline: resolvedIso,
        done: false,
      };

      const updated = [newNotice, ...fresh.notices];
      const result = writeSavedNotices(updated);
      if (!result.ok) {
        const msg =
          result.reason === "quota"
            ? strings.storageFull || fallback.storageFull
            : strings.storageBlocked || fallback.storageBlocked;
        setSaveStatus({ message: msg, type: "error" });
        return;
      }

      setState({ notices: updated, error: null });
      setSaveStatus({
        message: strings.noticeSaved || fallback.noticeSaved,
        type: "info",
      });
    },
    [strings]
  );

  const toggleDone = useCallback(
    (id, doneValue) => {
      const fallback = I18N["en-IN"];
      const fresh = readSavedNotices();
      if (fresh.error === "unavailable") {
        setStorageStatus({
          message: strings.storageBlocked || fallback.storageBlocked,
          type: "error",
        });
        return;
      }
      const updated = fresh.notices.map((item) =>
        item.id === id ? { ...item, done: Boolean(doneValue) } : item
      );
      const result = writeSavedNotices(updated);
      if (!result.ok) {
        const msg =
          result.reason === "quota"
            ? strings.storageFull || fallback.storageFull
            : strings.storageBlocked || fallback.storageBlocked;
        setStorageStatus({ message: msg, type: "error" });
        return;
      }
      setPendingDeleteId(null);
      setState({ notices: updated, error: null });
    },
    [strings]
  );

  const deleteOne = useCallback(
    (id) => {
      const fallback = I18N["en-IN"];
      const fresh = readSavedNotices();
      if (fresh.error === "unavailable") {
        setStorageStatus({
          message: strings.storageBlocked || fallback.storageBlocked,
          type: "error",
        });
        return;
      }
      const updated = fresh.notices.filter((item) => item.id !== id);
      const result = writeSavedNotices(updated);
      if (!result.ok) {
        const msg =
          result.reason === "quota"
            ? strings.storageFull || fallback.storageFull
            : strings.storageBlocked || fallback.storageBlocked;
        setStorageStatus({ message: msg, type: "error" });
        return;
      }
      setTitleCache((prev) => {
        if (!prev[id]) return prev;
        const next = { ...prev };
        delete next[id];
        saveNoticeTitleCache(next);
        return next;
      });
      setPendingDeleteId(null);
      setState({ notices: updated, error: null });
    },
    [strings]
  );

  const deleteAll = useCallback(() => {
    const fallback = I18N["en-IN"];
    const result = writeSavedNotices([]);
    if (!result.ok) {
      const msg =
        result.reason === "quota"
          ? strings.storageFull || fallback.storageFull
          : strings.storageBlocked || fallback.storageBlocked;
      setStorageStatus({ message: msg, type: "error" });
      return;
    }
    setTitleCache({});
    saveNoticeTitleCache({});
    setPendingDeleteId(null);
    setPendingDeleteAll(false);
    setState({ notices: [], error: null });
  }, [strings]);

  const clearSaveStatus = useCallback(() => {
    setSaveStatus({ message: "", type: "" });
  }, []);

  const getDisplayTitle = useCallback(
    (item) => {
      const cached = titleCache[item.id]?.[currentLang];
      if (cached) return cached;
      return getSavedNoticeSourceTitle(item) || strings.notMentioned || I18N["en-IN"].notMentioned;
    },
    [titleCache, currentLang, strings.notMentioned]
  );

  return {
    allNotices: state.notices,
    activeNotices,
    doneNotices,
    storageStatus,
    saveStatus,
    pendingDeleteId,
    setPendingDeleteId,
    pendingDeleteAll,
    setPendingDeleteAll,
    isCardSaved,
    saveNotice,
    toggleDone,
    deleteOne,
    deleteAll,
    clearSaveStatus,
    translateMissingTitles,
    getDisplayTitle,
  };
}
