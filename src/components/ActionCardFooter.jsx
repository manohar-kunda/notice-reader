import { isTtsSupported } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { buildShareText, buildSpeechText } from "../utils/card.js";
import { downloadIcsReminderFile } from "../utils/date.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function ActionCardFooter({
  displayedCard,
  currentLang,
  strings,
  isTranslating,
  parsedDate,
  isSaved,
  saveStatus,
  onSaveNotice,
  cardAudio,
}) {
  const fallback = I18N["en-IN"];
  const ttsSupported = isTtsSupported(currentLang);
  const shareText = buildShareText(displayedCard, strings);
  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(shareText)}`;

  return (
    <div className="card-footer">
      {ttsSupported ? (
        <button
          id="listen-btn"
          className={cardAudio.isPlaying ? "listen-btn is-playing" : "listen-btn"}
          type="button"
          disabled={isTranslating || cardAudio.isGenerating}
          onClick={() =>
            cardAudio.playOrToggle({
              text: buildSpeechText(displayedCard, strings),
              langCode: currentLang,
              strings,
            })
          }
        >
          <span id="listen-icon" aria-hidden="true">
            {cardAudio.isPlaying ? "■" : "🔊"}
          </span>
          <span id="listen-label" dir="auto">
            {cardAudio.isPlaying
              ? strings.stop || fallback.stop
              : strings.listen || fallback.listen}
          </span>
        </button>
      ) : (
        <p id="audio-unavailable-msg" className="audio-unavailable">
          {strings.audioUnavailable || fallback.audioUnavailable}
        </p>
      )}

      <div className="save-btn-wrap">
        <button
          id="save-notice-btn"
          className={
            isSaved
              ? "card-action-btn save-notice-btn is-saved"
              : "card-action-btn save-notice-btn"
          }
          type="button"
          onClick={onSaveNotice}
        >
          <span id="save-notice-icon" aria-hidden="true">
            {isSaved ? "✓" : "🔖"}
          </span>
          <span id="save-notice-label" dir="auto">
            {isSaved ? strings.saved || fallback.saved : strings.saveNotice || fallback.saveNotice}
          </span>
        </button>
      </div>

      <StatusBanner message={saveStatus.message} type={saveStatus.type} extraClass="card-status" />

      <div
        id="card-footer-actions"
        className={parsedDate ? "card-footer-actions" : "card-footer-actions single"}
      >
        <a
          id="whatsapp-btn"
          className="card-action-btn whatsapp-btn"
          href={whatsappHref}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span aria-hidden="true">💬</span>
          <span id="whatsapp-label">{strings.shareWhatsapp || fallback.shareWhatsapp}</span>
        </a>
        {parsedDate && (
          <button
            id="reminder-btn"
            className="card-action-btn"
            type="button"
            onClick={() => downloadIcsReminderFile(parsedDate, displayedCard, shareText)}
          >
            <span aria-hidden="true">📅</span>
            <span id="reminder-label">{strings.addReminder || fallback.addReminder}</span>
          </button>
        )}
      </div>

      <StatusBanner
        message={cardAudio.status.message}
        type={cardAudio.status.type}
        extraClass="card-status"
      />

      <div id="audio-wrap" className="audio-wrap" hidden={!ttsSupported || !cardAudio.audioUrl}>
        <audio
          ref={cardAudio.audioRef}
          id="audio-player"
          controls
          {...cardAudio.audioHandlers}
        />
      </div>

      <p id="card-disclaimer" className="card-disclaimer" dir="auto">
        {strings.disclaimer || fallback.disclaimer}
      </p>
    </div>
  );
}
