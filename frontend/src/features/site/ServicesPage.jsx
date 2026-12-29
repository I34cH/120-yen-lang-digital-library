import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import "./site.css";

// One entry per service; "points" is how many numbered lines it has in the dictionaries.
const SERVICES = [
  { id: "card", points: 3, ctaKey: "services.cta.register", toGuest: "/dang-ky", toReader: "/tai-khoan" },
  { id: "borrow", points: 3, ctaKey: "services.cta.search", toGuest: "/tra-cuu?available_only=true", toReader: "/tra-cuu?available_only=true" },
  { id: "inLibrary", points: 2 },
  { id: "renew", points: 2, ctaKey: "services.cta.loans", toGuest: "/dang-nhap?next=%2Ftai-khoan%3Ftab%3Dloans", toReader: "/tai-khoan?tab=loans" },
  { id: "hold", points: 3, ctaKey: "services.cta.holds", toGuest: "/dang-nhap?next=%2Ftai-khoan%3Ftab%3Dholds", toReader: "/tai-khoan?tab=holds" },
  { id: "digital", points: 2, ctaKey: "services.cta.search", toGuest: "/tra-cuu", toReader: "/tra-cuu" },
  { id: "suggest", points: 2, ctaKey: "services.cta.requests", toGuest: "/dang-nhap?next=%2Ftai-khoan%3Ftab%3Drequests", toReader: "/tai-khoan?tab=requests" },
  { id: "fees", points: 3, ctaKey: "services.cta.fines", toGuest: "/dang-nhap?next=%2Ftai-khoan%3Ftab%3Dfines", toReader: "/tai-khoan?tab=fines" },
];

function ArrowIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M4.5 10h11m0 0-4.25-4.25M15.5 10l-4.25 4.25" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ServicesPage() {
  const { t } = useLanguage();
  const { isAuthenticated, isStaff } = useAuth();

  return (
    <>
      <PageBand
        title={t("services.title")}
        lead={t("services.lead")}
        image="/media/services-mit.webp"
        imageSrcSet="/media/services-mit-640.webp 640w, /media/services-mit.webp 1200w"
        imageAlt={t("media.services.alt")}
        imageFocus="low"
        imageWidth={1200}
        imageHeight={800}
      />

      {/* Sticky TOC + Numbered Rules with Direct Action Links */}
      <section className="section">
        <div className="wrap services">
          <nav className="services__toc" aria-label={t("services.toc")}>
            <ul>
              {SERVICES.map((service, idx) => (
                <li key={service.id}>
                  <a href={`#${service.id}`}>
                    <span className="services__toc-no tabular">0{idx + 1}</span>
                    <span>{t(`services.${service.id}.title`)}</span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="services__list" data-reveal="" data-reveal-stagger="">
            {SERVICES.map((service, idx) => {
              const target = isAuthenticated ? (isStaff ? "/thu-thu" : service.toReader) : service.toGuest;
              return (
                <article className="service" id={service.id} key={service.id}>
                  <div className="service__head">
                    <span className="service__no tabular" aria-hidden="true">
                      0{idx + 1}
                    </span>
                    <h2>{t(`services.${service.id}.title`)}</h2>
                  </div>
                  <ul>
                    {Array.from({ length: service.points }, (_, point) => (
                      <li key={point}>{t(`services.${service.id}.${point + 1}`)}</li>
                    ))}
                  </ul>
                  {service.ctaKey && target && (
                    <Link className="inline-link service__cta" to={target}>
                      <span>{t(service.ctaKey)}</span>
                      <ArrowIcon />
                    </Link>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      </section>
    </>
  );
}
