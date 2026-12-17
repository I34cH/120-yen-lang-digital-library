import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import "./site.css";

const MISSIONS = ["1", "2", "3", "4"];

// Patron-facing collection guide: pairs each official doc_type with its spec M3b default circulation mode.
const COLLECTION_GUIDE = [
  { type: "book", mode: "lend" },
  { type: "thesis", mode: "ref" },
  { type: "graduation_thesis", mode: "ref" },
  { type: "research_report", mode: "ref" },
  { type: "proceedings", mode: "ref" },
  { type: "dissertation", mode: "ref" },
];

const READER_PRIVILEGES = [
  { key: "p1", icon: "book" },
  { key: "p2", icon: "renew" },
  { key: "p3", icon: "unlock" },
  { key: "p4", icon: "bookmark" },
];

function PrivilegeIcon({ name }) {
  switch (name) {
    case "book":
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M4 4.5h4.8c1.1 0 2 .9 2 2v9a1.8 1.8 0 0 0-1.8-1.5H4V4.5Zm12 0h-4.8c-1.1 0-2 .9-2 2v9a1.8 1.8 0 0 1 1.8-1.5H16V4.5Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
    case "renew":
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M15.2 7.2A5.8 5.8 0 0 0 5.3 6.3M4.8 12.8a5.8 5.8 0 0 0 9.9.9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M15.5 4v3.4h-3.4M4.5 16v-3.4h3.4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
    case "unlock":
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <rect x="4.5" y="9" width="11" height="7.5" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
          <path d="M7.2 9V6.8a2.8 2.8 0 0 1 5.3-1.2" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    default:
      return (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path d="M6 4.2h8a1 1 0 0 1 1 1V16l-5-3.2L5 16V5.2a1 1 0 0 1 1-1Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        </svg>
      );
  }
}

export default function AboutPage() {
  const { t } = useLanguage();
  const { isAuthenticated, isStaff } = useAuth();

  return (
    <>
      <PageBand
        title={t("about.title")}
        lead={t("about.lead")}
        image="/media/about-tudelft.webp"
        imageSrcSet="/media/about-tudelft-640.webp 640w, /media/about-tudelft.webp 1200w"
        imageAlt={t("media.aboutBanner.alt")}
        imageFocus="center"
        imageWidth={1200}
        imageHeight={800}
      />

      {/* 1. Unified Patron Privileges (2x2 grid + concise guest access note) */}
      <section className="section">
        <div className="wrap">
          <article className="audience-card audience-card--single" data-reveal="">
            <header className="audience-card__head">
              <h2>{t("about.who.reader.title")}</h2>
              <p className="audience-card__sub">{t("about.who.reader.badge")}</p>
            </header>

            <ul className="privilege-list privilege-list--grid">
              {READER_PRIVILEGES.map((item) => (
                <li key={item.key} className="privilege-list__item">
                  <span className="privilege-list__icon" aria-hidden="true">
                    <PrivilegeIcon name={item.icon} />
                  </span>
                  <span>{t(`about.who.reader.${item.key}`)}</span>
                </li>
              ))}
            </ul>

            <footer className="audience-card__foot audience-card__foot--split">
              <div className="audience-card__actions">
                <Link
                  className="btn btn--primary"
                  to={isAuthenticated ? (isStaff ? "/thu-thu" : "/tai-khoan") : "/dang-ky"}
                >
                  {isAuthenticated ? t("about.who.reader.ctaMember") : t("about.who.reader.ctaGuest")}
                </Link>
                <Link className="btn" to="/tra-cuu">
                  {t("about.who.guest.cta")}
                </Link>
              </div>
              <p className="audience-card__note">{t("about.who.guestNote")}</p>
            </footer>
          </article>
        </div>
      </section>

      {/* 2. Patron-facing Collection Guide */}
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

          <ul className="collection-guide" data-reveal="" data-reveal-stagger="">
            {COLLECTION_GUIDE.map((row) => (
              <li key={row.type}>
                <Link className="collection-guide__row" to={`/tra-cuu?doc_type=${row.type}`}>
                  <div className="collection-guide__main">
                    <div className="collection-guide__head">
                      <h3>{t(`docType.${row.type}`)}</h3>
                      <span className="collection-guide__mode">
                        {t(row.mode === "lend" ? "about.types.modeLend" : "about.types.modeRef")}
                      </span>
                    </div>
                    <p>{t(`docTypeDesc.${row.type}`)}</p>
                  </div>
                  <svg className="collection-guide__arrow" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path
                      d="M4.5 10h11m0 0-4.25-4.25M15.5 10l-4.25 4.25"
                      stroke="currentColor"
                      strokeWidth="1.7"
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

      {/* 3. Library Operations & Standards */}
      <section className="section">
        <div className="wrap">
          <h2 className="section-title">{t("about.mission.title")}</h2>
          <ul className="missions" data-reveal="" data-reveal-stagger="">
            {MISSIONS.map((item) => (
              <li key={item}>
                <h3>{t(`about.mission.${item}.title`)}</h3>
                <p>{t(`about.mission.${item}.body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
