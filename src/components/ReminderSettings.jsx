import { I18N } from "../i18n/strings.js";
import { StatusBanner } from "./StatusBanner.jsx";

export function ReminderSettings({ strings, reminders }) {
  const fallback = I18N["en-IN"];
  const {
    isEnabled,
    isBusy,
    status,
    supported,
    iosNeedsInstall,
    dateCount,
    enableReminders,
    disableAndDelete,
  } = reminders;

  return (
    <div id="reminder-settings" className="reminder-settings">
      <div className="reminder-settings-top">
        <p id="reminder-settings-title" className="reminder-settings-title" dir="auto">
          {strings.pushTitle || fallback.pushTitle}
        </p>
        <p id="reminder-settings-note" className="reminder-settings-note" dir="auto">
          {strings.pushPrivacyNote || fallback.pushPrivacyNote}
        </p>
      </div>

      {iosNeedsInstall && !isEnabled && (
        <p id="reminder-ios-note" className="reminder-ios-note" dir="auto">
          {strings.pushIosInstallFirst || fallback.pushIosInstallFirst}
        </p>
      )}

      <div className="reminder-settings-actions">
        {isEnabled ? (
          <button
            id="push-disable-btn"
            className="secondary-btn reminder-action-btn is-danger"
            type="button"
            disabled={isBusy}
            dir="auto"
            onClick={disableAndDelete}
          >
            {strings.pushDisableDelete || fallback.pushDisableDelete}
          </button>
        ) : (
          <button
            id="push-enable-btn"
            className="secondary-btn reminder-action-btn"
            type="button"
            disabled={isBusy || (!supported && !iosNeedsInstall)}
            dir="auto"
            onClick={enableReminders}
          >
            {strings.pushEnable || fallback.pushEnable}
          </button>
        )}
      </div>

      {isEnabled && (
        <p id="reminder-active-summary" className="reminder-active-summary" dir="auto">
          {`${strings.pushActiveSummary || fallback.pushActiveSummary}: ${dateCount}`}
        </p>
      )}

      <StatusBanner message={status.message} type={status.type} extraClass="card-status" />
    </div>
  );
}
