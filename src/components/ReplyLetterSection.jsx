import { useRef } from "react";
import { I18N } from "../i18n/strings.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function ReplyLetterSection({ strings, reply }) {
  const fallback = I18N["en-IN"];
  const localTextareaRef = useRef(null);
  const enTextareaRef = useRef(null);

  const {
    isOpen,
    setIsOpen,
    requestType,
    setRequestType,
    details,
    updateDetail,
    isGenerating,
    status,
    letterEn,
    setLetterEn,
    letterLocal,
    setLetterLocal,
    showLocalBox,
    hasDraft,
    copiedWhich,
    generate,
    copyText,
  } = reply;

  const choices = [
    { id: "reply-choice-more-time", type: "more_time", label: strings.replyMoreTime || fallback.replyMoreTime },
    { id: "reply-choice-wrong-amount", type: "wrong_amount", label: strings.replyWrongAmount || fallback.replyWrongAmount },
    { id: "reply-choice-ask-details", type: "ask_details", label: strings.replyAskDetails || fallback.replyAskDetails },
  ];

  return (
    <div id="reply-section" className="reply-section">
      <button
        id="reply-toggle-btn"
        className="reply-toggle-btn"
        type="button"
        aria-expanded={isOpen}
        aria-controls="reply-panel"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <span aria-hidden="true">✉</span>
        <span id="reply-toggle-label" dir="auto">
          {strings.writeRequest || fallback.writeRequest}
        </span>
      </button>

      {isOpen && (
        <div id="reply-panel" className="reply-panel">
          <p id="reply-note" className="reply-note" dir="auto">
            {strings.replyNote || fallback.replyNote}
          </p>

          <div className="reply-choices" role="radiogroup" aria-labelledby="reply-toggle-label">
            {choices.map((c) => {
              const active = requestType === c.type;
              return (
                <button
                  key={c.type}
                  id={c.id}
                  className={active ? "reply-choice-btn is-active" : "reply-choice-btn"}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  dir="auto"
                  disabled={isGenerating}
                  onClick={() => setRequestType(c.type)}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <form
            id="reply-form"
            className="reply-fields"
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              generate();
            }}
          >
            <div className="reply-field">
              <label id="lbl-reply-name" htmlFor="reply-name" dir="auto">
                {strings.replyNameLabel || fallback.replyNameLabel}
              </label>
              <input
                id="reply-name"
                type="text"
                maxLength={120}
                dir="auto"
                placeholder={strings.replyNamePlaceholder || fallback.replyNamePlaceholder}
                value={details.full_name}
                onChange={(e) => updateDetail("full_name", e.target.value)}
              />
            </div>

            <div className="reply-field">
              <label id="lbl-reply-ref" htmlFor="reply-ref" dir="auto">
                {strings.replyRefLabel || fallback.replyRefLabel}
              </label>
              <input
                id="reply-ref"
                type="text"
                maxLength={100}
                dir="auto"
                placeholder={strings.replyRefPlaceholder || fallback.replyRefPlaceholder}
                value={details.reference_number}
                onChange={(e) => updateDetail("reference_number", e.target.value)}
              />
            </div>

            <div className="reply-field">
              <label id="lbl-reply-phone" htmlFor="reply-phone" dir="auto">
                {strings.replyPhoneLabel || fallback.replyPhoneLabel}
              </label>
              <input
                id="reply-phone"
                type="tel"
                maxLength={40}
                dir="auto"
                placeholder={strings.replyPhonePlaceholder || fallback.replyPhonePlaceholder}
                value={details.phone}
                onChange={(e) => updateDetail("phone", e.target.value)}
              />
            </div>

            {requestType === "more_time" && (
              <div id="reply-field-date" className="reply-field">
                <label id="lbl-reply-date" htmlFor="reply-date" dir="auto">
                  {strings.replyDateLabel || fallback.replyDateLabel}
                </label>
                <input
                  id="reply-date"
                  type="text"
                  maxLength={60}
                  dir="auto"
                  placeholder={strings.replyDatePlaceholder || fallback.replyDatePlaceholder}
                  value={details.requested_date}
                  onChange={(e) => updateDetail("requested_date", e.target.value)}
                />
              </div>
            )}

            {requestType === "wrong_amount" && (
              <div id="reply-field-amount" className="reply-field">
                <label id="lbl-reply-amount" htmlFor="reply-amount" dir="auto">
                  {strings.replyAmountLabel || fallback.replyAmountLabel}
                </label>
                <input
                  id="reply-amount"
                  type="text"
                  maxLength={60}
                  dir="auto"
                  placeholder={strings.replyAmountPlaceholder || fallback.replyAmountPlaceholder}
                  value={details.correct_amount}
                  onChange={(e) => updateDetail("correct_amount", e.target.value)}
                />
              </div>
            )}

            <div className="reply-field">
              <label id="lbl-reply-note-input" htmlFor="reply-note-input" dir="auto">
                {strings.replyNoteLabel || fallback.replyNoteLabel}
              </label>
              <textarea
                id="reply-note-input"
                maxLength={500}
                dir="auto"
                placeholder={strings.replyNotePlaceholder || fallback.replyNotePlaceholder}
                value={details.reason_or_note}
                onChange={(e) => updateDetail("reason_or_note", e.target.value)}
              />
            </div>

            <button id="reply-generate-btn" type="submit" disabled={isGenerating} dir="auto">
              {strings.replyGenerate || fallback.replyGenerate}
            </button>
          </form>

          <StatusBanner message={status.message} type={status.type} extraClass="card-status" />

          {hasDraft && (
            <div id="reply-output" className="reply-output">
              <p id="reply-draft-warning" className="reply-draft-warning" dir="auto">
                {strings.replyDraftWarning || fallback.replyDraftWarning}
              </p>

              {showLocalBox && (
                <div id="reply-local-box" className="reply-letter-box">
                  <div className="reply-letter-header">
                    <p id="reply-local-title" className="reply-letter-title" dir="auto">
                      {strings.replyLocalTitle || fallback.replyLocalTitle}
                    </p>
                    <button
                      id="reply-copy-local-btn"
                      className="reply-copy-btn"
                      type="button"
                      dir="auto"
                      onClick={() => copyText("local", letterLocal, localTextareaRef.current)}
                    >
                      {copiedWhich === "local"
                        ? strings.replyCopied || fallback.replyCopied
                        : strings.replyCopy || fallback.replyCopy}
                    </button>
                  </div>
                  <textarea
                    ref={localTextareaRef}
                    id="reply-letter-local"
                    className="reply-letter-textarea"
                    dir="auto"
                    value={letterLocal}
                    onChange={(e) => setLetterLocal(e.target.value)}
                  />
                </div>
              )}

              <div id="reply-en-box" className="reply-letter-box">
                <div className="reply-letter-header">
                  <p id="reply-en-title" className="reply-letter-title" dir="auto">
                    {strings.replyEnglishTitle || fallback.replyEnglishTitle}
                  </p>
                  <button
                    id="reply-copy-en-btn"
                    className="reply-copy-btn"
                    type="button"
                    dir="auto"
                    onClick={() => copyText("en", letterEn, enTextareaRef.current)}
                  >
                    {copiedWhich === "en"
                      ? strings.replyCopied || fallback.replyCopied
                      : strings.replyCopy || fallback.replyCopy}
                  </button>
                </div>
                <textarea
                  ref={enTextareaRef}
                  id="reply-letter-en"
                  className="reply-letter-textarea"
                  dir="ltr"
                  value={letterEn}
                  onChange={(e) => setLetterEn(e.target.value)}
                />
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
