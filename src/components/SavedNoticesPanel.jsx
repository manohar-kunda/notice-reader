import { useEffect } from "react";
import { I18N } from "../i18n/strings.js";
import { ReminderSettings } from "./ReminderSettings.jsx";
import { SavedNoticeItem } from "./SavedNoticeItem.jsx";
import { StatusBanner } from "./StatusBanner.jsx";

export function SavedNoticesPanel({
  hidden,
  currentLang,
  strings,
  saved,
  reminders,
  onOpenNotice,
}) {
  const fallback = I18N["en-IN"];
  const {
    allNotices,
    activeNotices,
    doneNotices,
    storageStatus,
    pendingDeleteId,
    setPendingDeleteId,
    pendingDeleteAll,
    setPendingDeleteAll,
    toggleDone,
    deleteOne,
    deleteAll,
    translateMissingTitles,
    getDisplayTitle,
  } = saved;

  useEffect(() => {
    if (!hidden) {
      translateMissingTitles(currentLang);
    }
  }, [hidden, currentLang, allNotices, translateMissingTitles]);

  return (
    <section
      id="panel-saved"
      className="panel"
      role="tabpanel"
      aria-labelledby="tab-saved"
      hidden={hidden}
    >
      <div className="saved-header">
        <h2 id="saved-heading" className="saved-heading" dir="auto">
          {strings.myNotices || fallback.myNotices}
        </h2>
        {allNotices.length > 0 && (
          <button
            id="delete-all-btn"
            className="delete-all-btn"
            type="button"
            onClick={() => {
              setPendingDeleteId(null);
              setPendingDeleteAll(true);
            }}
          >
            {strings.deleteAll || fallback.deleteAll}
          </button>
        )}
      </div>

      {pendingDeleteAll && allNotices.length > 0 && (
        <div
          id="delete-all-confirm"
          className="confirm-bar confirm-bar-top"
          role="alertdialog"
          aria-labelledby="delete-all-confirm-msg"
        >
          <span id="delete-all-confirm-msg" dir="auto">
            {strings.confirmDeleteAllMsg || fallback.confirmDeleteAllMsg}
          </span>
          <div className="confirm-bar-actions">
            <button
              id="delete-all-yes-btn"
              className="confirm-btn is-confirm-danger"
              type="button"
              onClick={deleteAll}
            >
              {strings.confirmDelete || fallback.confirmDelete}
            </button>
            <button
              id="delete-all-cancel-btn"
              className="secondary-btn confirm-btn"
              type="button"
              onClick={() => setPendingDeleteAll(false)}
            >
              {strings.cancel || fallback.cancel}
            </button>
          </div>
        </div>
      )}

      <StatusBanner message={storageStatus.message} type={storageStatus.type} />

      <ReminderSettings strings={strings} reminders={reminders} />

      {activeNotices.length === 0 ? (
        <p id="saved-empty" className="saved-empty" dir="auto">
          {strings.noSavedNotices || fallback.noSavedNotices}
        </p>
      ) : (
        <ul id="saved-list" className="saved-list">
          {activeNotices.map((item) => (
            <SavedNoticeItem
              key={item.id}
              item={item}
              displayTitle={getDisplayTitle(item)}
              currentLang={currentLang}
              strings={strings}
              isConfirmingDelete={pendingDeleteId === item.id}
              onOpen={onOpenNotice}
              onToggleDone={toggleDone}
              onRequestDelete={(id) => {
                setPendingDeleteAll(false);
                setPendingDeleteId((prev) => (prev === id ? null : id));
              }}
              onCancelDelete={() => setPendingDeleteId(null)}
              onConfirmDelete={deleteOne}
            />
          ))}
        </ul>
      )}

      {doneNotices.length > 0 && (
        <div id="saved-done-section" className="saved-done-section">
          <h3 id="saved-done-heading" className="saved-done-heading" dir="auto">
            {strings.doneSection || fallback.doneSection}
          </h3>
          <ul id="saved-done-list" className="saved-list">
            {doneNotices.map((item) => (
              <SavedNoticeItem
                key={item.id}
                item={item}
                displayTitle={getDisplayTitle(item)}
                currentLang={currentLang}
                strings={strings}
                isConfirmingDelete={pendingDeleteId === item.id}
                onOpen={onOpenNotice}
                onToggleDone={toggleDone}
                onRequestDelete={(id) => {
                  setPendingDeleteAll(false);
                  setPendingDeleteId((prev) => (prev === id ? null : id));
                }}
                onCancelDelete={() => setPendingDeleteId(null)}
                onConfirmDelete={deleteOne}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
