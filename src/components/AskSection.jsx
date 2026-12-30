import { isTtsSupported } from "../i18n/languages.js";
import { I18N } from "../i18n/strings.js";
import { formatRecordTime } from "../utils/audio.js";
import { ASK_MAX_LENGTH } from "../utils/constants.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function AskSection({ currentLang, strings, voiceAsk }) {
  const fallback = I18N["en-IN"];
  const ttsSupported = isTtsSupported(currentLang);
  const {
    questionInput,
    setQuestionInput,
    isRecording,
    elapsedSeconds,
    isBusy,
    status,
    lastQuestion,
    displayAnswer,
    player,
    toggleRecording,
    stopIfRecordingOrSubmit,
    playAnswer,
  } = voiceAsk;

  return (
    <div id="ask-section" className="ask-section">
      <p className="card-label" id="lbl-ask" dir="auto">
        {strings.askHeading || fallback.askHeading}
      </p>
      <p className="ask-note" id="ask-session-note" dir="auto">
        {strings.askSessionNote || fallback.askSessionNote}
      </p>
      <form
        id="ask-form"
        className="ask-form"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          stopIfRecordingOrSubmit();
        }}
      >
        <div className="ask-controls">
          <button
            id="ask-mic-btn"
            className={isRecording ? "ask-mic-btn is-recording" : "ask-mic-btn"}
            type="button"
            aria-pressed={isRecording}
            aria-label={strings.askRecordLabel || fallback.askRecordLabel}
            disabled={isBusy}
            onClick={toggleRecording}
          >
            <span id="ask-mic-icon" aria-hidden="true">
              {isRecording ? "■" : "🎤"}
            </span>
            <span id="ask-mic-label" dir="auto">
              {isRecording
                ? strings.askStopRecord || fallback.askStopRecord
                : strings.askSpeak || fallback.askSpeak}
            </span>
            {isRecording && (
              <span id="ask-timer" className="ask-timer">
                {formatRecordTime(elapsedSeconds)}
              </span>
            )}
          </button>
          <input
            id="ask-input"
            className="ask-input"
            type="text"
            maxLength={ASK_MAX_LENGTH}
            dir="auto"
            placeholder={strings.askInputPlaceholder || fallback.askInputPlaceholder}
            value={questionInput}
            disabled={isBusy}
            onChange={(e) => setQuestionInput(e.target.value)}
          />
        </div>
        <button id="ask-submit-btn" className="ask-submit-btn" type="submit" disabled={isBusy} dir="auto">
          {strings.askSubmit || fallback.askSubmit}
        </button>
      </form>

      <StatusBanner message={status.message} type={status.type} extraClass="card-status" />

      {displayAnswer && (
        <div id="ask-result" className="ask-result">
          <p id="ask-question-text" className="ask-question-text" dir="auto">
            {`${strings.askYouAsked || fallback.askYouAsked}: ${lastQuestion}`}
          </p>
          <p id="ask-answer-text" className="ask-answer-text" dir="auto">
            {displayAnswer}
          </p>
          {ttsSupported ? (
            <button
              id="ask-play-btn"
              className={player.isPlaying ? "ask-play-btn is-playing" : "ask-play-btn"}
              type="button"
              disabled={isBusy || player.isGenerating}
              onClick={playAnswer}
            >
              <span id="ask-play-icon" aria-hidden="true">
                {player.isPlaying ? "■" : "🔊"}
              </span>
              <span id="ask-play-label" dir="auto">
                {player.isPlaying
                  ? strings.stop || fallback.stop
                  : strings.askPlayAnswer || fallback.askPlayAnswer}
              </span>
            </button>
          ) : (
            <p id="ask-audio-unavailable" className="ask-audio-unavailable" dir="auto">
              {strings.audioUnavailable || fallback.audioUnavailable}
            </p>
          )}
          <div id="ask-audio-wrap" className="audio-wrap" hidden={!ttsSupported || !player.audioUrl}>
            <audio
              ref={player.audioRef}
              id="ask-audio-player"
              controls
              {...player.audioHandlers}
            />
          </div>
        </div>
      )}
    </div>
  );
}
