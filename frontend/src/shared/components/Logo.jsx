// CERN cds-ils inspired stacked brand lockup (title + sublogo).
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className, showSub = true }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <svg className="logo__mark" viewBox="0 0 32 32" fill="none" aria-hidden="true">
        <rect x="3.5" y="6" width="5.5" height="17" fill="currentColor" />
        <rect x="11" y="3.5" width="5.5" height="19.5" fill="currentColor" />
        <path d="M18.8 6.5 24.2 5.2 28 22.1 22.6 23.4Z" fill="var(--cern-orange)" />
        <rect x="3" y="25.5" width="26" height="2.5" fill="currentColor" />
      </svg>
      <span className="logo__copy">
        <span className="logo__text">{t("brand")}</span>
        {showSub && <span className="logo__sub">{t("brand.sub")}</span>}
      </span>
    </span>
  );
}
