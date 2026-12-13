import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import { SITE_INFO } from "./siteInfo.js";
import "./site.css";

const QUESTIONS = ["1", "2", "3", "4", "5"];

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
      <PageBand title={t("contact.title")} lead={t("contact.lead")} />

      <section className="section">
        <div className={details.length > 0 ? "wrap contact" : "wrap contact contact--faq-only"}>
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

          <div>
            <h2 className="section-title">{t("contact.faq.title")}</h2>
            <dl className="faq">
              {QUESTIONS.map((item) => (
                <div key={item}>
                  <dt>{t(`contact.faq.${item}.q`)}</dt>
                  <dd>{t(`contact.faq.${item}.a`)}</dd>
                </div>
              ))}
            </dl>
          </div>
        </div>
      </section>
    </>
  );
}
