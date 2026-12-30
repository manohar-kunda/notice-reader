import { MAX_COMPRESSED_BYTES } from "./constants.js";

export function formatBytes(bytes) {
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function isPdfFile(file) {
  if (!file) return false;
  if (file.type === "application/pdf") return true;
  return /\.pdf$/i.test(file.name || "");
}

export function isSupportedImageFile(file) {
  if (!file) return false;
  if (file.type === "image/jpeg" || file.type === "image/png") return true;
  return /\.(jpe?g|png)$/i.test(file.name || "");
}

export function isSupportedUploadFile(file) {
  return isSupportedImageFile(file) || isPdfFile(file);
}

export function getNormalizedMimeType(file) {
  if (isPdfFile(file)) return "application/pdf";
  if (file.type === "image/png" || /\.png$/i.test(file.name || "")) {
    return "image/png";
  }
  return "image/jpeg";
}

function arrayBufferToLatin1(buffer) {
  const bytes = new Uint8Array(buffer);
  const chunks = [];
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    chunks.push(String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize)));
  }
  return chunks.join("");
}

export function hasPdfMagicBytes(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes.length < 5) return false;
  const headLen = Math.min(bytes.length, 1024);
  const head = String.fromCharCode.apply(null, bytes.subarray(0, headLen));
  return head.includes("%PDF-");
}

export function estimatePdfPageCount(buffer) {
  const text = arrayBufferToLatin1(buffer);
  let maxPagesTreeCount = 0;
  let match;

  const pagesTreeRegex = /\/Type\s*\/Pages\b[\s\S]{0,300}?\/Count\s+(\d+)\b/g;
  while ((match = pagesTreeRegex.exec(text)) !== null) {
    const count = Number(match[1]);
    if (Number.isInteger(count) && count > maxPagesTreeCount) {
      maxPagesTreeCount = count;
    }
  }

  const countBeforePagesRegex = /\/Count\s+(\d+)\b[\s\S]{0,300}?\/Type\s*\/Pages\b/g;
  while ((match = countBeforePagesRegex.exec(text)) !== null) {
    const count = Number(match[1]);
    if (Number.isInteger(count) && count > maxPagesTreeCount) {
      maxPagesTreeCount = count;
    }
  }

  const pageLeafMatches = text.match(/\/Type\s*\/Page(?!s)\b/g);
  const leafCount = pageLeafMatches ? pageLeafMatches.length : 0;

  if (maxPagesTreeCount > 0) return maxPagesTreeCount;
  if (leafCount > 0) return leafCount;
  return null;
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const commaIndex = result.indexOf(",");
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => reject(new Error("Failed to read file."));
    reader.readAsDataURL(blob);
  });
}

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not decode the selected image."));
    };
    img.src = objectUrl;
  });
}

function canvasToBlob(canvas, type, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Failed to compress image."));
          return;
        }
        resolve(blob);
      },
      type,
      quality
    );
  });
}

export async function compressImageUnderLimit(file) {
  const originalMime = getNormalizedMimeType(file);
  if (file.size <= MAX_COMPRESSED_BYTES) {
    return { blob: file, mimeType: originalMime, wasCompressed: false };
  }

  const img = await loadImageElement(file);
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Browser canvas compression is unavailable.");
  }

  const maxDimensions = [2048, 1600, 1280, 1024, 800];
  const qualities = [0.85, 0.75, 0.65, 0.55, 0.45, 0.35];

  for (const maxDim of maxDimensions) {
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth, img.naturalHeight));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.width = width;
    canvas.height = height;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);

    for (const quality of qualities) {
      const blob = await canvasToBlob(canvas, "image/jpeg", quality);
      if (blob.size <= MAX_COMPRESSED_BYTES) {
        return { blob, mimeType: "image/jpeg", wasCompressed: true };
      }
    }
  }

  throw new Error("Could not compress this photo under 3 MB. Please try a smaller image.");
}
