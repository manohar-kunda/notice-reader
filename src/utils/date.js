import { I18N } from "../i18n/strings.js";

const MONTH_MAP = {
  jan: 1, january: 1,
  feb: 2, february: 2,
  mar: 3, march: 3,
  apr: 4, april: 4,
  may: 5,
  jun: 6, june: 6,
  jul: 7, july: 7,
  aug: 8, august: 8,
  sep: 9, sept: 9, september: 9,
  oct: 10, october: 10,
  nov: 11, november: 11,
  dec: 12, december: 12,
};

export function pad2(n) {
  return String(n).padStart(2, "0");
}

export function isValidCalendarDate(year, month, day) {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) {
    return false;
  }
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return false;
  }
  const d = new Date(Date.UTC(year, month - 1, day));
  return (
    d.getUTCFullYear() === year &&
    d.getUTCMonth() === month - 1 &&
    d.getUTCDate() === day
  );
}

function normalizeTwoDigitYear(y) {
  return y < 100 ? 2000 + y : y;
}

export function formatIsoDate(dateObj) {
  if (!dateObj) return null;
  return `${dateObj.year}-${pad2(dateObj.month)}-${pad2(dateObj.day)}`;
}

export function parseIsoDate(isoStr) {
  if (typeof isoStr !== "string") return null;
  const m = isoStr.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
}

export function parseDeadlineDate(raw) {
  if (typeof raw !== "string") return null;
  const text = raw.trim();
  if (!text) return null;

  // 1) ISO: YYYY-MM-DD or YYYY/MM/DD
  let m = text.match(/\b(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  // 2) DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY (or 2-digit year)
  m = text.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})\b/);
  if (m) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const year = normalizeTwoDigitYear(Number(m[3]));
    const day = b > 12 && a <= 12 ? b : a;
    const month = b > 12 && a <= 12 ? a : b;
    return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
  }

  // 3) DD MMM(M)[,] YYYY
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s-]+([A-Za-z]{3,9}),?[\s-]+(\d{2,4})\b/);
  if (m) {
    const month = MONTH_MAP[m[2].toLowerCase()];
    if (month) {
      const day = Number(m[1]);
      const year = normalizeTwoDigitYear(Number(m[3]));
      return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
    }
  }

  // 4) MMM(M) DD[,] YYYY
  m = text.match(/\b([A-Za-z]{3,9})[\s-]+(\d{1,2})(?:st|nd|rd|th)?,?[\s-]+(\d{2,4})\b/);
  if (m) {
    const month = MONTH_MAP[m[1].toLowerCase()];
    if (month) {
      const day = Number(m[2]);
      const year = normalizeTwoDigitYear(Number(m[3]));
      return isValidCalendarDate(year, month, day) ? { year, month, day } : null;
    }
  }

  // 5) DD MMM(M) or MMM(M) DD without year
  m = text.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+([A-Za-z]{3,9})\b/);
  let monthNoYear = m ? MONTH_MAP[m[2].toLowerCase()] : null;
  let dayNoYear = m ? Number(m[1]) : null;
  if (!monthNoYear) {
    m = text.match(/\b([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\b/);
    monthNoYear = m ? MONTH_MAP[m[1].toLowerCase()] : null;
    dayNoYear = m ? Number(m[2]) : null;
  }
  if (monthNoYear && dayNoYear) {
    const now = new Date();
    const todayKey =
      now.getFullYear() * 10000 + (now.getMonth() + 1) * 100 + now.getDate();
    const startYear = now.getFullYear();
    for (let offset = 0; offset <= 4; offset += 1) {
      const candidateYear = startYear + offset;
      if (!isValidCalendarDate(candidateYear, monthNoYear, dayNoYear)) {
        continue;
      }
      const candidateKey = candidateYear * 10000 + monthNoYear * 100 + dayNoYear;
      if (candidateKey >= todayKey) {
        return { year: candidateYear, month: monthNoYear, day: dayNoYear };
      }
    }
  }

  return null;
}

export function getDeadlineCountdownInfo(dateObj, strings = I18N["en-IN"]) {
  if (!dateObj) return null;
  const fallback = I18N["en-IN"];
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const dueUtc = Date.UTC(dateObj.year, dateObj.month - 1, dateObj.day);
  const diffDays = Math.round((dueUtc - todayUtc) / 86400000);

  if (diffDays > 0) {
    return {
      text:
        diffDays === 1
          ? strings.dayLeft || fallback.dayLeft
          : `${diffDays} ${strings.daysLeft || fallback.daysLeft}`,
      className: "is-upcoming",
    };
  }
  if (diffDays === 0) {
    return { text: strings.dueToday || fallback.dueToday, className: "is-today" };
  }
  return { text: strings.datePassed || fallback.datePassed, className: "is-passed" };
}

export function formatSavedDate(isoStr, langCode) {
  if (!isoStr) return "";
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return d.toLocaleDateString(langCode, { day: "numeric", month: "short", year: "numeric" });
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

export function formatIcsDate(dateObj) {
  return `${dateObj.year}${pad2(dateObj.month)}${pad2(dateObj.day)}`;
}

export function nextDay(dateObj) {
  const d = new Date(Date.UTC(dateObj.year, dateObj.month - 1, dateObj.day + 1));
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
  };
}

export function escapeIcsText(value) {
  return String(value || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,");
}

export function downloadIcsReminderFile(dateObj, displayedCard, description) {
  if (!dateObj || !displayedCard) return;

  const startStr = formatIcsDate(dateObj);
  const endStr = formatIcsDate(nextDay(dateObj));
  const now = new Date();
  const stampStr =
    `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}` +
    `T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const uid = `notice-${startStr}-${Math.random().toString(36).slice(2, 10)}@notice-reader`;
  const title = displayedCard.what_it_is
    ? `Notice: ${displayedCard.what_it_is}`
    : "Notice deadline";

  const icsLines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Notice Reader//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${stampStr}`,
    `DTSTART;VALUE=DATE:${startStr}`,
    `DTEND;VALUE=DATE:${endStr}`,
    `SUMMARY:${escapeIcsText(title)}`,
    `DESCRIPTION:${escapeIcsText(description)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${escapeIcsText(title)}`,
    "TRIGGER:-P1D",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  const blob = new Blob([icsLines.join("\r\n") + "\r\n"], {
    type: "text/calendar;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `notice-reminder-${startStr}.ics`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
