import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

// Compact single-button VI/EN switcher with invisible 44x44px hit area so mobile headers stay uncluttered.
export default function LanguageSwitch() {
  const { lang, setLang, t } = useLanguage();
  const nextLang = lang === "vi" ? "en" : "vi";
  const actionLabel = nextLang === "en" ? t("lang.switchToEn") : t("lang.switchToVi");

  return (
    <button
      type="button"
      className="lang-toggle"
      data-lang={lang}
      aria-label={actionLabel}
      title={actionLabel}
      onClick={() => setLang(nextLang)}
    >
      <span className="lang-toggle__code" aria-hidden="true">
        {lang.toUpperCase()}
      </span>
    </button>
  );
}
