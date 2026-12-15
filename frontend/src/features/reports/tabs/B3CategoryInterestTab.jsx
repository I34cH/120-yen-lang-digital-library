import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { buildB3Path, computeMaxMetric, downloadCsv } from "../reportsApi.js";

// B3: Category interest by faculty / reader type (UNION ALL searches + views + loans).
export function B3CategoryInterestTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ faculty_id: "", reader_type_id: "", date_from: "", date_to: "" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildB3Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({
          status: "ready",
          items: data.items,
          faculties: Array.isArray(data.faculties) ? data.faculties : [],
          readerTypes: Array.isArray(data.reader_types) ? data.reader_types : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  function exportCsv() {
    downloadCsv(
      "report-b3-category-interest.csv",
      [t("reports.s4.colCategory"), t("reports.s2.colFaculty"), t("reports.b3.readerType"), t("reports.b3.colSearches"), t("reports.b3.colViews"), t("reports.b3.colLoans"), t("reports.b3.colTotal")],
      result.items.map((r) => [r.category_name, r.faculty_name || "", r.reader_type_name || "", r.search_count ?? 0, r.view_count ?? 0, r.loan_count ?? 0, r.total_interactions ?? 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-b3-category-interest.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.b3")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        {result.status === "ready" && result.faculties.length > 0 && (
          <label className="report-field">
            <span>{t("reports.s2.faculty")}</span>
            <select value={filters.faculty_id} onChange={(e) => setFilters((f) => ({ ...f, faculty_id: e.target.value }))}>
              <option value="">{t("reports.allFaculties")}</option>
              {result.faculties.map((f) => <option key={f.id} value={String(f.id)}>{f.name}</option>)}
            </select>
          </label>
        )}
        {result.status === "ready" && result.readerTypes.length > 0 && (
          <label className="report-field">
            <span>{t("reports.b3.readerType")}</span>
            <select value={filters.reader_type_id} onChange={(e) => setFilters((f) => ({ ...f, reader_type_id: e.target.value }))}>
              <option value="">{t("reports.allReaderTypes")}</option>
              {result.readerTypes.map((rt) => <option key={rt.id} value={String(rt.id)}>{rt.name}</option>)}
            </select>
          </label>
        )}
        <label className="report-field">
          <span>{t("admin.audit.dateFrom")}</span>
          <input type="date" value={filters.date_from} onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))} />
        </label>
        <label className="report-field">
          <span>{t("admin.audit.dateTo")}</span>
          <input type="date" value={filters.date_to} onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))} />
        </label>
      </div>

      {result.status === "loading" && <Loading rows={4} />}
      {result.status === "error" && (
        <ErrorState title={t("reports.errorTitle")} message={result.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {result.status === "ready" && result.items.length === 0 && (
        <EmptyState title={t("reports.emptyTitle")} hint={t("reports.emptyHint")} />
      )}
      {result.status === "ready" && result.items.length > 0 && (
        <>
          <div className="r-legend" aria-hidden="true">
            <span className="r-legend__item"><span className="r-legend__dot r-seg--search" />{t("reports.b3.colSearches")}</span>
            <span className="r-legend__item"><span className="r-legend__dot r-seg--view" />{t("reports.b3.colViews")}</span>
            <span className="r-legend__item"><span className="r-legend__dot r-seg--loan" />{t("reports.b3.colLoans")}</span>
          </div>

          <div className="report-table-wrap report-table-wrap--cards">
            <table className="report-table report-table--cards">
              <thead>
                <tr>
                  <th>{t("reports.s4.colCategory")}</th>
                  <th>{t("reports.s2.colFaculty")}</th>
                  <th>{t("reports.b3.readerType")}</th>
                  <th className="num">{t("reports.b3.colSearches")}</th>
                  <th className="num">{t("reports.b3.colViews")}</th>
                  <th className="num">{t("reports.b3.colLoans")}</th>
                  <th className="num">{t("reports.b3.colTotal")}</th>
                  <th>{t("reports.b3.colMix")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row, idx) => {
                  const s = Number(row.search_count) || 0;
                  const v = Number(row.view_count) || 0;
                  const l = Number(row.loan_count) || 0;
                  const tot = Number(row.total_interactions) || s + v + l || 1;
                  return (
                    <tr key={`${row.category_id}-${row.faculty_name}-${idx}`}>
                      <td data-label={t("reports.s4.colCategory")}><strong>{row.category_name}</strong></td>
                      <td data-label={t("reports.s2.colFaculty")}>{row.faculty_name || "—"}</td>
                      <td data-label={t("reports.b3.readerType")}>{row.reader_type_name || "—"}</td>
                      <td data-label={t("reports.b3.colSearches")} className="num">{s.toLocaleString(locale)}</td>
                      <td data-label={t("reports.b3.colViews")} className="num">{v.toLocaleString(locale)}</td>
                      <td data-label={t("reports.b3.colLoans")} className="num">{l.toLocaleString(locale)}</td>
                      <td data-label={t("reports.b3.colTotal")} className="num"><strong>{tot.toLocaleString(locale)}</strong></td>
                      <td data-label={t("reports.b3.colMix")}>
                        <div className="r-stack" aria-hidden="true">
                          <span className="r-stack__seg r-seg--search" style={{ width: `${(s / tot) * 100}%` }} />
                          <span className="r-stack__seg r-seg--view" style={{ width: `${(v / tot) * 100}%` }} />
                          <span className="r-stack__seg r-seg--loan" style={{ width: `${(l / tot) * 100}%` }} />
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
