import { useCallback, useEffect, useState } from "react";
import { dismissIosHint, isIosHintDismissed } from "../utils/storage.js";

function isStandaloneDisplay() {
  return (
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true
  );
}

function isIosDevice() {
  const ua = window.navigator.userAgent || "";
  return /iPhone|iPad|iPod/i.test(ua);
}

export function usePwaInstall() {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showIosHint, setShowIosHint] = useState(() => {
    if (isStandaloneDisplay()) return false;
    return isIosDevice() && !isIosHintDismissed();
  });

  useEffect(() => {
    function handleBeforeInstallPrompt(event) {
      event.preventDefault();
      if (!isStandaloneDisplay()) {
        setDeferredPrompt(event);
      }
    }

    function handleAppInstalled() {
      setDeferredPrompt(null);
      setShowIosHint(false);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    try {
      await deferredPrompt.userChoice;
    } catch {
      // Ignore dismissal errors
    }
    setDeferredPrompt(null);
  }, [deferredPrompt]);

  const dismissIosInstallHint = useCallback(() => {
    setShowIosHint(false);
    dismissIosHint();
  }, []);

  return {
    canInstall: Boolean(deferredPrompt),
    showIosHint,
    promptInstall,
    dismissIosInstallHint,
  };
}
