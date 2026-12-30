import { I18N } from "../i18n/strings.js";

export function Header({
  strings,
  largeText,
  onToggleLargeText,
  canInstall,
  onInstall,
  showIosHint,
  onDismissIosHint,
}) {
  const fallback = I18N["en-IN"];
  return (
    <header>
      <h1>Notice Reader</h1>
      <p id="app-subtitle" className="subtitle" dir="auto">
        {strings.subtitle || fallback.subtitle}
      </p>
      <div className="header-utils">
        <button
          id="large-text-btn"
          className={largeText ? "util-btn is-active" : "util-btn"}
          type="button"
          aria-pressed={largeText}
          onClick={onToggleLargeText}
        >
          <span aria-hidden="true">A+</span>
          <span id="large-text-label" dir="auto">
            {strings.largeText || fallback.largeText}
          </span>
        </button>
        {canInstall && (
          <button
            id="install-btn"
            className="util-btn install-btn"
            type="button"
            onClick={onInstall}
          >
            <span aria-hidden="true">📲</span>
            <span id="install-btn-label" dir="auto">
              {strings.installApp || fallback.installApp}
            </span>
          </button>
        )}
      </div>
      {showIosHint && (
        <div id="ios-install-hint" className="ios-install-hint" role="note">
          <span id="ios-install-text" dir="auto">
            {strings.iosInstallHint || fallback.iosInstallHint}
          </span>
          <button
            id="ios-install-dismiss"
            className="ios-dismiss-btn"
            type="button"
            aria-label={strings.dismissLabel || fallback.dismissLabel}
            onClick={onDismissIosHint}
          >
            ×
          </button>
        </div>
      )}
    </header>
  );
}
