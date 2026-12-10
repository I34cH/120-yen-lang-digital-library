import { Link, useNavigate } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import "./site.css";

const TEXT_SERVICES = ["hold", "renew", "suggest"];
const STEPS = ["1", "2", "3"];

const QUICK_LINKS = [
  { key: "home.quick.newest", to: "/tra-cuu?sort=year", icon: "clock" },
  { key: "home.quick.mostLoaned", to: "/tra-cuu?sort=loans", icon: "star" },
  { key: "home.quick.available", to: "/tra-cuu?available_only=true", icon: "check" },
  { key: "home.hero.browse", to: "/tra-cuu", icon: "book" },
];

function QuickIcon({ name }) {
  if (name === "clock") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="6.75" stroke="currentColor" strokeWidth="1.75" />
        <path d="M10 6.25V10l2.5 1.75" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "star") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="m10 3.4 1.95 4.05 4.45.62-3.22 3.12.77 4.41L10 13.5l-3.95 2.1.77-4.41L3.6 8.07l4.45-.62L10 3.4Z"
          stroke="currentColor"
          strokeWidth="1.65"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="6.75" stroke="currentColor" strokeWidth="1.75" />
        <path d="m7.2 10.1 1.9 1.9 3.8-3.9" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4.25 4.5h5.25a2 2 0 0 1 2 2v9.25a1.5 1.5 0 0 0-1.5-1.5H4.25V4.5Zm11.5 0H10.5a2 2 0 0 0-2 2v9.25a1.5 1.5 0 0 1 1.5-1.5h5.75V4.5Z"
        stroke="currentColor"
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function HomePage() {
  const { t } = useLanguage();
  const navigate = useNavigate();

  function handleSearch(event) {
    event.preventDefault();
    const keyword = new FormData(event.currentTarget).get("q").trim();
    navigate(keyword ? `/tra-cuu?q=${encodeURIComponent(keyword)}` : "/tra-cuu");
  }

  return (
    <>
      {/* 1. CERN Frontsite Headline (Headline.js + Slogan.js + HomeButtons) */}
      <section className="fs-headline">
        <div className="fs-headline__media" aria-hidden="true">
          <img
            src="/media/hero-1920.webp"
            srcSet="/media/hero-640.webp 640w, /media/hero-960.webp 960w, /media/hero-1920.webp 1920w"
            sizes="100vw"
            width="1920"
            height="1280"
            alt=""
            fetchpriority="high"
          />
        </div>
        <div className="fs-headline__scrim" aria-hidden="true" />

        <div className="wrap fs-headline__inner">
          <div className="fs-headline__header">
            <h1 className="fs-headline__title">{t("home.hero.title")}</h1>
            <p className="fs-headline__sub">{t("home.hero.lead")}</p>
          </div>

          <form className="cern-search-bar cern-search-bar--hero" role="search" onSubmit={handleSearch}>
            <label className="visually-hidden" htmlFor="home-q">
              {t("home.search.label")}
            </label>
            <input id="home-q" name="q" type="search" placeholder={t("home.search.placeholder")} />
            <button type="submit" className="cern-search-bar__btn">
              <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.9" />
                <path d="m13.2 13.2 3.5 3.5" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
              </svg>
              <span>{t("home.search.submit")}</span>
            </button>
          </form>

          <div className="fs-headline__extra">
            <div className="fs-headline__divider" aria-hidden="true" />
            <div className="fs-headline__quick">
              {QUICK_LINKS.map((item) => (
                <Link key={item.key} className="btn btn--primary fs-quick-btn" to={item.to}>
                  <QuickIcon name={item.icon} />
                  <span>{t(item.key)}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. CERN Dot-Grid Literature Shelf (6 official doc_type categories, zero mock records) */}
      <section className="section fs-dot-section" id="collections">
        <div className="wrap">
          <div className="section__head section__head--center">
            <h2 className="cern-section-title cern-section-title--center">{t("home.types.title")}</h2>
            <p>{t("home.types.lead")}</p>
          </div>

          <ul className="fs-book-shelf">
            {DOC_TYPES.map((type, idx) => (
              <li key={type}>
                <Link className="fs-shelf-card" to={`/tra-cuu?doc_type=${type}`}>
                  <div className={`fs-shelf-cover doc-cover--${type}`} aria-hidden="true">
                    <span className="fs-shelf-cover__spine" />
                    <div className="fs-shelf-cover__body">
                      <span className="fs-shelf-cover__code tabular">0{idx + 1}</span>
                      <span className="fs-shelf-cover__lines">
                        <span />
                        <span />
                      </span>
                      <span className="fs-shelf-cover__tag">{t(`docType.${type}`)}</span>
                    </div>
                  </div>
                  <div className="fs-shelf-card__body">
                    <h3 className="fs-shelf-card__title">{t(`docType.${type}`)}</h3>
                    <p className="fs-shelf-card__desc">{t(`docTypeDesc.${type}`)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. Highlighted #ebedf1 Section + CERN Steel-Blue Info Cards (@fsSecondaryColor: #6899d0) */}
      <section className="section section--mist">
        <div className="wrap">
          <div className="section__head section__head--center">
            <h2 className="cern-section-title cern-section-title--center">{t("home.services.title")}</h2>
          </div>

          <div className="cern-info-cards">
            <article className="cern-info-card cern-info-card--steel">
              <h3>{t("home.services.borrow.title")}</h3>
              <p>{t("home.services.borrow.body")}</p>
              <Link className="btn btn--ghost-light" to="/dich-vu#borrow">
                {t("home.services.more")}
              </Link>
            </article>

            <article className="cern-info-card cern-info-card--steel">
              <h3>{t("home.services.digital.title")}</h3>
              <p>{t("home.services.digital.body")}</p>
              <Link className="btn btn--ghost-light" to="/dich-vu#digital">
                {t("home.services.more")}
              </Link>
            </article>
          </div>

          <ul className="services-notes">
            {TEXT_SERVICES.map((name) => (
              <li key={name}>
                <h3>{t(`home.services.${name}.title`)}</h3>
                <p>{t(`home.services.${name}.body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Three-Step Circulation Workflow + CERN Info Callout Banner */}
      <section className="section">
        <div className="wrap">
          <div className="section__head section__head--center">
            <h2 className="cern-section-title cern-section-title--center">{t("home.steps.title")}</h2>
          </div>

          <ol className="cern-steps">
            {STEPS.map((step) => (
              <li key={step} className="cern-steps__card">
                <span className="cern-steps__no tabular">0{step}</span>
                <h3>{t(`home.steps.${step}.title`)}</h3>
                <p>{t(`home.steps.${step}.body`)}</p>
              </li>
            ))}
          </ol>

          <div className="cern-callout">
            <div className="cern-callout__body">
              <h3>{t("home.about.title")}</h3>
              <p>{t("home.about.body")}</p>
            </div>
            <div className="cern-callout__actions">
              <Link className="btn btn--primary" to="/tra-cuu">
                {t("home.cta.search")}
              </Link>
              <Link className="btn" to="/gioi-thieu">
                {t("home.about.link")}
              </Link>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
