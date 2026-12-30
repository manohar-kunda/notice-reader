import { I18N } from "../i18n/strings.js";
import { formatSavedDate, getDeadlineCountdownInfo, parseIsoDate } from "../utils/date.js";

export function SavedNoticeItem({
  item,
  displayTitle,
  currentLang,
  strings,
  isConfirmingDelete,
  onOpen,
  onToggleDone,
  onRequestDelete,
  onCancelDelete,
  onConfirmDelete,
}) {
  const fallback = I18N["en-IN"];
  const isDone = Boolean(item.done);
  const countdown = getDeadlineCountdownInfo(parseIsoDate(item.resolved_deadline), strings);
  const savedDateStr = formatSavedDate(item.saved_at, currentLang);

  return (
    <li className={isDone ? "saved-item is-done" : "saved-item"}>
      <div className="saved-item-top">
        {item.card?.sender && item.card.sender.trim() && (
          <p className="saved-item-sender" dir="auto">
            {item.card.sender.trim()}
          </p>
        )}
        <p className="saved-item-title" dir="auto">
          {displayTitle}
        </p>
      </div>

      {(item.card?.deadline?.trim() || (countdown && !isDone) || item.card?.amount?.trim()) && (
        <div className="saved-item-meta">
          {item.card?.deadline && item.card.deadline.trim() && (
            <span className="saved-item-deadline" dir="auto">
              {item.card.deadline.trim()}
            </span>
          )}
          {countdown && !isDone && (
            <span className={`deadline-badge ${countdown.className}`}>{countdown.text}</span>
          )}
          {item.card?.amount && item.card.amount.trim() && (
            <span className="saved-item-amount" dir="auto">
              {item.card.amount.trim()}
            </span>
          )}
        </div>
      )}

      {savedDateStr && (
        <span className="saved-item-date">
          {`${strings.savedOn || fallback.savedOn}: ${savedDateStr}`}
        </span>
      )}

      <div className="saved-item-actions">
        <button
          type="button"
          className="secondary-btn saved-item-btn"
          onClick={() => onOpen(item)}
        >
          {strings.openNotice || fallback.openNotice}
        </button>
        <button
          type="button"
          className={
            isDone
              ? "secondary-btn saved-item-btn"
              : "secondary-btn saved-item-btn is-done-action"
          }
          onClick={() => onToggleDone(item.id, !isDone)}
        >
          {isDone ? strings.undo || fallback.undo : strings.markAsDone || fallback.markAsDone}
        </button>
        <button
          type="button"
          className="secondary-btn saved-item-btn is-danger"
          onClick={() => onRequestDelete(item.id)}
        >
          {strings.deleteNotice || fallback.deleteNotice}
        </button>
      </div>

      {isConfirmingDelete && (
        <div className="confirm-bar" role="alertdialog">
          <span dir="auto">{strings.confirmDeleteOneMsg || fallback.confirmDeleteOneMsg}</span>
          <div className="confirm-bar-actions">
            <button
              type="button"
              className="confirm-btn is-confirm-danger"
              onClick={() => onConfirmDelete(item.id)}
            >
              {strings.confirmDelete || fallback.confirmDelete}
            </button>
            <button
              type="button"
              className="secondary-btn confirm-btn"
              onClick={onCancelDelete}
            >
              {strings.cancel || fallback.cancel}
            </button>
          </div>
        </div>
      )}
    </li>
  );
}
