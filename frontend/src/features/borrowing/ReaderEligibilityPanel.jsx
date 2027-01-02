import { useState } from "react";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { localizeFaculty, localizeReaderType } from "../../core/i18n/localizeTaxonomy.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { evaluateEligibility, formatVnd } from "./borrowingApi.js";

const FINE_TYPE_KEY = {
  late: "ops.fines.typeLate",
  damaged: "ops.fines.typeDamaged",
  lost: "ops.fines.typeLost",
  card_fee: "ops.fines.typeCardFee",
};

export default function ReaderEligibilityPanel({
  reader,
  busyAction,
  onRenew,
  onReportLost,
  onCollectFine,
}) {
  const { t, lang } = useLanguage();
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const eligibility = evaluateEligibility(reader);
  const activeLoans = reader.active_loans || [];
  const unpaidFines = reader.unpaid_fines || [];

  const overDebt =
    Number.isFinite(Number(reader.max_debt)) && (Number(reader.debt_total) || 0) > Number(reader.max_debt);

  return (
    <div className="desk-reader">
      <div className="desk-reader__header">
        <div>
          <h2 className="desk-reader__name">{reader.full_name}</h2>
          <p className="desk-reader__meta tabular">
            {t("ops.desk.cardCode")}: <strong className="bo-mono">{reader.card_no}</strong>
            {reader.reader_type && ` · ${localizeReaderType(reader.reader_type, lang)}`}
            {reader.faculty_name && ` · ${localizeFaculty(reader.faculty_name, lang)}`}
            {reader.card_expiry && ` · ${t("ops.desk.cardExpiry")}: ${formatShortDate(reader.card_expiry)}`}
          </p>
        </div>
        <span className={`bo-pill ${eligibility.eligible ? "bo-pill--ok" : "bo-pill--danger"}`}>
          {eligibility.eligible ? t("ops.desk.eligible") : t("ops.desk.ineligible")}
        </span>
      </div>

      <dl className="desk-kpis">
        <div>
          <dt>{t("ops.desk.kpiQuota")}</dt>
          <dd className="tabular">
            {reader.active_loans_count ?? activeLoans.length} / {reader.max_items ?? t("ops.common.emptyDash")}
          </dd>
        </div>
        <div>
          <dt>{t("ops.desk.kpiOverdue")}</dt>
          <dd className="tabular">{reader.overdue_count ?? 0}</dd>
        </div>
        <div>
          <dt>{t("ops.desk.kpiDebt")}</dt>
          <dd className="tabular">{formatVnd(reader.debt_total)}</dd>
        </div>
      </dl>

      {!eligibility.eligible && (
        <div className="form-alert" role="alert">
          <strong>{t("ops.desk.blockTitle")}:</strong>
          <ul className="desk-reasons">
            {eligibility.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
          {overDebt && unpaidFines.length > 0 && (
            <a href="#desk-fines-section" className="bo-btn-sm bo-btn-sm--primary desk-jump-btn">
              {t("ops.desk.jumpToFines")}
            </a>
          )}
        </div>
      )}

      <div className="desk-section">
        <h3>{t("ops.desk.activeLoans", { count: activeLoans.length })}</h3>
        {activeLoans.length === 0 ? (
          <p className="bo-muted-note">{t("ops.desk.noActiveLoans")}</p>
        ) : (
          <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.desk.activeLoans", { count: activeLoans.length })}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ops.desk.colBarcode")}</th>
                  <th>{t("ops.desk.colTitle")}</th>
                  <th className="num">{t("ops.desk.colDueAt")}</th>
                  <th>{t("ops.common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {activeLoans.map((item) => (
                  <tr key={item.id}>
                    <td data-label={t("ops.desk.colBarcode")} className="bo-mono">
                      {item.barcode}
                    </td>
                    <td data-label={t("ops.desk.colTitle")} className="data-table__break">
                      {item.title}
                    </td>
                    <td data-label={t("ops.desk.colDueAt")} className="num">
                      {formatShortDate(item.due_at) || t("ops.common.emptyDash")}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        <button
                          type="button"
                          className="bo-btn-sm"
                          disabled={busyAction === `renew-${item.id}`}
                          onClick={() => onRenew(item.id)}
                        >
                          {t("ops.desk.renewBtn")}
                        </button>
                        <button
                          type="button"
                          className="bo-btn-sm bo-btn-sm--danger"
                          disabled={busyAction === `lost-${item.id}`}
                          onClick={() => onReportLost(item)}
                        >
                          {t("ops.desk.reportLostBtn")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {unpaidFines.length > 0 && (
        <div id="desk-fines-section" className="desk-section">
          <div className="desk-section__bar">
            <h3>{t("ops.desk.unpaidFines", { count: unpaidFines.length })}</h3>
            <label className="desk-inline-select">
              <span>{t("ops.desk.paymentMethod")}</span>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                <option value="cash">{t("ops.desk.methodCash")}</option>
                <option value="transfer">{t("ops.desk.methodTransfer")}</option>
              </select>
            </label>
          </div>

          <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.desk.unpaidFines", { count: unpaidFines.length })}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ops.desk.colFineId")}</th>
                  <th>{t("ops.desk.colFineType")}</th>
                  <th className="num">{t("ops.desk.colRemaining")}</th>
                  <th>{t("ops.common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {unpaidFines.map((fine) => (
                  <tr key={fine.id}>
                    <td data-label={t("ops.desk.colFineId")} className="bo-mono">
                      #{fine.id}
                    </td>
                    <td data-label={t("ops.desk.colFineType")}>
                      {FINE_TYPE_KEY[fine.type] ? t(FINE_TYPE_KEY[fine.type]) : fine.type}
                    </td>
                    <td data-label={t("ops.desk.colRemaining")} className="num">
                      {formatVnd(fine.remaining_amount ?? fine.amount)}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <button
                        type="button"
                        className="bo-btn-sm bo-btn-sm--primary"
                        disabled={busyAction === `fine-${fine.id}`}
                        onClick={() =>
                          onCollectFine(fine.id, fine.remaining_amount ?? fine.amount, paymentMethod)
                        }
                      >
                        {t("ops.desk.collectFull")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
