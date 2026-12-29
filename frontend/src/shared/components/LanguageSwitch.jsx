import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

// Compact single-button VI | EN toggle with active emphasis and >=44px touch target.
export default function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  const nextLang = lang === "vi" ? "en" : "vi";
  const actionLabel = nextLang === "en" ? t("lang.switchToEn") : t("lang.switchToVi");

  return (
    <button
      type="button"
      className="lang-toggle"
      data-lang={lang}
      aria-label={`VI | EN — ${actionLabel}`}
      title={actionLabel}
      onClick={() => setLang(nextLang)}
    >
      <span className={`lang-toggle__opt${lang === "vi" ? " is-active" : ""}`} aria-hidden="true">
        VI
      </span>
      <span className="lang-toggle__sep" aria-hidden="true">
        |
      </span>
      <span className={`lang-toggle__opt${lang === "en" ? " is-active" : ""}`} aria-hidden="true">
        EN
      </span>
    </button>
  );
}
