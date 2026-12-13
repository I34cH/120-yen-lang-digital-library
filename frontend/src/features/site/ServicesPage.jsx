import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import "./site.css";

// One entry per service; "points" is how many numbered lines it has in the dictionaries.
const SERVICES = [
  { id: "card", points: 3 },
  { id: "borrow", points: 3 },
  { id: "inLibrary", points: 2 },
  { id: "renew", points: 2 },
  { id: "hold", points: 3 },
  { id: "digital", points: 2 },
  { id: "suggest", points: 2 },
  { id: "fees", points: 3 },
];

export default function ServicesPage() {
  const { t } = useLanguage();
  return (
    <>
      <PageBand
        title={t("services.title")}
        lead={t("services.lead")}
        image="/media/study.webp"
        imageSrcSet="/media/study-640.webp 640w, /media/study.webp 1200w"
        imageAlt={t("media.study.alt")}
        imageWidth={1200}
        imageHeight={800}
      />

      <section className="section">
        <div className="wrap services">
          <nav className="services__toc" aria-label={t("services.toc")}>
            <ul>
              {SERVICES.map((service) => (
                <li key={service.id}>
                  <a href={`#${service.id}`}>{t(`services.${service.id}.title`)}</a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="services__list">
            {SERVICES.map((service) => (
              <article className="service" id={service.id} key={service.id}>
                <h2>{t(`services.${service.id}.title`)}</h2>
                <ul>
                  {Array.from({ length: service.points }, (_, point) => (
                    <li key={point}>{t(`services.${service.id}.${point + 1}`)}</li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}
