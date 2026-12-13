// Custom library emblem (SVG open book with archival ribbon bookmark) + brand name ("Thư viện" / "Library").
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <svg className="logo__mark" viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <rect x="1.5" y="1.5" width="33" height="33" rx="8" fill="var(--logo-badge-bg)" />
        <path
          d="M7 11.8c3.6 0 7.3 1.05 10 3.05v13.2c-2.7-1.85-6.3-2.75-10-2.75V11.8Z"
          fill="var(--logo-page-fg)"
        />
        <path
          d="M29 11.8c-3.6 0-7.3 1.05-10 3.05v13.2c2.7-1.85 6.3-2.75 10-2.75V11.8Z"
          fill="var(--logo-page-fg)"
          fillOpacity="0.86"
        />
        <path d="M16.2 7.5h3.6v9.2L18 15.3l-1.8 1.4V7.5Z" fill="var(--logo-ribbon)" />
      </svg>
      <span className="logo__text">{t("brand")}</span>
    </span>
  );
}
