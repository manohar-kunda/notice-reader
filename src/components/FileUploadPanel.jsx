import { useEffect, useRef, useState } from "react";
import { LANGUAGES, formatLanguageLabel } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { getExtractStatus, startExtractJob } from "../services/api.js";
import {
  HARD_LIMIT_BYTES,
  MAX_PDF_PAGES,
  MAX_POLL_ATTEMPTS,
  POLL_INTERVAL_MS,
} from "../utils/constants.js";
import {
  blobToBase64,
  compressImageUnderLimit,
  estimatePdfPageCount,
  formatBytes,
  hasPdfMagicBytes,
  isPdfFile,
  isSupportedUploadFile,
} from "../utils/file.js";
import { sleep } from "../utils/translateHelpers.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function FileUploadPanel({
  hidden,
  currentLang,
  strings,
  onSelectLanguage,
  onExtracted,
}) {
  const fallback = I18N["en-IN"];
  const fileInputRef = useRef(null);
  const cameraInputRef = useRef(null);
  const previewUrlRef = useRef(null);
  const pollControllerRef = useRef(null);

  const [docLang, setDocLang] = useState("en-IN");
  const [preparedFile, setPreparedFile] = useState(null);
  const [previewInfo, setPreviewInfo] = useState(null); // { kind: "img"|"pdf", url?, name?, meta }
  const [status, setStatus] = useState({ message: "", type: "" });
  const [isExtracting, setIsExtracting] = useState(false);

  const revokePreviewUrl = () => {
    if (previewUrlRef.current) {
      URL.revokeObjectURL(previewUrlRef.current);
      previewUrlRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      revokePreviewUrl();
      if (pollControllerRef.current) {
        pollControllerRef.current.abort();
      }
    };
  }, []);

  async function handleSelectedFile(file) {
    if (!file) return;

    setPreparedFile(null);
    setPreviewInfo(null);
    revokePreviewUrl();

    if (!isSupportedUploadFile(file)) {
      setStatus({
        message: strings.chooseJpgPngError || fallback.chooseJpgPngError,
        type: "error",
      });
      return;
    }

    setStatus({
      message: strings.preparingImage || fallback.preparingImage,
      type: "loading",
    });

    try {
      if (isPdfFile(file)) {
        if (file.size > HARD_LIMIT_BYTES) {
          throw new Error(
            `${strings.pdfTooLargeError || fallback.pdfTooLargeError} (${formatBytes(file.size)})`
          );
        }

        const buffer = await file.arrayBuffer();
        if (!hasPdfMagicBytes(buffer)) {
          throw new Error(strings.invalidPdfError || fallback.invalidPdfError);
        }

        const pageCount = estimatePdfPageCount(buffer);
        if (pageCount !== null && pageCount > MAX_PDF_PAGES) {
          const pagesText = `${pageCount} ${strings.pagesLabel || fallback.pagesLabel}`;
          throw new Error(
            `${strings.pdfTooManyPagesError || fallback.pdfTooManyPagesError} (${pagesText})`
          );
        }

        const base64 = await blobToBase64(file);
        setPreparedFile({
          base64,
          mimeType: "application/pdf",
          size: file.size,
          pageCount,
        });

        const metaParts = [
          `${strings.previewReady || fallback.previewReady}: ${formatBytes(file.size)} (PDF)`,
        ];
        if (pageCount !== null) {
          const unit =
            pageCount === 1
              ? strings.pageLabel || fallback.pageLabel
              : strings.pagesLabel || fallback.pagesLabel;
          metaParts.push(`${pageCount} ${unit}`);
        }

        setPreviewInfo({
          kind: "pdf",
          name: file.name || "notice.pdf",
          meta: metaParts.join(" · "),
        });
        setStatus({ message: "", type: "" });
        return;
      }

      const { blob, mimeType, wasCompressed } = await compressImageUnderLimit(file);
      if (blob.size > HARD_LIMIT_BYTES) {
        throw new Error("Compressed image must be 3 MB or smaller.");
      }

      const base64 = await blobToBase64(blob);
      setPreparedFile({ base64, mimeType, size: blob.size });

      const objectUrl = URL.createObjectURL(blob);
      previewUrlRef.current = objectUrl;
      setPreviewInfo({
        kind: "img",
        url: objectUrl,
        meta: wasCompressed
          ? `${strings.previewOriginal || fallback.previewOriginal}: ${formatBytes(file.size)} → ${strings.previewCompressed || fallback.previewCompressed}: ${formatBytes(blob.size)}`
          : `${strings.previewReady || fallback.previewReady}: ${formatBytes(blob.size)} (${mimeType === "image/png" ? "PNG" : "JPG"})`,
      });
      setStatus({ message: "", type: "" });
    } catch (error) {
      setPreviewInfo(null);
      setStatus({
        message: error.message || strings.somethingWentWrong || fallback.somethingWentWrong,
        type: "error",
      });
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (!preparedFile) {
      setStatus({
        message: strings.uploadPhotoFirstError || fallback.uploadPhotoFirstError,
        type: "error",
      });
      return;
    }

    if (pollControllerRef.current) {
      pollControllerRef.current.abort();
    }
    const controller = new AbortController();
    pollControllerRef.current = controller;

    setIsExtracting(true);
    setStatus({
      message: strings.uploadingReading || fallback.uploadingReading,
      type: "loading",
    });

    try {
      const startData = await startExtractJob(
        {
          fileBase64: preparedFile.base64,
          mimeType: preparedFile.mimeType,
          language: docLang,
        },
        controller.signal
      );
      const jobId = startData.job_id;

      for (let attempt = 1; attempt <= MAX_POLL_ATTEMPTS; attempt += 1) {
        if (attempt > 1) {
          await sleep(POLL_INTERVAL_MS, controller.signal);
        }

        const statusData = await getExtractStatus(jobId, controller.signal);
        const jobStatus = statusData?.status;

        if (jobStatus === "completed" || jobStatus === "partially_completed") {
          setStatus(
            jobStatus === "partially_completed"
              ? { message: strings.partialResults || fallback.partialResults, type: "info" }
              : { message: "", type: "" }
          );
          await onExtracted(statusData.action_card || {}, currentLang, docLang);
          return;
        }

        if (jobStatus === "failed" || jobStatus === "rejected") {
          throw new Error(statusData?.error || `Extraction job ${jobStatus}.`);
        }

        setStatus({
          message: `${strings.readingNotice || fallback.readingNotice} (${jobStatus || "processing"})`,
          type: "loading",
        });
      }

      throw new Error(strings.readingTimeout || fallback.readingTimeout);
    } catch (error) {
      if (error?.name !== "AbortError") {
        setStatus({
          message: error.message || strings.somethingWentWrong || fallback.somethingWentWrong,
          type: "error",
        });
      }
    } finally {
      if (pollControllerRef.current === controller) {
        pollControllerRef.current = null;
      }
      setIsExtracting(false);
    }
  }

  return (
    <section
      id="panel-photo"
      className="panel"
      role="tabpanel"
      aria-labelledby="tab-photo"
      hidden={hidden}
    >
      <form id="extract-form" noValidate onSubmit={handleSubmit}>
        <div className="field">
          <label id="lbl-notice-photo" htmlFor="notice-photo" dir="auto">
            {strings.lblNoticePhoto || fallback.lblNoticePhoto}
          </label>
          <input
            ref={fileInputRef}
            id="notice-photo"
            className="file-input-hidden"
            type="file"
            accept="image/jpeg,image/png,application/pdf"
            onChange={(e) => handleSelectedFile(e.target.files?.[0])}
          />
          <input
            ref={cameraInputRef}
            id="notice-camera"
            className="file-input-hidden"
            type="file"
            accept="image/jpeg,image/png"
            capture="environment"
            onChange={(e) => handleSelectedFile(e.target.files?.[0])}
          />

          <div className="upload-actions">
            <button
              id="choose-photo-btn"
              className="secondary-btn"
              type="button"
              dir="auto"
              disabled={isExtracting}
              onClick={() => {
                if (fileInputRef.current) {
                  fileInputRef.current.value = "";
                  fileInputRef.current.click();
                }
              }}
            >
              {strings.choosePhoto || fallback.choosePhoto}
            </button>
            <button
              id="take-photo-btn"
              className="secondary-btn"
              type="button"
              dir="auto"
              disabled={isExtracting}
              onClick={() => {
                if (cameraInputRef.current) {
                  cameraInputRef.current.value = "";
                  cameraInputRef.current.click();
                }
              }}
            >
              {strings.takePhoto || fallback.takePhoto}
            </button>
          </div>
          <p id="photo-hint" className="hint" dir="auto">
            {strings.photoHint || fallback.photoHint}
          </p>

          {previewInfo && (
            <div id="preview-box" className="preview-box">
              {previewInfo.kind === "img" ? (
                <img id="preview-img" src={previewInfo.url} alt="Selected notice preview" />
              ) : (
                <div id="preview-pdf" className="preview-pdf">
                  <span className="preview-pdf-icon" aria-hidden="true">
                    📄
                  </span>
                  <span id="preview-pdf-name" dir="auto">
                    {previewInfo.name}
                  </span>
                </div>
              )}
              <p id="preview-meta" className="preview-meta" dir="auto">
                {previewInfo.meta}
              </p>
            </div>
          )}
        </div>

        <div className="field">
          <label id="lbl-extract-language" htmlFor="extract-language" dir="auto">
            {strings.lblDocLanguage || fallback.lblDocLanguage}
          </label>
          <select
            id="extract-language"
            name="language"
            value={docLang}
            onChange={(e) => setDocLang(e.target.value)}
          >
            <option value="indic">{strings.autoIndic || fallback.autoIndic}</option>
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {formatLanguageLabel(lang)}
              </option>
            ))}
          </select>
        </div>

        <div className="field">
          <label id="lbl-photo-target-lang" htmlFor="photo-target-lang" dir="auto">
            {strings.lblShowCardIn || fallback.lblShowCardIn}
          </label>
          <select
            id="photo-target-lang"
            value={currentLang}
            onChange={(e) => onSelectLanguage(e.target.value)}
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {formatLanguageLabel(lang)}
              </option>
            ))}
          </select>
        </div>

        <button id="extract-btn" type="submit" disabled={!preparedFile || isExtracting} dir="auto">
          {strings.extractActionCard || fallback.extractActionCard}
        </button>
      </form>

      <StatusBanner message={status.message} type={status.type} />
    </section>
  );
}
