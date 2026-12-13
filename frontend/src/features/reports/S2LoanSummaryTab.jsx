import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import { buildS2Path, computeMaxLoanCount, downloadCsv } from "./reportsApi.js";

// Report S2: Monthly loans by material type x faculty (JOIN 5 tables + GROUP BY).
export default function S2LoanSummaryTab({ state, onUpdate }) {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const requestPath = buildS2Path(state);
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(requestPath, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({
          status: "ready",
          items: data.items,
          totalLoans: Number(data.total_loans) || data.items.reduce((sum, r) => sum + (Number(r.loan_count) || 0), 0),
          faculties: Array.isArray(data.faculties) ? data.faculties : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [requestPath, token, attempt, t]);

  const maxLoans = result.status === "ready" ? computeMaxLoanCount(result.items) : 1;
  const hasFilters = Boolean(state.year || state.doc_type || state.faculty_id);

  function handleExportCsv() {
    if (result.status !== "ready" || result.items.length === 0) return;
    downloadCsv(
      "report-s2-loans-summary.csv",
      [t("reports.s2.colMonth"), t("reports.s2.colType"), t("reports.s2.colFaculty"), t("reports.s2.colCount")],
      result.items.map((r) => [r.month, t(`docType.${r.doc_type}`) || r.doc_type, r.faculty_name || "", Number(r.loan_count) || 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s2-loans-summary.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s2")}</span>
        <div className="report-pane__intro-actions">
          <button
            type="button"
            className="report-sm-btn"
            disabled={result.status !== "ready" || result.items.length === 0}
            onClick={handleExportCsv}
          >
            {t("reports.exportCsv")}
          </button>
        </div>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.s2.year")}</span>
          <input
            type="number"
            min="2000"
            max="2100"
            className="tabular"
            placeholder="2026"
            value={state.year}
            onChange={(e) => onUpdate({ year: e.target.value })}
          />
        </label>

        <label className="report-field">
          <span>{t("reports.s2.docType")}</span>
          <select value={state.doc_type} onChange={(e) => onUpdate({ doc_type: e.target.value })}>
            <option value="">{t("reports.allDocTypes")}</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>
                {t(`docType.${code}`)}
              </option>
            ))}
          </select>
        </label>

        {result.status === "ready" && result.faculties.length > 0 && (
          <label className="report-field">
            <span>{t("reports.s2.faculty")}</span>
            <select value={state.faculty_id} onChange={(e) => onUpdate({ faculty_id: e.target.value })}>
              <option value="">{t("reports.allFaculties")}</option>
              {result.faculties.map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {hasFilters && (
          <button type="button" className="btn" onClick={() => onUpdate({ year: "", doc_type: "", faculty_id: "" })}>
            {t("reports.clearFilters")}
          </button>
        )}
      </div>

      {result.status === "loading" && <Loading rows={4} />}
      {result.status === "error" && (
        <ErrorState title={t("reports.errorTitle")} message={result.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {result.status === "ready" && result.items.length === 0 && (
        <EmptyState title={t("reports.emptyTitle")} hint={t("reports.emptyHint")}>
          {hasFilters && (
            <button type="button" className="btn btn--primary" onClick={() => onUpdate({ year: "", doc_type: "", faculty_id: "" })}>
              {t("reports.clearFilters")}
            </button>
          )}
        </EmptyState>
      )}

      {result.status === "ready" && result.items.length > 0 && (
        <>
          <div className="report-summary">
            <div className="report-summary__stats">
              <span>
                {t("reports.s2.totalLoans")}: <strong className="tabular">{result.totalLoans.toLocaleString(locale)}</strong>
              </span>
              <span>
                {t("reports.s2.rowsCount")}: <strong className="tabular">{result.items.length.toLocaleString(locale)}</strong>
              </span>
            </div>
          </div>

          <div className="report-table-wrap report-table-wrap--cards">
            <table className="report-table report-table--cards">
              <thead>
                <tr>
                  <th>{t("reports.s2.colMonth")}</th>
                  <th>{t("reports.s2.colType")}</th>
                  <th>{t("reports.s2.colFaculty")}</th>
                  <th className="num">{t("reports.s2.colCount")}</th>
                  <th>{t("reports.s2.colShare")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row, idx) => {
                  const count = Number(row.loan_count) || 0;
                  const pct = Math.round((count / maxLoans) * 100);
                  return (
                    <tr key={`${row.month}-${row.doc_type}-${row.faculty_name}-${idx}`}>
                      <td data-label={t("reports.s2.colMonth")} className="report-mono tabular">
                        {row.month}
                      </td>
                      <td data-label={t("reports.s2.colType")}>{t(`docType.${row.doc_type}`)}</td>
                      <td data-label={t("reports.s2.colFaculty")}>{row.faculty_name || "—"}</td>
                      <td data-label={t("reports.s2.colCount")} className="num">
                        <strong>{count.toLocaleString(locale)}</strong>
                      </td>
                      <td data-label={t("reports.s2.colShare")}>
                        <div className="report-bar" aria-hidden="true">
                          <span className="report-bar__fill" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
