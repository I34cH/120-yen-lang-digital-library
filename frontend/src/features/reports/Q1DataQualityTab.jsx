import { useEffect, useState } from "react";
import { Link } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { Q1_FIELDS, buildQ1Path, computeMaxMetric, downloadCsv } from "./reportsApi.js";

function renderPctCell(value) {
  if (value === null || value === undefined || value === "") {
    return <span className="q1-pct q1-pct--na">—</span>;
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return <span className="q1-pct q1-pct--na">—</span>;
  const tone = num >= 90 ? "q1-pct--hi" : num >= 65 ? "q1-pct--mid" : "q1-pct--lo";
  return <span className={`q1-pct ${tone}`}>{Math.round(num)}%</span>;
}

// Q1: Metadata completeness by material type & source sheet (v_title_quality) + weekly cleanup trend (catalog_edits).
export default function Q1DataQualityTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ doc_type: "", source_sheet: "", weeks: "8" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildQ1Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!data || (!Array.isArray(data.by_group) && !Array.isArray(data.weekly_progress))) {
          throw new Error(t("state.error.format"));
        }
        setResult({
          status: "ready",
          summary: data.summary || {},
          byGroup: Array.isArray(data.by_group) ? data.by_group : [],
          weekly: Array.isArray(data.weekly_progress) ? data.weekly_progress : [],
          sheets: Array.isArray(data.source_sheets) ? data.source_sheets : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  const maxEdits = result.status === "ready" ? computeMaxMetric(result.weekly, (w) => w.edits_count) : 1;

  function exportCsv() {
    if (result.status !== "ready" || result.byGroup.length === 0) return;
    downloadCsv(
      "report-q1-data-quality.csv",
      [
        t("reports.s2.colType"),
        t("reports.q1.colSheet"),
        t("reports.q1.colTitles"),
        t("reports.q1.colScore"),
        ...Q1_FIELDS.map((f) => t(`reports.q1.field.${f}`)),
      ],
      result.byGroup.map((row) => [
        t(`docType.${row.doc_type}`),
        row.source_sheet || "",
        row.title_count ?? 0,
        `${Number(row.avg_completeness_score ?? 0).toFixed(1)}%`,
        ...Q1_FIELDS.map((f) => (row.fields?.[f] ?? "")),
      ])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-q1-data-quality.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.q1")}</span>
        <div className="report-pane__intro-actions">
          <Link to="/thu-thu/chuan-hoa" className="report-sm-btn">
            {t("reports.q1.openQueue")} →
          </Link>
          <button
            type="button"
            className="report-sm-btn"
            disabled={result.status !== "ready" || result.byGroup.length === 0}
            onClick={exportCsv}
          >
            {t("reports.exportCsv")}
          </button>
        </div>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.s2.docType")}</span>
          <select value={filters.doc_type} onChange={(e) => setFilters((f) => ({ ...f, doc_type: e.target.value }))}>
            <option value="">{t("reports.allDocTypes")}</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>{t(`docType.${code}`)}</option>
            ))}
          </select>
        </label>
        {result.status === "ready" && result.sheets.length > 0 && (
          <label className="report-field">
            <span>{t("reports.q1.sheet")}</span>
            <select value={filters.source_sheet} onChange={(e) => setFilters((f) => ({ ...f, source_sheet: e.target.value }))}>
              <option value="">{t("reports.allSheets")}</option>
              {result.sheets.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
        )}
        <label className="report-field">
          <span>{t("reports.q1.weeks")}</span>
          <select value={filters.weeks} onChange={(e) => setFilters((f) => ({ ...f, weeks: e.target.value }))}>
            <option value="4">4</option>
            <option value="8">8</option>
            <option value="12">12</option>
          </select>
        </label>
      </div>

      {result.status === "loading" && <Loading rows={4} />}
      {result.status === "error" && (
        <ErrorState title={t("reports.errorTitle")} message={result.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {result.status === "ready" && result.byGroup.length === 0 && result.weekly.length === 0 && (
        <EmptyState title={t("reports.emptyTitle")} hint={t("reports.emptyHint")} />
      )}
      {result.status === "ready" && (result.byGroup.length > 0 || result.weekly.length > 0) && (
        <>
          <div className="report-kpis">
            <div className="report-kpi report-kpi--ok">
              <span className="report-kpi__label">{t("reports.q1.avgScore")}</span>
              <span className="report-kpi__val">{Number(result.summary.avg_completeness_score ?? 0).toFixed(1)}%</span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi__label">{t("reports.q1.totalTitles")}</span>
              <span className="report-kpi__val">{Number(result.summary.total_titles ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi report-kpi--ok">
              <span className="report-kpi__label">{t("reports.q1.completeTitles")}</span>
              <span className="report-kpi__val">{Number(result.summary.complete_titles ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi report-kpi--warn">
              <span className="report-kpi__label">{t("reports.q1.incompleteTitles")}</span>
              <span className="report-kpi__val">{Number(result.summary.incomplete_titles ?? 0).toLocaleString(locale)}</span>
            </div>
          </div>

          {result.byGroup.length > 0 && (
            <div className="q1-block">
              <h2 className="q1-block__title">{t("reports.q1.fieldsHeading")}</h2>
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>{t("reports.s2.colType")}</th>
                      <th>{t("reports.q1.colSheet")}</th>
                      <th className="num">{t("reports.q1.colTitles")}</th>
                      <th className="num">{t("reports.q1.colScore")}</th>
                      {Q1_FIELDS.map((field) => (
                        <th key={field} className="num">{t(`reports.q1.field.${field}`)}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {result.byGroup.map((row, idx) => (
                      <tr key={`${row.doc_type}-${row.source_sheet}-${idx}`}>
                        <td><strong>{t(`docType.${row.doc_type}`)}</strong></td>
                        <td className="report-mono">{row.source_sheet || "—"}</td>
                        <td className="num">{Number(row.title_count ?? 0).toLocaleString(locale)}</td>
                        <td className="num">{renderPctCell(row.avg_completeness_score)}</td>
                        {Q1_FIELDS.map((field) => (
                          <td key={field} className="num">{renderPctCell(row.fields?.[field])}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {result.weekly.length > 0 && (
            <div className="q1-block">
              <h2 className="q1-block__title">{t("reports.q1.weeklyHeading")}</h2>
              <div className="weekly-chart" role="img" aria-label={t("reports.q1.weeklyHeading")}>
                {result.weekly.map((w, idx) => {
                  const edits = Number(w.edits_count) || 0;
                  const pct = Math.max(4, Math.round((edits / maxEdits) * 100));
                  return (
                    <div key={`${w.week_start}-${idx}`} className="weekly-col">
                      <span className="weekly-col__val">{edits.toLocaleString(locale)}</span>
                      <div className="weekly-col__track">
                        <span className="weekly-col__fill" style={{ height: `${pct}%` }} />
                      </div>
                      <span className="weekly-col__label">{formatShortDate(w.week_start) || w.week_start}</span>
                    </div>
                  );
                })}
              </div>

              <div className="report-table-wrap report-table-wrap--cards">
                <table className="report-table report-table--cards">
                  <thead>
                    <tr>
                      <th>{t("reports.q1.colWeek")}</th>
                      <th className="num">{t("reports.q1.colEdits")}</th>
                      <th className="num">{t("reports.q1.colImproved")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {result.weekly.map((w, idx) => (
                      <tr key={`tbl-${w.week_start}-${idx}`}>
                        <td data-label={t("reports.q1.colWeek")} className="report-mono tabular">
                          {formatShortDate(w.week_start) || w.week_start}
                        </td>
                        <td data-label={t("reports.q1.colEdits")} className="num">
                          <strong>{Number(w.edits_count ?? 0).toLocaleString(locale)}</strong>
                        </td>
                        <td data-label={t("reports.q1.colImproved")} className="num">
                          {Number(w.titles_improved ?? 0).toLocaleString(locale)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
