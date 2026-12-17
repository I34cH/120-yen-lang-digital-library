// Official VNU-USSH institutional library lockup (University Crest + Hairline Rule + Wordmark),
// modeled on Harvard Library, MIT Libraries, and Tsinghua University Library headers.
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";

export default function Logo({ className, showUnit = true }) {
  const { t } = useLanguage();
  const classes = ["logo", className].filter(Boolean).join(" ");

  return (
    <span className={classes}>
      <img
        className="logo__crest"
        src="/media/logo-ussh.png"
        width="40"
        height="40"
        alt=""
        aria-hidden="true"
      />
      <span className="logo__divider" aria-hidden="true" />
      <span className="logo__wordmark">
        <span className="logo__text">{t("brand")}</span>
        {showUnit && <span className="logo__unit">{t("brand.unit")}</span>}
      </span>
    </span>
  );
}
