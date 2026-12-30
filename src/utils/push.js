export function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushSupported() {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export function isIosNonStandalone() {
  if (typeof window === "undefined") return false;
  const ua = window.navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    window.navigator.standalone === true;
  return isIos && !isStandalone;
}

export function collectActiveDeadlineDates(activeNotices) {
  const unique = new Set();
  for (const item of activeNotices || []) {
    if (
      item &&
      !item.done &&
      typeof item.resolved_deadline === "string" &&
      /^\d{4}-\d{2}-\d{2}$/.test(item.resolved_deadline)
    ) {
      unique.add(item.resolved_deadline);
    }
  }
  return Array.from(unique).sort().slice(0, 100);
}
