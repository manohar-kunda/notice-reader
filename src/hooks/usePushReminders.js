import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { I18N } from "../i18n/strings.js";
import {
  fetchPushConfig,
  subscribePush,
  syncPushDates,
  unsubscribePush,
} from "../services/pushApi.js";
import {
  collectActiveDeadlineDates,
  isIosNonStandalone,
  isPushSupported,
  urlBase64ToUint8Array,
} from "../utils/push.js";
import {
  loadPushEnabledPreference,
  savePushEnabledPreference,
} from "../utils/storage.js";

export function usePushReminders({ activeNotices, currentLang, strings }) {
  const [isEnabled, setIsEnabled] = useState(() => loadPushEnabledPreference());
  const [isBusy, setIsBusy] = useState(false);
  const [status, setStatus] = useState({ message: "", type: "" });
  const lastSyncKeyRef = useRef("");

  const iosNeedsInstall = useMemo(() => isIosNonStandalone(), []);
  const supported = useMemo(() => isPushSupported(), []);
  const dates = useMemo(() => collectActiveDeadlineDates(activeNotices), [activeNotices]);
  const genericMessage = strings.pushGenericBody || I18N["en-IN"].pushGenericBody;

  const enableReminders = useCallback(async () => {
    const fallback = I18N["en-IN"];
    if (isBusy) return;

    if (iosNeedsInstall) {
      setStatus({
        message: strings.pushIosInstallFirst || fallback.pushIosInstallFirst,
        type: "info",
      });
      return;
    }

    if (!supported) {
      setStatus({
        message: strings.pushUnsupported || fallback.pushUnsupported,
        type: "error",
      });
      return;
    }

    setIsBusy(true);
    setStatus({
      message: strings.pushEnabling || fallback.pushEnabling,
      type: "loading",
    });

    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus({
          message: strings.pushPermissionDenied || fallback.pushPermissionDenied,
          type: "error",
        });
        return;
      }

      const { publicKey } = await fetchPushConfig();
      const registration = await navigator.serviceWorker.ready;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }

      await subscribePush({
        subscription: subscription.toJSON(),
        dates,
        message: genericMessage,
        languageCode: currentLang,
      });

      savePushEnabledPreference(true);
      setIsEnabled(true);
      lastSyncKeyRef.current = JSON.stringify([dates, currentLang, genericMessage]);
      setStatus({
        message: strings.pushEnabledSuccess || fallback.pushEnabledSuccess,
        type: "info",
      });
    } catch (error) {
      setStatus({
        message: error.message || strings.pushEnableFailed || fallback.pushEnableFailed,
        type: "error",
      });
    } finally {
      setIsBusy(false);
    }
  }, [currentLang, dates, genericMessage, iosNeedsInstall, isBusy, strings, supported]);

  const disableAndDelete = useCallback(async () => {
    const fallback = I18N["en-IN"];
    if (isBusy) return;

    setIsBusy(true);
    setStatus({
      message: strings.pushDeleting || fallback.pushDeleting,
      type: "loading",
    });

    try {
      if (supported) {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (subscription) {
          await unsubscribePush(subscription.endpoint);
          await subscription.unsubscribe();
        }
      }

      savePushEnabledPreference(false);
      setIsEnabled(false);
      lastSyncKeyRef.current = "";
      setStatus({
        message: strings.pushDeletedSuccess || fallback.pushDeletedSuccess,
        type: "info",
      });
    } catch (error) {
      setStatus({
        message: error.message || strings.pushDeleteFailed || fallback.pushDeleteFailed,
        type: "error",
      });
    } finally {
      setIsBusy(false);
    }
  }, [isBusy, strings, supported]);

  // Keep server deadline dates in sync while opted in (never sends notice text/titles/amounts).
  useEffect(() => {
    if (!isEnabled || !supported) return;
    const syncKey = JSON.stringify([dates, currentLang, genericMessage]);
    if (lastSyncKeyRef.current === syncKey) return;

    let cancelled = false;
    (async () => {
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (!subscription || cancelled) return;

        try {
          await syncPushDates({
            endpoint: subscription.endpoint,
            dates,
            message: genericMessage,
            languageCode: currentLang,
          });
        } catch (err) {
          if (err?.status === 404) {
            await subscribePush({
              subscription: subscription.toJSON(),
              dates,
              message: genericMessage,
              languageCode: currentLang,
            });
          } else {
            throw err;
          }
        }
        if (!cancelled) {
          lastSyncKeyRef.current = syncKey;
        }
      } catch {
        // Silent background sync failure; user can toggle off/on to retry.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [currentLang, dates, genericMessage, isEnabled, supported]);

  return {
    isEnabled,
    isBusy,
    status,
    supported,
    iosNeedsInstall,
    dateCount: dates.length,
    enableReminders,
    disableAndDelete,
  };
}
