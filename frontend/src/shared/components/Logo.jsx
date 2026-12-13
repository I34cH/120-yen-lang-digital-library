// Architectural university library emblem (SVG) + single brand name ("Thư viện" / "Library").
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <svg className="logo__mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="7" stroke="currentColor" strokeOpacity="0.32" strokeWidth="1.5" />
        <path d="M8 14.8 20 8.2l12 6.6v1.6H8v-1.6Z" fill="currentColor" />
        <rect x="11" y="18.2" width="3" height="10.2" rx="0.6" fill="currentColor" />
        <rect x="18.5" y="18.2" width="3" height="10.2" rx="0.6" fill="var(--header-accent)" />
        <rect x="26" y="18.2" width="3" height="10.2" rx="0.6" fill="currentColor" />
        <rect x="8" y="30" width="24" height="2.2" rx="0.8" fill="currentColor" />
      </svg>
      <span className="logo__text">{t("brand")}</span>
    </span>
  );
}
