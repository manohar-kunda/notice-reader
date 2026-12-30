export function StatusBanner({ message, type, extraClass = "" }) {
  if (!message) return null;
  const cls = ["status-banner", extraClass, type].filter(Boolean).join(" ");
  return (
    <div className={cls} role="status" aria-live="polite">
      {type === "loading" && <span className="spinner" aria-hidden="true" />}
      <span>{message}</span>
    </div>
  );
}
