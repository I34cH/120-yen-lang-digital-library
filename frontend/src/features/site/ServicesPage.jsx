import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import "./site.css";

// Default allowances aligned with database/seeds/001_sample_data.sql (reader_types).
const POLICY_ROWS = [
  { key: "student", maxItems: 5, loanDays: 14, maxRenewals: 2, renewDays: 7, maxHolds: 3, holdDays: 3, lateFee: 5000, maxDebt: 100000 },
  { key: "staff", maxItems: 7, loanDays: 21, maxRenewals: 2, renewDays: 7, maxHolds: 3, holdDays: 3, lateFee: 5000, maxDebt: 150000 },
  { key: "lecturer", maxItems: 10, loanDays: 30, maxRenewals: 3, renewDays: 14, maxHolds: 5, holdDays: 5, lateFee: 5000, maxDebt: 200000 },
];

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
        image="/media/study.webp"
        imageSrcSet="/media/study-640.webp 640w, /media/study.webp 1200w"
        imageAlt={t("media.study.alt")}
        imageWidth={1200}
        imageHeight={800}
      />

      {/* 1. MIT-inspired Borrowing & Fee Allowances Matrix */}
      <section className="section section--mist">
        <div className="wrap">
          <div className="section__head">
            <h2 className="section-title">{t("services.matrix.title")}</h2>
            <p>{t("services.matrix.note")}</p>
          </div>

          <div className="policy-matrix-wrap" tabIndex={0} role="region" aria-label={t("services.matrix.title")}>
            <table className="data-table policy-matrix">
              <thead>
                <tr>
                  <th>{t("services.matrix.colGroup")}</th>
                  <th className="policy-matrix__num">{t("services.matrix.colMaxItems")}</th>
                  <th className="policy-matrix__num">{t("services.matrix.colLoanDays")}</th>
                  <th>{t("services.matrix.colRenew")}</th>
                  <th>{t("services.matrix.colHold")}</th>
                  <th className="policy-matrix__num">{t("services.matrix.colLateFee")}</th>
                  <th className="policy-matrix__num">{t("services.matrix.colMaxDebt")}</th>
                </tr>
              </thead>
              <tbody>
                {POLICY_ROWS.map((row) => (
                  <tr key={row.key}>
                    <td data-label={t("services.matrix.colGroup")}>
                      <strong>{t(`services.matrix.${row.key}`)}</strong>
                    </td>
                    <td data-label={t("services.matrix.colMaxItems")} className="tabular policy-matrix__num">
                      {t("services.matrix.itemsUnit", { n: row.maxItems })}
                    </td>
                    <td data-label={t("services.matrix.colLoanDays")} className="tabular policy-matrix__num">
                      {t("services.matrix.daysUnit", { n: row.loanDays })}
                    </td>
                    <td data-label={t("services.matrix.colRenew")} className="tabular">
                      {t("services.matrix.renewVal", { times: row.maxRenewals, days: row.renewDays })}
                    </td>
                    <td data-label={t("services.matrix.colHold")} className="tabular">
                      {t("services.matrix.holdVal", { max: row.maxHolds, days: row.holdDays })}
                    </td>
                    <td data-label={t("services.matrix.colLateFee")} className="tabular policy-matrix__num">
                      {t("services.matrix.feePerDay", { amount: formatVnd(row.lateFee) })}
                    </td>
                    <td data-label={t("services.matrix.colMaxDebt")} className="tabular policy-matrix__num">
                      {formatVnd(row.maxDebt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* 2. Sticky TOC + Numbered Rules with Direct Action Links */}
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

          <div className="services__list">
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
