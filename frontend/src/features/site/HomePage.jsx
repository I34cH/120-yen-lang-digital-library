import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import "./site.css";

const STEPS = ["1", "2", "3"];

const SEARCH_SCOPES = [
  { value: "", key: "home.scope.all", icon: "all" },
  { value: "book", key: "home.scope.book", icon: "book" },
  { value: "thesis", key: "home.scope.thesis", icon: "thesis" },
  { value: "research_report", key: "home.scope.research_report", icon: "report" },
];

const QUICK_LINKS = [
  { key: "home.quick.newest", to: "/tra-cuu?sort=year", icon: "clock" },
  { key: "home.quick.mostLoaned", to: "/tra-cuu?sort=loans", icon: "star" },
  { key: "home.quick.available", to: "/tra-cuu?available_only=true", icon: "check" },
  { key: "home.hero.browse", to: "/tra-cuu", icon: "book" },
];

function ScopeIcon({ name }) {
  if (name === "book") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path
          d="M4 4.5h4.8c1.1 0 2 .9 2 2v9a1.8 1.8 0 0 0-1.8-1.5H4V4.5Zm12 0h-4.8c-1.1 0-2 .9-2 2v9a1.8 1.8 0 0 1 1.8-1.5H16V4.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  if (name === "thesis") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M2.8 8.2 10 4.5l7.2 3.7L10 11.9 2.8 8.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M5.8 9.9v3.6c0 1 1.9 2 4.2 2s4.2-1 4.2-2V9.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "report") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="4" y="3.5" width="12" height="13" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
        <path d="M7.2 13V10M10 13V7.5M12.8 13V9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3.5" y="3.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <rect x="11" y="3.5" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <rect x="3.5" y="11" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
      <rect x="11" y="11" width="5.5" height="5.5" rx="1" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function StripIcon({ name }) {
  if (name === "formats") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path d="M4.5 8.5 12 4.5l7.5 4-7.5 4-7.5-4Z" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
        <path d="M4.5 12.5 12 16.5l7.5-4" stroke="var(--accent-warm)" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M4.5 16.2 12 20.2l7.5-4" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  if (name === "hours") {
    return (
      <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <circle cx="12" cy="12" r="8.25" stroke="currentColor" strokeWidth="1.7" />
        <path d="M12 7.5V12l3.2 2" stroke="var(--accent-warm)" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M5 19.5V5.5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 10 5.5v14M10 19.5V7.5a1.5 1.5 0 0 1 1.5-1.5h2A1.5 1.5 0 0 1 15 7.5v12M15 19.5V9.5a1.5 1.5 0 0 1 1.5-1.5h1.8a1.5 1.5 0 0 1 1.5 1.5v10" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" />
      <path d="M3.5 19.5h17" stroke="var(--accent-warm)" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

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

// Meaningful line-art academic symbols for each official doc_type.
function DocTypeIcon({ type }) {
  if (type === "book") {
    return (
      <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M4.5 6.5h7.2c1.27 0 2.3 1.03 2.3 2.3v13.2a2.6 2.6 0 0 0-2.6-2.2H4.5V6.5Zm19 0h-7.2c-1.27 0-2.3 1.03-2.3 2.3v13.2a2.6 2.6 0 0 1 2.6-2.2h6.9V6.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M18.2 6.5v5.4l1.6-1.2 1.6 1.2V6.5" stroke="var(--accent-warm)" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    );
  }
  if (type === "dissertation") {
    return (
      <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path d="M3.5 11.2 14 6l10.5 5.2L14 16.4 3.5 11.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M8 13.7v5.5c0 1.4 2.7 2.8 6 2.8s6-1.4 6-2.8v-5.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        <path d="M23 12v6.2" stroke="var(--accent-warm)" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="23" cy="19.8" r="1.4" fill="var(--accent-warm)" />
      </svg>
    );
  }
  if (type === "thesis") {
    return (
      <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="6" y="4.5" width="16" height="19" rx="2" stroke="currentColor" strokeWidth="1.6" />
        <path d="M9.5 4.5v19" stroke="var(--accent-warm)" strokeWidth="1.6" />
        <path d="M12.5 10h6.5M12.5 13.8h6.5M12.5 17.6h4.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === "graduation_thesis") {
    return (
      <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <path
          d="M7 4.5h9.5L21 9v14.5H7V4.5Z"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path d="M16.5 4.5V9H21" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M10.5 13h7M10.5 16.5h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="17.5" cy="19.5" r="2.2" stroke="var(--accent-warm)" strokeWidth="1.5" />
      </svg>
    );
  }
  if (type === "proceedings") {
    return (
      <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
        <rect x="4.5" y="6" width="14" height="17" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
        <path d="M18.5 9h3.5a1.5 1.5 0 0 1 1.5 1.5V22a1.5 1.5 0 0 1-1.5 1.5h-3.5" stroke="var(--accent-warm)" strokeWidth="1.6" />
        <path d="M8 11h7M8 14.5h7M8 18h4.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg className="collection-icon" viewBox="0 0 28 28" fill="none" aria-hidden="true">
      <rect x="5.5" y="4.5" width="17" height="19" rx="2" stroke="currentColor" strokeWidth="1.6" />
      <path d="M9.5 18.5v-4.5M14 18.5v-8M18.5 18.5v-6" stroke="var(--accent-warm)" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M9 8.5h10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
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

function useIsNarrow(breakpoint = 640) {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== "undefined" && window.matchMedia(`(max-width: ${breakpoint}px)`).matches
  );
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia(`(max-width: ${breakpoint}px)`);
    const onChange = (event) => setNarrow(event.matches);
    setNarrow(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [breakpoint]);
  return narrow;
}

export default function HomePage() {
  const { t } = useLanguage();
  const { isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const isNarrow = useIsNarrow(640);
  const [scope, setScope] = useState("");

  function handleSearch(event) {
    event.preventDefault();
    const keyword = new FormData(event.currentTarget).get("q").trim();
    const params = new URLSearchParams();
    if (keyword) params.set("q", keyword);
    if (scope) params.set("doc_type", scope);
    const qs = params.toString();
    navigate(qs ? `/tra-cuu?${qs}` : "/tra-cuu");
  }

  return (
    <>
      {/* 1. Full-Bleed Architectural Hero with Directional Scrim */}
      <section className="hero">
        <div className="hero__media">
          <img
            src="/media/hero-1920.webp"
            srcSet="/media/hero-640.webp 640w, /media/hero-960.webp 960w, /media/hero-1920.webp 1920w"
            sizes="(max-width: 960px) 160vw, 100vw"
            width="1920"
            height="1280"
            alt={t("media.hero.alt")}
            fetchpriority="high"
          />
        </div>
        <div className="hero__scrim" aria-hidden="true" />

        <div className="wrap hero__inner">
          <div className="hero__content">
            <h1 className="hero__title">{t("home.hero.title")}</h1>
            <p className="hero__lead">{t("home.hero.lead")}</p>

            <search className="hero-search-box">
              <div className="hero-scopes" role="tablist" aria-label={t("home.scope.label")}>
                {SEARCH_SCOPES.map((item) => {
                  const active = scope === item.value;
                  return (
                    <button
                      key={item.value || "all"}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      className={active ? "hero-scopes__tab is-active" : "hero-scopes__tab"}
                      onClick={() => setScope(item.value)}
                    >
                      <ScopeIcon name={item.icon} />
                      <span>{t(item.key)}</span>
                    </button>
                  );
                })}
              </div>
              <form className="search-bar search-bar--hero" action="/tra-cuu" method="GET" onSubmit={handleSearch}>
                {scope && <input type="hidden" name="doc_type" value={scope} />}
                <label className="visually-hidden" htmlFor="home-q">
                  {t("home.search.label")}
                </label>
                <svg className="search-bar__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.8" />
                  <path d="m13.2 13.2 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
                <input
                  id="home-q"
                  name="q"
                  type="search"
                  autoComplete="off"
                  placeholder={isNarrow ? t("home.search.placeholderShort") : t("home.search.placeholder")}
                />
                <button type="submit" className="search-bar__btn">
                  {t("home.search.submit")}
                </button>
              </form>
            </search>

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

      {/* 2. Oodi-inspired Visual Utility & Real Collection Strip */}
      <section className="home-strip" aria-label={t("about.title")}>
        <div className="wrap home-strip__grid">
          <div className="home-strip__item">
            <span className="home-strip__icon" aria-hidden="true">
              <StripIcon name="archive" />
            </span>
            <div className="home-strip__copy">
              <strong className="home-strip__val tabular">{t("home.strip.titlesVal")}</strong>
              <span className="home-strip__label">{t("home.strip.titlesLabel")}</span>
            </div>
          </div>
          <div className="home-strip__item">
            <span className="home-strip__icon" aria-hidden="true">
              <StripIcon name="formats" />
            </span>
            <div className="home-strip__copy">
              <strong className="home-strip__val tabular">{t("home.strip.typesVal")}</strong>
              <span className="home-strip__label">{t("home.strip.typesLabel")}</span>
            </div>
          </div>
          <div className="home-strip__item">
            <span className="home-strip__icon" aria-hidden="true">
              <StripIcon name="hours" />
            </span>
            <div className="home-strip__copy">
              <strong className="home-strip__val">{t("home.strip.hoursVal")}</strong>
              <span className="home-strip__label">{t("home.strip.hoursLabel")}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Browse by Material Type */}
      <section className="section" id="collections">
        <div className="wrap">
          <div className="section__head">
            <h2 className="section-title">{t("home.types.title")}</h2>
            <p>{t("home.types.lead")}</p>
          </div>

          <ul className="collection-directory">
            {DOC_TYPES.map((type) => (
              <li key={type}>
                <Link className="collection-item" to={`/tra-cuu?doc_type=${type}`}>
                  <span className="collection-item__icon" aria-hidden="true">
                    <DocTypeIcon type={type} />
                  </span>
                  <div className="collection-item__copy">
                    <div className="collection-item__head">
                      <h3 className="collection-item__title">{t(`docType.${type}`)}</h3>
                      <span className="collection-item__arrow" aria-hidden="true">
                        <ArrowRightIcon />
                      </span>
                    </div>
                    <p className="collection-item__desc">{t(`docTypeDesc.${type}`)}</p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 4. Asymmetric Editorial Band: 3-Step Workflow + Faculty Archive Spotlight */}
      <section className="section section--mist">
        <div className="wrap home-editorial">
          <div className="home-editorial__steps">
            <div className="section__head">
              <h2 className="section-title">{t("home.steps.title")}</h2>
            </div>

            <ol className="steps-ruled">
              {STEPS.map((step) => (
                <li key={step} className="steps-ruled__item">
                  <span className="steps-ruled__no tabular" aria-hidden="true">
                    0{step}
                  </span>
                  <div>
                    <h3>{t(`home.steps.${step}.title`)}</h3>
                    <p>{t(`home.steps.${step}.body`)}</p>
                  </div>
                </li>
              ))}
            </ol>

            <div className="home-editorial__actions">
              {!isAuthenticated && (
                <Link className="btn btn--primary" to="/dang-ky">
                  {t("home.steps.registerLink")}
                </Link>
              )}
              <Link className="inline-link" to="/dich-vu">
                <span>{t("home.services.allLink")}</span>
                <ArrowRightIcon />
              </Link>
            </div>
          </div>

          <aside className="home-editorial__aside">
            <div className="home-editorial__media">
              <img
                src="/media/about.webp"
                srcSet="/media/about-640.webp 640w, /media/about.webp 1200w"
                sizes="(max-width: 960px) 100vw, 520px"
                width="1200"
                height="800"
                alt={t("media.about.alt")}
                loading="lazy"
              />
            </div>
            <div className="home-editorial__note">
              <h3>{t("home.about.title")}</h3>
              <p>{t("home.about.body")}</p>
              <div className="home-editorial__links">
                <Link className="inline-link" to="/gioi-thieu">
                  <span>{t("home.about.link")}</span>
                  <ArrowRightIcon />
                </Link>
                <Link className="inline-link" to="/dich-vu#digital">
                  <span>{t("home.services.digital.title")}</span>
                  <ArrowRightIcon />
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
