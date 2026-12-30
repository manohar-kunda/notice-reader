import { useEffect, useRef } from "react";
import { LANGUAGES, formatLanguageLabel } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { getDeadlineCountdownInfo } from "../utils/date.js";
import { ActionCardFooter } from "./ActionCardFooter.jsx";
import { AskSection } from "./AskSection.jsx";
import { ReplyLetterSection } from "./ReplyLetterSection.jsx";
import { StatusBanner } from "./StatusBanner.jsx";

function FieldText({ id, value, emptyLabel, extraClass = "" }) {
  const hasValue = Boolean(value && String(value).trim());
  const cls = ["card-value", extraClass, hasValue ? "" : "is-empty"].filter(Boolean).join(" ");
  return (
    <p id={id} className={cls} dir="auto">
      {hasValue ? String(value).trim() : emptyLabel}
    </p>
  );
}

export function ActionCard({
  displayedCard,
  currentLang,
  strings,
  isTranslating,
  translateStatus,
  showRetryTranslate,
  scrollTick,
  parsedDate,
  isSaved,
  saveStatus,
  onSelectLanguage,
  onRetryTranslation,
  onSaveNotice,
  cardAudio,
  voiceAsk,
  replyLetter,
}) {
  const sectionRef = useRef(null);
  const fallback = I18N["en-IN"];

  useEffect(() => {
    if (scrollTick > 0 && sectionRef.current) {
      sectionRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [scrollTick]);

  if (!displayedCard) return null;

  const emptyLabel = strings.notMentioned || fallback.notMentioned;
  const docs = Array.isArray(displayedCard.documents_needed)
    ? displayedCard.documents_needed.filter((item) => typeof item === "string" && item.trim())
    : [];
  const countdown = getDeadlineCountdownInfo(parsedDate, strings);

  return (
    <section ref={sectionRef} id="card-section" className="card-section" aria-live="polite">
      <div className="card-toolbar">
        <label className="card-toolbar-label" id="card-toolbar-label" htmlFor="card-target-lang">
          {strings.cardLanguageLabel || fallback.cardLanguageLabel}
        </label>
        <div className="lang-select-wrap">
          <select
            id="card-target-lang"
            aria-labelledby="card-toolbar-label"
            value={currentLang}
            disabled={cardAudio.isGenerating}
            onChange={(e) => onSelectLanguage(e.target.value)}
          >
            {LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {formatLanguageLabel(lang)}
              </option>
            ))}
          </select>
        </div>
      </div>

      <StatusBanner message={translateStatus.message} type={translateStatus.type} />
      {showRetryTranslate && (
        <div id="translate-error-wrap">
          <button
            id="retry-translate-btn"
            className="retry-btn"
            type="button"
            onClick={onRetryTranslation}
          >
            {strings.retryTranslation || fallback.retryTranslation}
          </button>
        </div>
      )}

      <article
        id="action-card"
        className={isTranslating ? "action-card translating-overlay" : "action-card"}
      >
        {displayedCard.asks_for_otp_pin_or_link_payment === true && (
          <div id="verify-banner" className="verify-banner" role="alert">
            <span aria-hidden="true">⚠</span>
            <span id="verify-banner-text" dir="auto">
              {strings.verifyWarning || fallback.verifyWarning}
            </span>
          </div>
        )}

        <div className="card-body">
          <div className="card-row card-row-hero">
            {displayedCard.sender && displayedCard.sender.trim() && (
              <span id="card-sender" className="card-eyebrow" dir="auto">
                {displayedCard.sender.trim()}
              </span>
            )}
            <p className="card-label" id="lbl-what" dir="auto">
              {strings.what || fallback.what}
            </p>
            <FieldText
              id="val-what"
              value={displayedCard.what_it_is}
              emptyLabel={emptyLabel}
            />
          </div>

          <div className="card-row">
            <p className="card-label" id="lbl-action" dir="auto">
              {strings.action || fallback.action}
            </p>
            <FieldText
              id="val-action"
              value={displayedCard.action_required}
              emptyLabel={emptyLabel}
            />
          </div>

          <div className="card-grid-two">
            <div className="card-row">
              <p className="card-label" id="lbl-deadline" dir="auto">
                {strings.deadline || fallback.deadline}
              </p>
              <div className="deadline-row-content">
                <FieldText
                  id="val-deadline"
                  value={displayedCard.deadline}
                  emptyLabel={emptyLabel}
                  extraClass="is-deadline"
                />
                {countdown && (
                  <span id="deadline-countdown" className={`deadline-badge ${countdown.className}`}>
                    {countdown.text}
                  </span>
                )}
              </div>
            </div>
            <div className="card-row">
              <p className="card-label" id="lbl-amount" dir="auto">
                {strings.amount || fallback.amount}
              </p>
              <FieldText
                id="val-amount"
                value={displayedCard.amount}
                emptyLabel={emptyLabel}
                extraClass="is-amount"
              />
            </div>
          </div>

          <div className="card-row">
            <p className="card-label" id="lbl-carry" dir="auto">
              {strings.carry || fallback.carry}
            </p>
            {docs.length > 0 ? (
              <ul className="card-list" id="val-carry-list" dir="auto">
                {docs.map((doc, idx) => (
                  <li key={idx} dir="auto">
                    {doc.trim()}
                  </li>
                ))}
              </ul>
            ) : (
              <FieldText id="val-carry-empty" value={null} emptyLabel={emptyLabel} />
            )}
          </div>
        </div>

        <AskSection currentLang={currentLang} strings={strings} voiceAsk={voiceAsk} />

        <ReplyLetterSection strings={strings} reply={replyLetter} />

        <ActionCardFooter
          displayedCard={displayedCard}
          currentLang={currentLang}
          strings={strings}
          isTranslating={isTranslating}
          parsedDate={parsedDate}
          isSaved={isSaved}
          saveStatus={saveStatus}
          onSaveNotice={onSaveNotice}
          cardAudio={cardAudio}
        />
      </article>
    </section>
  );
}
