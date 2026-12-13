import { Link } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import "./site.css";

const MISSIONS = ["1", "2", "3", "4"];
const AUDIENCES = ["guest", "reader"];

export default function AboutPage() {
  const { t } = useLanguage();
  return (
    <>
      <PageBand
        title={t("about.title")}
        lead={t("about.lead")}
        image="/media/about.webp"
        imageSrcSet="/media/about-640.webp 640w, /media/about.webp 1200w"
        imageAlt={t("media.about.alt")}
        imageWidth={1200}
        imageHeight={800}
      />

      <section className="section">
        <div className="wrap">
          <h2 className="section-title">{t("about.mission.title")}</h2>
          <ul className="missions">
            {MISSIONS.map((item) => (
              <li key={item}>
                <h3>{t(`about.mission.${item}.title`)}</h3>
                <p>{t(`about.mission.${item}.body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--mist">
        <div className="wrap split split--top">
          <div>
            <h2 className="section-title">{t("about.types.title")}</h2>
            <p className="split__body">{t("about.types.lead")}</p>
            <div className="split__media">
              <img
                className="split__image"
                src="/media/collection.webp"
                srcSet="/media/collection-640.webp 640w, /media/collection.webp 1200w"
                sizes="(max-width: 960px) 100vw, 560px"
                width="1200"
                height="800"
                alt={t("media.collection.alt")}
                loading="lazy"
              />
            </div>
          </div>
          <ul className="collection">
            {DOC_TYPES.map((type) => (
              <li key={type}>
                <h3>{t(`docType.${type}`)}</h3>
                <p>{t(`docTypeDesc.${type}`)}</p>
                <Link className="inline-link" to={`/tra-cuu?doc_type=${type}`}>
                  <span>{t("about.types.browse")}</span>
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path
                      d="M4.5 10h11m0 0-4.25-4.25M15.5 10l-4.25 4.25"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <h2 className="section-title">{t("about.who.title")}</h2>
          <div className="audiences">
            {AUDIENCES.map((who) => (
              <article key={who} className={`audience-card audience-card--${who}`}>
                <h3>{t(`about.who.${who}.title`)}</h3>
                <p>{t(`about.who.${who}.body`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
