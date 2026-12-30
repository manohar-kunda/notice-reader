import { ASK_MAX_RECORD_SECONDS } from "./constants.js";

export function formatRecordTime(seconds) {
  const clamped = Math.max(0, Math.min(ASK_MAX_RECORD_SECONDS, Math.floor(seconds)));
  return `0:${String(clamped).padStart(2, "0")} / 0:${ASK_MAX_RECORD_SECONDS}`;
}

export function pickSupportedAudioMimeType() {
  if (
    typeof MediaRecorder === "undefined" ||
    typeof MediaRecorder.isTypeSupported !== "function"
  ) {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
    "audio/mp4",
    "audio/mpeg",
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return mime;
    }
  }
  return "";
}
