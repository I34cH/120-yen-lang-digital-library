import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

// The three states every list screen shares: loading, empty, error.

export function Loading({ rows = 4 }) {
  const { t } = useLanguage();
  return (
    <div className="state-loading" role="status">
      <span className="visually-hidden">{t("state.loading")}</span>
      {Array.from({ length: rows }, (_, index) => (
        <div className="skeleton" key={index} aria-hidden="true" />
      ))}
    </div>
  );
}

export function EmptyState({ title, hint, children }) {
  return (
    <div className="state-box">
      <h2 className="state-box__title">{title}</h2>
      {hint && <p>{hint}</p>}
      {children}
    </div>
  );
}

export function ErrorState({ title, message, onRetry }) {
  const { t } = useLanguage();
  return (
    <div className="state-box state-box--error" role="alert">
      <h2 className="state-box__title">{title}</h2>
      {message && <p>{message}</p>}
      {onRetry && (
        <button type="button" className="btn btn--dark" onClick={onRetry}>
          {t("state.retry")}
        </button>
      )}
    </div>
  );
}
