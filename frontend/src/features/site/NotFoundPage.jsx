import { Link } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import "./site.css";

export default function NotFoundPage() {
  const { t } = useLanguage();
  return (
    <section className="not-found">
      <div className="wrap not-found__inner">
        <p className="not-found__code" aria-hidden="true">
          404
        </p>
        <h1 className="display">{t("notFound.title")}</h1>
        <p className="not-found__lead">{t("notFound.body")}</p>
        <div className="band__actions">
          <Link className="btn btn--primary" to="/">
            {t("notFound.home")}
          </Link>
          <Link className="btn" to="/tra-cuu">
            {t("home.cta.search")}
          </Link>
        </div>
      </div>
    </section>
  );
}
