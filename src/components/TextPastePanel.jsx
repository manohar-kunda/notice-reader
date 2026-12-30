import { useState } from "react";
import { LANGUAGES, formatLanguageLabel } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { extractFromText } from "../services/api.js";
import { TEXT_MAX_LENGTH } from "../utils/constants.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function TextPastePanel({
  hidden,
  currentLang,
  strings,
  onSelectLanguage,
  onExtracted,
}) {
  const fallback = I18N["en-IN"];
  const [text, setText] = useState("");
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [status, setStatus] = useState({ message: "", type: "" });

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed) {
      setStatus({
        message: strings.pasteTextFirstError || fallback.pasteTextFirstError,
        type: "error",
      });
      return;
    }

    if (trimmed.length > TEXT_MAX_LENGTH) {
      setStatus({
        message: `Text must be ${TEXT_MAX_LENGTH} characters or fewer.`,
        type: "error",
      });
      return;
    }

    setIsAnalyzing(true);
    setStatus({
      message: strings.analyzingText || fallback.analyzingText,
      type: "loading",
    });

    try {
      const data = await extractFromText(trimmed);
      if (!data?.action_card || typeof data.action_card !== "object") {
        throw new Error(strings.couldNotBuildCard || fallback.couldNotBuildCard);
      }
      setStatus({ message: "", type: "" });
      await onExtracted(
        data.action_card,
        currentLang,
        data.source_language || "en-IN",
        trimmed
      );
    } catch (error) {
      setStatus({
        message: error.message || strings.somethingWentWrong || fallback.somethingWentWrong,
        type: "error",
      });
    } finally {
      setIsAnalyzing(false);
    }
  }

  return (
    <section
      id="panel-text"
      className="panel"
      role="tabpanel"
      aria-labelledby="tab-text"
      hidden={hidden}
    >
      <form id="text-form" noValidate onSubmit={handleSubmit}>
        <div className="field">
          <label id="lbl-notice-text" htmlFor="notice-text" dir="auto">
            {strings.lblNoticeText || fallback.lblNoticeText}
          </label>
          <textarea
            id="notice-text"
            name="text"
            maxLength={TEXT_MAX_LENGTH}
            dir="auto"
            placeholder={strings.textPlaceholder || fallback.textPlaceholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
            required
          />
          <div className="meta">
            <span id="char-count">{text.length}</span> / {TEXT_MAX_LENGTH}
          </div>
        </div>

        <div className="field">
          <label id="lbl-text-target-lang" htmlFor="text-target-lang" dir="auto">
            {strings.lblShowCardIn || fallback.lblShowCardIn}
          </label>
          <select
            id="text-target-lang"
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

        <button id="analyze-btn" type="submit" disabled={isAnalyzing} dir="auto">
          {strings.createActionCard || fallback.createActionCard}
        </button>
      </form>

      <StatusBanner message={status.message} type={status.type} />
    </section>
  );
}
