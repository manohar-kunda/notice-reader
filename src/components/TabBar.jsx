import { I18N } from "../i18n/strings.js";

export function TabBar({ activeTab, onChangeTab, activeSavedCount, strings }) {
  const fallback = I18N["en-IN"];
  const savedBase = strings.myNotices || fallback.myNotices;
  const savedLabel = activeSavedCount > 0 ? `${savedBase} (${activeSavedCount})` : savedBase;

  return (
    <div className="tabs" role="tablist" aria-label="Input mode">
      <button
        id="tab-photo"
        className={activeTab === "photo" ? "tab-btn active" : "tab-btn"}
        type="button"
        role="tab"
        aria-selected={activeTab === "photo"}
        aria-controls="panel-photo"
        dir="auto"
        onClick={() => onChangeTab("photo")}
      >
        {strings.tabPhoto || fallback.tabPhoto}
      </button>
      <button
        id="tab-text"
        className={activeTab === "text" ? "tab-btn active" : "tab-btn"}
        type="button"
        role="tab"
        aria-selected={activeTab === "text"}
        aria-controls="panel-text"
        dir="auto"
        onClick={() => onChangeTab("text")}
      >
        {strings.tabText || fallback.tabText}
      </button>
      <button
        id="tab-saved"
        className={activeTab === "saved" ? "tab-btn active" : "tab-btn"}
        type="button"
        role="tab"
        aria-selected={activeTab === "saved"}
        aria-controls="panel-saved"
        dir="auto"
        onClick={() => onChangeTab("saved")}
      >
        {savedLabel}
      </button>
    </div>
  );
}
