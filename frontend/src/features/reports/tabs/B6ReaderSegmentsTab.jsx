import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { formatVnd } from "../../borrowing/borrowingApi.js";
import { buildB6Path, downloadCsv } from "../reportsApi.js";

// B6: Reader behavioral segmentation into 4 cohorts (CTE + CASE).
export function B6ReaderSegmentsTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ faculty_id: "", reader_type_id: "" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildB6Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({
          status: "ready",
          items: data.items,
          totalReaders: Number(data.total_readers) || data.items.reduce((s, r) => s + (Number(r.reader_count) || 0), 0),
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
      "report-b6-reader-segments.csv",
      [t("reports.b6.colSegment"), t("reports.b6.colCount"), t("reports.b6.colShare"), t("reports.b6.colAvgLoans"), t("reports.b6.colAvgLate"), t("reports.b6.colDebt")],
      result.items.map((r) => [t(`reports.b6.seg.${r.segment}`), r.reader_count ?? 0, `${r.share_pct ?? 0}%`, r.avg_loans ?? 0, r.avg_late_count ?? 0, r.total_debt ?? 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-b6-reader-segments.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.b6")}</span>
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
          <div className="report-summary">
            <div className="report-summary__stats">
              <span>
                {t("reports.b6.totalReaders")}: <strong className="tabular">{result.totalReaders.toLocaleString(locale)}</strong>
              </span>
            </div>
          </div>

          <div className="r-stack r-stack--wide" aria-hidden="true">
            {result.items.map((row) => (
              <span
                key={row.segment}
                className={`r-stack__seg r-seg--${row.segment}`}
                style={{ width: `${Number(row.share_pct) || 0}%` }}
              />
            ))}
          </div>

          <div className="report-kpis">
            {result.items.map((row) => (
              <div
                key={row.segment}
                className={`report-kpi ${
                  row.segment === "active"
                    ? "report-kpi--ok"
                    : row.segment === "frequent_late"
                      ? "report-kpi--danger"
                      : row.segment === "dormant_12m"
                        ? "report-kpi--warn"
                        : ""
                }`}
              >
                <span className="report-kpi__label">{t(`reports.b6.seg.${row.segment}`)}</span>
                <span className="report-kpi__val">{Number(row.reader_count ?? 0).toLocaleString(locale)}</span>
                <span className="report-kpi__sub">{Number(row.share_pct ?? 0).toFixed(1)}%</span>
              </div>
            ))}
          </div>

          <div className="report-table-wrap report-table-wrap--cards">
            <table className="report-table report-table--cards">
              <thead>
                <tr>
                  <th>{t("reports.b6.colSegment")}</th>
                  <th className="num">{t("reports.b6.colCount")}</th>
                  <th className="num">{t("reports.b6.colShare")}</th>
                  <th className="num">{t("reports.b6.colAvgLoans")}</th>
                  <th className="num">{t("reports.b6.colAvgLate")}</th>
                  <th className="num">{t("reports.b6.colDebt")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => (
                  <tr key={row.segment}>
                    <td data-label={t("reports.b6.colSegment")}>
                      <span className="r-legend__item">
                        <span className={`r-legend__dot r-seg--${row.segment}`} />
                        <strong>{t(`reports.b6.seg.${row.segment}`)}</strong>
                      </span>
                    </td>
                    <td data-label={t("reports.b6.colCount")} className="num"><strong>{Number(row.reader_count ?? 0).toLocaleString(locale)}</strong></td>
                    <td data-label={t("reports.b6.colShare")} className="num">{Number(row.share_pct ?? 0).toFixed(1)}%</td>
                    <td data-label={t("reports.b6.colAvgLoans")} className="num">{Number(row.avg_loans ?? 0).toFixed(1)}</td>
                    <td data-label={t("reports.b6.colAvgLate")} className="num">{Number(row.avg_late_count ?? 0).toFixed(1)}</td>
                    <td data-label={t("reports.b6.colDebt")} className="num">{formatVnd(row.total_debt ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
