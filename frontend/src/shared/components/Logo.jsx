// Text-only wordmark: the site is named just "Thư viện" / "Library", with no institutional emblem.
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <span className="logo__text">{t("brand")}</span>
    </span>
  );
}
