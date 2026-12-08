// Replace only this file when the faculty's official logo is ready.
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <svg className="logo__mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="4" y="7" width="5.5" height="16" rx="1" fill="currentColor" />
        <rect x="11.5" y="4" width="5.5" height="19" rx="1" fill="currentColor" />
        <path d="M19.3 6.8 24.6 5.4 28.4 21.6 23.1 23Z" fill="currentColor" />
        <rect x="3" y="25.2" width="26" height="2.8" rx="1.2" fill="currentColor" />
      </svg>
      <span className="logo__text">{t("brand")}</span>
    </span>
  );
}
