import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import PageControls from "../catalog/PageControls.jsx";
import { REPORT_PAGE_SIZE, buildS3Path, downloadCsv } from "./reportsApi.js";

// Report S3: Overdue items paired with live reader debt (v_reader_debt, paginated).
export default function S3OverdueDebtTab({ state, onUpdate }) {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const requestPath = buildS3Path(state);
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
          total: Number(data.total) || 0,
          faculties: Array.isArray(data.faculties) ? data.faculties : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [requestPath, token, attempt, t]);

  const pages = result.status === "ready" ? Math.max(1, Math.ceil(result.total / REPORT_PAGE_SIZE)) : 1;
  const hasFilters = Boolean(state.faculty_id || state.min_days_late);

  function handleExportCsv() {
    if (result.status !== "ready" || result.items.length === 0) return;
    downloadCsv(
      "report-s3-overdue-debt.csv",
      [
        t("reports.s3.colCard"),
        t("reports.s3.colReader"),
        t("reports.s2.colFaculty"),
        t("reports.s3.colTitle"),
        t("reports.s3.colBarcode"),
        t("reports.s3.colDue"),
        t("reports.s3.colLate"),
        t("reports.s3.colDebt"),
      ],
      result.items.map((r) => [
        r.card_no,
        r.reader_name,
        r.faculty_name || "",
        r.title,
        r.barcode,
        formatShortDate(r.due_at),
        Number(r.days_overdue) || 0,
        Number(r.reader_debt) || 0,
      ])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s3-overdue-debt.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s3")}</span>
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
          <span>{t("reports.s3.minDays")}</span>
          <input
            type="number"
            min="1"
            className="tabular"
            placeholder="7"
            value={state.min_days_late}
            onChange={(e) => onUpdate({ min_days_late: e.target.value, page: 1 })}
          />
        </label>

        {result.status === "ready" && result.faculties.length > 0 && (
          <label className="report-field">
            <span>{t("reports.s2.faculty")}</span>
            <select value={state.faculty_id} onChange={(e) => onUpdate({ faculty_id: e.target.value, page: 1 })}>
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
          <button type="button" className="btn" onClick={() => onUpdate({ faculty_id: "", min_days_late: "", page: 1 })}>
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
            <button type="button" className="btn btn--primary" onClick={() => onUpdate({ faculty_id: "", min_days_late: "", page: 1 })}>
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
                {t("reports.s3.totalOverdue")}: <strong className="tabular">{result.total.toLocaleString(locale)}</strong>
              </span>
            </div>
          </div>

          <div className="report-table-wrap report-table-wrap--cards">
            <table className="report-table report-table--cards">
              <thead>
                <tr>
                  <th>{t("reports.s3.colCard")}</th>
                  <th>{t("reports.s3.colReader")}</th>
                  <th>{t("reports.s2.colFaculty")}</th>
                  <th>{t("reports.s3.colTitle")}</th>
                  <th>{t("reports.s3.colDue")}</th>
                  <th className="num">{t("reports.s3.colLate")}</th>
                  <th className="num">{t("reports.s3.colDebt")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => (
                  <tr key={row.loan_item_id || `${row.card_no}-${row.barcode}`}>
                    <td data-label={t("reports.s3.colCard")} className="report-mono tabular">
                      {row.card_no}
                    </td>
                    <td data-label={t("reports.s3.colReader")}>{row.reader_name}</td>
                    <td data-label={t("reports.s2.colFaculty")}>{row.faculty_name || "—"}</td>
                    <td data-label={t("reports.s3.colTitle")}>
                      <strong>{row.title}</strong>
                      <div className="report-sub report-mono tabular">{row.barcode}</div>
                    </td>
                    <td data-label={t("reports.s3.colDue")} className="tabular">
                      {formatShortDate(row.due_at) || "—"}
                    </td>
                    <td data-label={t("reports.s3.colLate")} className="num">
                      <span className="r-tag r-tag--danger">
                        {t("reports.s3.daysSuffix", { count: Number(row.days_overdue) || 0 })}
                      </span>
                    </td>
                    <td data-label={t("reports.s3.colDebt")} className="num">
                      <strong>{formatVnd(row.reader_debt)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="report-footer">
            <span className="report-sub tabular">
              {t("reports.pageLabel", { page: state.page, pages })}
            </span>
            <PageControls page={state.page} pages={pages} onChange={(nextPage) => onUpdate({ page: nextPage })} t={t} />
          </div>
        </>
      )}
    </div>
  );
}
