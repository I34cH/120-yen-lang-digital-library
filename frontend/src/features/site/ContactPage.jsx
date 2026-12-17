import { Link } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import { SITE_INFO } from "./siteInfo.js";
import "./site.css";

const QUESTIONS = ["1", "2", "3", "4", "5"];

const HELP_POINTS = [
  { key: "p1", icon: "card" },
  { key: "p2", icon: "rules" },
  { key: "p3", icon: "chat" },
];

function HelpIcon({ name }) {
  if (name === "rules") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M5.5 3.8h7.2L16 7.1v9.1H5.5V3.8Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M8 9.8h5M8 12.8h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
    );
  }
  if (name === "chat") {
    return (
      <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M4 5.5A1.5 1.5 0 0 1 5.5 4h9A1.5 1.5 0 0 1 16 5.5v6A1.5 1.5 0 0 1 14.5 13H9l-3.2 2.6V13H5.5A1.5 1.5 0 0 1 4 11.5v-6Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <rect x="3" y="4.8" width="14" height="10.4" rx="1.6" stroke="currentColor" strokeWidth="1.6" />
      <path d="M3.5 8.5h13M6.5 12h3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function ChevronIcon() {
  return (
    <svg className="faq-item__chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="m5.5 7.75 4.5 4.5 4.5-4.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function ContactPage() {
  const { t, lang } = useLanguage();

  // Only show confirmed desk fields; hide unset entries rather than rendering "Pending" placeholders.
  const details = [
    { label: t("contact.address"), value: SITE_INFO.address[lang] },
    { label: t("contact.hours"), value: SITE_INFO.hours[lang] },
    { label: t("contact.email"), value: SITE_INFO.email, href: SITE_INFO.email && `mailto:${SITE_INFO.email}` },
    { label: t("contact.phone"), value: SITE_INFO.phone, href: SITE_INFO.phone && `tel:${SITE_INFO.phone}` },
  ].filter((item) => Boolean(item.value));

  return (
    <>
      <PageBand
        title={t("contact.title")}
        lead={t("contact.lead")}
        image="/media/contact.webp"
        imageSrcSet="/media/contact-640.webp 640w, /media/contact.webp 1200w"
        imageAlt={t("media.contact.alt")}
        imageFocus="center"
        imageWidth={1200}
        imageHeight={800}
      />

      <section className="section">
        <div className="wrap contact">
          {/* Left: NYPL-inspired Interactive HTML5 <details> FAQ Accordion */}
          <div className="contact__faq-col" data-reveal="">
            <h2 className="section-title">{t("contact.faq.title")}</h2>
            <div className="faq-accordion">
              {QUESTIONS.map((item, idx) => (
                <details key={item} className="faq-item" open={idx === 0}>
                  <summary className="faq-item__q">
                    <span>{t(`contact.faq.${item}.q`)}</span>
                    <ChevronIcon />
                  </summary>
                  <div className="faq-item__a">
                    <p>{t(`contact.faq.${item}.a`)}</p>
                  </div>
                </details>
              ))}
            </div>
          </div>

          {/* Right: Sticky Circulation Desk & Quick Support Panel */}
          <aside className="contact__side" data-reveal="">
            {details.length > 0 && (
              <div className="contact__card">
                <h2 className="display--small">{t("contact.info.title")}</h2>
                <dl className="contact__details">
                  {details.map((item) => (
                    <div key={item.label}>
                      <dt>{item.label}</dt>
                      <dd>{item.href ? <a href={item.href}>{item.value}</a> : item.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            <div className="contact__card contact__card--help">
              <h2 className="display--small">{t("contact.help.title")}</h2>
              <ul className="privilege-list contact__help-list">
                {HELP_POINTS.map((point) => (
                  <li key={point.key} className="privilege-list__item">
                    <span className="privilege-list__icon" aria-hidden="true">
                      <HelpIcon name={point.icon} />
                    </span>
                    <span>{t(`contact.help.${point.key}`)}</span>
                  </li>
                ))}
              </ul>
              <div className="contact__help-actions">
                <Link className="btn btn--primary" to="/dich-vu">
                  {t("contact.help.servicesBtn")}
                </Link>
                <Link className="btn" to="/tra-cuu">
                  {t("contact.help.searchBtn")}
                </Link>
              </div>
            </div>
          </aside>
        </div>
      </section>
    </>
  );
}
