import { Fragment } from "react";
import { Link, useNavigate } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import "./site.css";

const TEXT_SERVICES = ["hold", "renew", "suggest"];
const STEPS = ["1", "2", "3"];

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M4.5 10h11m0 0-4.25-4.25M15.5 10l-4.25 4.25"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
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
      <section className="hero" data-enter="">
        <div className="hero__media" aria-hidden="true">
          <img
            src="/media/hero-1920.webp"
            srcSet="/media/hero-960.webp 960w, /media/hero-1920.webp 1920w"
            sizes="100vw"
            width="1920"
            height="1280"
            alt=""
            fetchpriority="high"
          />
        </div>
        <div className="hero__scrim" aria-hidden="true" />

        <div className="wrap hero__grid">
          <div className="hero__content">
            <h1 className="hero__title">
              {t("home.hero.title")
                .split(" ")
                .map((word, index) => (
                  <Fragment key={word}>
                    <span style={{ animationDelay: `${0.06 + index * 0.09}s` }}>{word}</span>{" "}
                  </Fragment>
                ))}
            </h1>
            <p className="hero__lead">{t("home.hero.lead")}</p>

            <form className="hero__search" role="search" onSubmit={handleSearch}>
              <label className="visually-hidden" htmlFor="home-q">
                {t("home.search.label")}
              </label>
              <svg className="hero__search-icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="5.75" stroke="currentColor" strokeWidth="1.8" />
                <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input id="home-q" name="q" type="search" placeholder={t("home.search.placeholder")} />
              <button type="submit" className="btn btn--primary">
                {t("home.search.submit")}
              </button>
            </form>

            <Link className="hero__browse" to="/tra-cuu">
              <span>{t("home.hero.browse")}</span>
              <ArrowIcon />
            </Link>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="wrap">
          <div className="section__head">
            <h2 className="display">{t("home.types.title")}</h2>
            <p>{t("home.types.lead")}</p>
          </div>
          <ul className="types">
            {DOC_TYPES.map((type) => (
              <li key={type}>
                <Link to={`/tra-cuu?doc_type=${type}`}>
                  <span className="types__name">{t(`docType.${type}`)}</span>
                  <span className="types__desc">{t(`docTypeDesc.${type}`)}</span>
                  <span className="types__go" aria-hidden="true">
                    <ArrowIcon />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="section section--mist">
        <div className="wrap">
          <div className="section__head section__head--row">
            <h2 className="display">{t("home.services.title")}</h2>
            <Link className="btn" to="/dich-vu">
              {t("home.services.more")}
              <ArrowIcon />
            </Link>
          </div>

          <div className="services-media">
            <article className="photo-feature photo-feature--wide">
              <img
                className="photo-feature__img"
                src="/media/study.webp"
                srcSet="/media/study-640.webp 640w, /media/study.webp 1200w"
                sizes="(max-width: 960px) 100vw, 720px"
                width="1200"
                height="800"
                alt=""
                loading="lazy"
              />
              <div className="photo-feature__copy">
                <h3>{t("home.services.borrow.title")}</h3>
                <p>{t("home.services.borrow.body")}</p>
              </div>
            </article>

            <article className="photo-feature">
              <img
                className="photo-feature__img photo-feature__img--lift"
                src="/media/digital.webp"
                srcSet="/media/digital-640.webp 640w, /media/digital.webp 1200w"
                sizes="(max-width: 960px) 100vw, 520px"
                width="1200"
                height="800"
                alt=""
                loading="lazy"
              />
              <div className="photo-feature__copy">
                <h3>{t("home.services.digital.title")}</h3>
                <p>{t("home.services.digital.body")}</p>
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

      <section className="section walkthrough">
        <div className="wrap walkthrough__grid">
          <div className="walkthrough__copy">
            <div className="walkthrough__intro">
              <h2 className="display">{t("home.about.title")}</h2>
              <p className="walkthrough__lead">{t("home.about.body")}</p>
              <Link className="walkthrough__link" to="/gioi-thieu">
                <span>{t("home.about.link")}</span>
                <ArrowIcon />
              </Link>
            </div>

            <div className="walkthrough__steps">
              <h3 className="walkthrough__subhead">{t("home.steps.title")}</h3>
              <ol className="step-list">
                {STEPS.map((step) => (
                  <li key={step} className={`step-list__item step-list__item--${step}`}>
                    <span className="step-list__no" aria-hidden="true">
                      0{step}
                    </span>
                    <div className="step-list__body">
                      <h4>{t(`home.steps.${step}.title`)}</h4>
                      <p>{t(`home.steps.${step}.body`)}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          <div className="walkthrough__visual" aria-hidden="true">
            <div className="walkthrough__stage">
              <img
                className="walkthrough__img"
                src="/media/about.webp"
                srcSet="/media/about-640.webp 640w, /media/about.webp 1200w"
                sizes="(max-width: 960px) 100vw, 580px"
                width="1200"
                height="798"
                alt=""
                loading="lazy"
              />
              <img
                className="walkthrough__img walkthrough__img--step2"
                src="/media/collection.webp"
                srcSet="/media/collection-640.webp 640w, /media/collection.webp 1200w"
                sizes="(max-width: 960px) 100vw, 580px"
                width="1200"
                height="800"
                alt=""
                loading="lazy"
              />
              <img
                className="walkthrough__img walkthrough__img--step3"
                src="/media/study.webp"
                srcSet="/media/study-640.webp 640w, /media/study.webp 1200w"
                sizes="(max-width: 960px) 100vw, 580px"
                width="1200"
                height="800"
                alt=""
                loading="lazy"
              />
            </div>
          </div>
        </div>
      </section>

      <section className="cta-band">
        <div className="cta-band__media" aria-hidden="true">
          <img
            className="cta-band__image"
            src="/media/collection.webp"
            srcSet="/media/collection-640.webp 640w, /media/collection.webp 1200w"
            sizes="100vw"
            width="1200"
            height="800"
            alt=""
            loading="lazy"
          />
          <div className="cta-band__scrim" />
        </div>
        <div className="wrap cta-band__inner">
          <h2 className="display cta-band__title">{t("home.cta.title")}</h2>
          <div className="cta-band__actions">
            <Link className="btn btn--primary" to="/tra-cuu">
              {t("home.cta.search")}
              <ArrowIcon />
            </Link>
            <Link className="btn" to="/lien-he">
              {t("home.cta.contact")}
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
