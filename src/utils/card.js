import { SPEAK_MAX_LENGTH } from "./constants.js";
import { parseIsoDate } from "./date.js";
import { I18N } from "../i18n/strings.js";

export function normalizeCardForStorage(card) {
  const docs = Array.isArray(card?.documents_needed)
    ? card.documents_needed
        .filter((item) => typeof item === "string" && item.trim())
        .map((item) => item.trim())
    : null;
  return {
    sender: typeof card?.sender === "string" && card.sender.trim() ? card.sender.trim() : null,
    what_it_is:
      typeof card?.what_it_is === "string" && card.what_it_is.trim()
        ? card.what_it_is.trim()
        : null,
    action_required:
      typeof card?.action_required === "string" && card.action_required.trim()
        ? card.action_required.trim()
        : null,
    deadline:
      typeof card?.deadline === "string" && card.deadline.trim() ? card.deadline.trim() : null,
    amount: typeof card?.amount === "string" && card.amount.trim() ? card.amount.trim() : null,
    documents_needed: docs && docs.length > 0 ? docs : null,
    asks_for_otp_pin_or_link_payment: card?.asks_for_otp_pin_or_link_payment === true,
  };
}

function normalizeForFingerprint(value) {
  return String(value || "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

export function buildNoticeFingerprint(card, resolvedDeadlineIso) {
  const clean = normalizeCardForStorage(card);
  const docs = clean.documents_needed
    ? clean.documents_needed.map(normalizeForFingerprint).sort()
    : [];
  return JSON.stringify([
    normalizeForFingerprint(clean.sender),
    normalizeForFingerprint(clean.what_it_is),
    normalizeForFingerprint(clean.action_required),
    normalizeForFingerprint(clean.deadline),
    normalizeForFingerprint(clean.amount),
    docs,
    clean.asks_for_otp_pin_or_link_payment,
    resolvedDeadlineIso || "",
  ]);
}

export function sortSavedNotices(notices) {
  return [...notices].sort((a, b) => {
    const aDate = parseIsoDate(a.resolved_deadline);
    const bDate = parseIsoDate(b.resolved_deadline);
    if (aDate && bDate) {
      const cmp = a.resolved_deadline.localeCompare(b.resolved_deadline);
      if (cmp !== 0) return cmp;
    } else if (aDate && !bDate) {
      return -1;
    } else if (!aDate && bDate) {
      return 1;
    }
    return String(b.saved_at || "").localeCompare(String(a.saved_at || ""));
  });
}

export function getSavedNoticeSourceTitle(item) {
  return (
    (item?.card?.what_it_is && item.card.what_it_is.trim()) ||
    (item?.card?.action_required && item.card.action_required.trim()) ||
    null
  );
}

export function buildShareText(card, strings = I18N["en-IN"]) {
  const fallback = I18N["en-IN"];
  const notMentioned = strings.notMentioned || fallback.notMentioned;
  const docs = Array.isArray(card?.documents_needed)
    ? card.documents_needed.filter((item) => typeof item === "string" && item.trim())
    : [];
  const carryValue = docs.length ? docs.join(", ") : notMentioned;

  const lines = [];
  if (card?.asks_for_otp_pin_or_link_payment === true) {
    lines.push(`⚠ ${strings.verifyWarning || fallback.verifyWarning}`);
    lines.push("");
  }
  if (card?.sender && card.sender.trim()) {
    lines.push(card.sender.trim());
  }
  lines.push(`${strings.what || fallback.what}: ${card?.what_it_is || notMentioned}`);
  lines.push(`${strings.action || fallback.action}: ${card?.action_required || notMentioned}`);
  lines.push(`${strings.deadline || fallback.deadline}: ${card?.deadline || notMentioned}`);
  lines.push(`${strings.amount || fallback.amount}: ${card?.amount || notMentioned}`);
  lines.push(`${strings.carry || fallback.carry}: ${carryValue}`);
  lines.push("");
  lines.push(strings.disclaimer || fallback.disclaimer);
  return lines.join("\n");
}

export function buildSpeechText(card, strings = I18N["en-IN"]) {
  const fallback = I18N["en-IN"];
  const notMentioned = strings.notMentioned || fallback.notMentioned;
  const docs = Array.isArray(card?.documents_needed)
    ? card.documents_needed.filter((item) => typeof item === "string" && item.trim())
    : [];
  const carryValue = docs.length ? docs.join(", ") : notMentioned;

  const parts = [];
  if (card?.asks_for_otp_pin_or_link_payment === true) {
    parts.push(strings.verifyWarning || fallback.verifyWarning);
  }
  if (card?.sender && card.sender.trim()) {
    parts.push(card.sender.trim());
  }
  parts.push(`${strings.what || fallback.what}: ${card?.what_it_is || notMentioned}.`);
  parts.push(`${strings.action || fallback.action}: ${card?.action_required || notMentioned}.`);
  parts.push(`${strings.deadline || fallback.deadline}: ${card?.deadline || notMentioned}.`);
  parts.push(`${strings.amount || fallback.amount}: ${card?.amount || notMentioned}.`);
  parts.push(`${strings.carry || fallback.carry}: ${carryValue}.`);

  let full = parts.join(" ");
  if (full.length > SPEAK_MAX_LENGTH) {
    full = full.slice(0, SPEAK_MAX_LENGTH - 1).trim();
  }
  return full;
}

export function formatCardAsNoticeText(card) {
  if (!card || typeof card !== "object") return "";
  const lines = [];
  if (card.sender && String(card.sender).trim()) {
    lines.push(`Sender: ${String(card.sender).trim()}`);
  }
  if (card.what_it_is && String(card.what_it_is).trim()) {
    lines.push(`What it is: ${String(card.what_it_is).trim()}`);
  }
  if (card.action_required && String(card.action_required).trim()) {
    lines.push(`Action required: ${String(card.action_required).trim()}`);
  }
  if (card.deadline && String(card.deadline).trim()) {
    lines.push(`Deadline: ${String(card.deadline).trim()}`);
  }
  if (card.amount && String(card.amount).trim()) {
    lines.push(`Amount: ${String(card.amount).trim()}`);
  }
  if (Array.isArray(card.documents_needed) && card.documents_needed.length > 0) {
    const docs = card.documents_needed
      .filter((item) => typeof item === "string" && item.trim())
      .map((item) => item.trim());
    if (docs.length > 0) {
      lines.push(`Documents needed: ${docs.join(", ")}`);
    }
  }
  if (typeof card.asks_for_otp_pin_or_link_payment === "boolean") {
    lines.push(
      `Asks for OTP/PIN/password or payment link/QR: ${
        card.asks_for_otp_pin_or_link_payment ? "yes" : "no"
      }`
    );
  }
  return lines.join("\n");
}
