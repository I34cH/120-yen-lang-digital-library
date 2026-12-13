import { Link, useNavigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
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
        <circle cx="10" cy="10" r="6.75" stroke="currentColor" strokeWidth="1.65" />
        <path d="M10 6.25V10l2.5 1.75" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "star") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="m10 3.4 1.95 4.05 4.45.62-3.22 3.12.77 4.41L10 13.5l-3.95 2.1.77-4.41L3.6 8.07l4.45-.62L10 3.4Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "check") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="6.75" stroke="currentColor" strokeWidth="1.65" />
        <path d="m7.2 10.1 1.9 1.9 3.8-3.9" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4.25 4.5h5.25a2 2 0 0 1 2 2v9.25a1.5 1.5 0 0 0-1.5-1.5H4.25V4.5Zm11.5 0H10.5a2 2 0 0 0-2 2v9.25a1.5 1.5 0 0 1 1.5-1.5h5.75V4.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4.5 10h11m0 0-4.25-4.25M15.5 10l-4.25 4.25"
        stroke="currentColor"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export default function HomePage() {
  const { t } = useLanguage();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();

  function handleSearch(event) {
    event.preventDefault();
    const keyword = new FormData(event.currentTarget).get("q").trim();
    navigate(keyword ? `/tra-cuu?q=${encodeURIComponent(keyword)}` : "/tra-cuu");
  }

  return (
    <>
      {/* 1. Full-Bleed Architectural Hero */}
      <section className="hero">
        <div className="hero__media" aria-hidden="true">
          <img
            src="/media/hero-1920.webp"
            srcSet="/media/hero-640.webp 640w, /media/hero-960.webp 960w, /media/hero-1920.webp 1920w"
            sizes="(max-width: 960px) 160vw, 100vw"
            width="1920"
            height="1280"
            alt=""
            fetchpriority="high"
          />
        </div>
        <div className="hero__scrim" aria-hidden="true" />

        <div className="wrap hero__inner">
          <div className="hero__content">
            <h1 className="hero__title">{t("home.hero.title")}</h1>
            <p className="hero__lead">{t("home.hero.lead")}</p>

            <form className="search-bar search-bar--hero" role="search" onSubmit={handleSearch}>
              <label className="visually-hidden" htmlFor="home-q">
                {t("home.search.label")}
              </label>
              <svg className="search-bar__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.8" />
                <path d="m13.2 13.2 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input id="home-q" name="q" type="search" placeholder={t("home.search.placeholder")} />
              <button type="submit" className="search-bar__btn">
                {t("home.search.submit")}
              </button>
            </form>

            <div className="hero__quick" aria-label={t("home.types.title")}>
              {QUICK_LINKS.map((item) => (
                <Link key={item.key} className="hero__pill" to={item.to}>
                  <QuickIcon name={item.icon} />
                  <span>{t(item.key)}</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 2. Browse by Material Type (6 official doc_types, zero mock records) */}
      <section className="section" id="collections">
        <div className="wrap">
          <div className="section__head">
            <h2 className="section-title">{t("home.types.title")}</h2>
            <p>{t("home.types.lead")}</p>
          </div>

          <ul className="collection-grid">
            {DOC_TYPES.map((type, idx) => (
              <li key={type}>
                <Link className="collection-card" to={`/tra-cuu?doc_type=${type}`}>
                  <div className={`collection-cover doc-cover--${type}`} aria-hidden="true">
                    <span className="collection-cover__spine" />
                    <div className="collection-cover__body">
                      <span className="collection-cover__code tabular">0{idx + 1}</span>
                      <span className="collection-cover__lines">
                        <span />
                        <span />
                      </span>
                    </div>
                  </div>
                  <div className="collection-card__copy">
                    <div className="collection-card__head">
                      <h3 className="collection-card__title">{t(`docType.${type}`)}</h3>
                      <span className="collection-card__arrow" aria-hidden="true">
                        <ArrowRightIcon />
                      </span>
                    </div>
                    <p className="collection-card__desc">{t(`docTypeDesc.${type}`)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 3. Circulation & Digital Repository Services (Editorial Photography + Ruled Notes) */}
      <section className="section section--mist">
        <div className="wrap">
          <div className="section__head">
            <h2 className="section-title">{t("home.services.title")}</h2>
          </div>

          <div className="service-features">
            <article className="service-feature">
              <div className="service-feature__media">
                <img
                  src="/media/study.webp"
                  srcSet="/media/study-640.webp 640w, /media/study.webp 1200w"
                  sizes="(max-width: 960px) 100vw, 560px"
                  width="1200"
                  height="800"
                  alt=""
                  loading="lazy"
                />
              </div>
              <div className="service-feature__body">
                <h3>{t("home.services.borrow.title")}</h3>
                <p>{t("home.services.borrow.body")}</p>
                <Link className="inline-link" to="/dich-vu#borrow">
                  <span>{t("home.services.more")}</span>
                  <ArrowRightIcon />
                </Link>
              </div>
            </article>

            <article className="service-feature">
              <div className="service-feature__media">
                <img
                  src="/media/collection.webp"
                  srcSet="/media/collection-640.webp 640w, /media/collection.webp 1200w"
                  sizes="(max-width: 960px) 100vw, 560px"
                  width="1200"
                  height="800"
                  alt=""
                  loading="lazy"
                />
              </div>
              <div className="service-feature__body">
                <h3>{t("home.services.digital.title")}</h3>
                <p>{t("home.services.digital.body")}</p>
                <Link className="inline-link" to="/dich-vu#digital">
                  <span>{t("home.services.more")}</span>
                  <ArrowRightIcon />
                </Link>
              </div>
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

      {/* 4. Three-Step Circulation Workflow & Faculty Archive Split */}
      <section className="section">
        <div className="wrap">
          <div className="section__head">
            <h2 className="section-title">{t("home.steps.title")}</h2>
          </div>

          <ol className="steps-grid">
            {STEPS.map((step) => (
              <li key={step} className="steps-grid__item">
                <span className="steps-grid__no tabular" aria-hidden="true">
                  0{step}
                </span>
                <h3>{t(`home.steps.${step}.title`)}</h3>
                <p>{t(`home.steps.${step}.body`)}</p>
                {step === "1" && !isAuthenticated && (
                  <Link className="inline-link" to="/dang-ky">
                    <span>{t("home.steps.registerLink")}</span>
                    <ArrowRightIcon />
                  </Link>
                )}
              </li>
            ))}
          </ol>

          <div className="about-feature">
            <div className="about-feature__body">
              <h3 className="about-feature__title">{t("home.about.title")}</h3>
              <p>{t("home.about.body")}</p>
              <div className="about-feature__actions">
                <Link className="btn btn--primary" to="/tra-cuu">
                  {t("home.cta.search")}
                </Link>
                <Link className="btn" to="/gioi-thieu">
                  {t("home.about.link")}
                </Link>
              </div>
            </div>
            <div className="about-feature__media">
              <img
                src="/media/about.webp"
                srcSet="/media/about-640.webp 640w, /media/about.webp 1200w"
                sizes="(max-width: 960px) 100vw, 560px"
                width="1200"
                height="800"
                alt=""
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
