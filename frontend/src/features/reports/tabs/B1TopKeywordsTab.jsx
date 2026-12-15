import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { buildB1Path, computeDeltaPct, computeMaxMetric, downloadCsv } from "../reportsApi.js";

// B1: Top search keywords by week/month compared with previous period (LAG()).
export function B1TopKeywordsTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [period, setPeriod] = useState("month");
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildB1Path({ period });

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  const maxSearches = result.status === "ready"
    ? computeMaxMetric(result.items, (r) => Math.max(Number(r.search_count) || 0, Number(r.prev_count) || 0))
    : 1;

  function exportCsv() {
    downloadCsv(
      `report-b1-top-keywords-${period}.csv`,
      [t("reports.b1.colKeyword"), t("reports.b1.colCurrent"), t("reports.b1.colPrev"), t("reports.b1.colDelta"), t("reports.b1.colAvgResults")],
      result.items.map((r) => [r.query_text, r.search_count ?? 0, r.prev_count ?? 0, r.delta_pct ?? "", r.avg_results ?? 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: `report-b1-top-keywords-${period}.csv` });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.b1")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.b1.period")}</span>
          <select value={period} onChange={(e) => setPeriod(e.target.value)}>
            <option value="week">{t("reports.b1.week")}</option>
            <option value="month">{t("reports.b1.month")}</option>
          </select>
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
        <div className="report-table-wrap report-table-wrap--cards">
          <table className="report-table report-table--cards">
            <thead>
              <tr>
                <th>{t("reports.b1.colKeyword")}</th>
                <th className="num">{t("reports.b1.colCurrent")}</th>
                <th className="num">{t("reports.b1.colPrev")}</th>
                <th className="num">{t("reports.b1.colDelta")}</th>
                <th>{t("reports.s2.colShare")}</th>
                <th className="num">{t("reports.b1.colAvgResults")}</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((row, idx) => {
                const cur = Number(row.search_count) || 0;
                const prev = Number(row.prev_count) || 0;
                const delta = computeDeltaPct(cur, prev);
                return (
                  <tr key={`${row.query_text}-${idx}`}>
                    <td data-label={t("reports.b1.colKeyword")}><strong>{row.query_text}</strong></td>
                    <td data-label={t("reports.b1.colCurrent")} className="num"><strong>{cur.toLocaleString(locale)}</strong></td>
                    <td data-label={t("reports.b1.colPrev")} className="num">{prev.toLocaleString(locale)}</td>
                    <td data-label={t("reports.b1.colDelta")} className="num">
                      {delta.kind === "new" ? (
                        <span className="r-tag r-tag--new">{t("reports.b1.newTag")}</span>
                      ) : (
                        <span className={`r-tag ${delta.kind === "up" ? "r-tag--up" : delta.kind === "down" ? "r-tag--down" : ""}`}>
                          {delta.pct > 0 ? `+${delta.pct}%` : `${delta.pct}%`}
                        </span>
                      )}
                    </td>
                    <td data-label={t("reports.s2.colShare")}>
                      <div className="r-dual-bar" aria-hidden="true">
                        <div className="r-dual-bar__row">
                          <span className="r-dual-bar__cur" style={{ width: `${Math.round((cur / maxSearches) * 100)}%` }} />
                        </div>
                        <div className="r-dual-bar__row">
                          <span className="r-dual-bar__prev" style={{ width: `${Math.round((prev / maxSearches) * 100)}%` }} />
                        </div>
                      </div>
                    </td>
                    <td data-label={t("reports.b1.colAvgResults")} className="num">{Number(row.avg_results ?? 0).toFixed(1)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
