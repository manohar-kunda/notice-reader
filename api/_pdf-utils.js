// Lightweight magic-byte validation and PDF page counting without heavy dependencies.

const MAX_PDF_PAGES = 500; // Sarvam Document AI Extract limit per file/request

function hasJpegSignature(buffer) {
  return (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  );
}

function hasPngSignature(buffer) {
  return (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  );
}

function hasPdfSignature(buffer) {
  if (buffer.length < 5) return false;
  // Standard PDFs start with "%PDF-" at byte 0 (some generators add a tiny preamble within first 1024 bytes).
  const header = buffer.subarray(0, Math.min(buffer.length, 1024)).toString("latin1");
  return header.includes("%PDF-");
}

function matchesMimeSignature(buffer, mimeType) {
  if (!buffer || !buffer.length) return false;
  if (mimeType === "image/jpeg") return hasJpegSignature(buffer);
  if (mimeType === "image/png") return hasPngSignature(buffer);
  if (mimeType === "application/pdf") return hasPdfSignature(buffer);
  return false;
}

/**
 * Estimates the page count of a PDF buffer without external dependencies.
 * Checks both `/Type /Pages` `/Count N` entries and `/Type /Page` leaf objects.
 * Returns null if no page count markers are found (e.g. heavily compressed/encrypted PDFs).
 */
function countPdfPages(buffer) {
  if (!buffer || !buffer.length) return null;
  const text = buffer.toString("latin1");

  let maxPagesTreeCount = 0;
  const pagesTreeRegex = /\/Type\s*\/Pages\b[\s\S]{0,300}?\/Count\s+(\d+)\b/g;
  let match;
  while ((match = pagesTreeRegex.exec(text)) !== null) {
    const count = Number(match[1]);
    if (Number.isInteger(count) && count > maxPagesTreeCount) {
      maxPagesTreeCount = count;
    }
  }

  // Also check when /Count appears before /Type /Pages in the same dictionary
  const countBeforePagesRegex = /\/Count\s+(\d+)\b[\s\S]{0,300}?\/Type\s*\/Pages\b/g;
  while ((match = countBeforePagesRegex.exec(text)) !== null) {
    const count = Number(match[1]);
    if (Number.isInteger(count) && count > maxPagesTreeCount) {
      maxPagesTreeCount = count;
    }
  }

  const pageLeafMatches = text.match(/\/Type\s*\/Page(?!s)\b/g);
  const leafCount = pageLeafMatches ? pageLeafMatches.length : 0;

  if (maxPagesTreeCount > 0) {
    return maxPagesTreeCount;
  }
  if (leafCount > 0) {
    return leafCount;
  }
  return null;
}

module.exports = {
  MAX_PDF_PAGES,
  hasJpegSignature,
  hasPngSignature,
  hasPdfSignature,
  matchesMimeSignature,
  countPdfPages,
};
