import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { B4_DOW_ORDER, buildB4Path, buildPeakHoursMatrix, downloadCsv } from "../reportsApi.js";

// B4: Peak hours heatmap (extract(hour/dow) from loans & searches) rendered in pure CSS.
export function B4PeakHoursTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ metric: "all", date_from: "", date_to: "" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildB4Path(filters);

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

  const matrix = result.status === "ready" ? buildPeakHoursMatrix(result.items, filters.metric) : null;

  function exportCsv() {
    downloadCsv(
      "report-b4-peak-hours.csv",
      [t("reports.b4.hourCol"), ...B4_DOW_ORDER.map((d) => t(`reports.b4.dow.${d}`))],
      matrix.rows.map((r) => [`${String(r.hour).padStart(2, "0")}:00`, ...r.cells.map((c) => c.value)])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-b4-peak-hours.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.b4")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.b4.metric")}</span>
          <select value={filters.metric} onChange={(e) => setFilters((f) => ({ ...f, metric: e.target.value }))}>
            <option value="all">{t("reports.b4.metricAll")}</option>
            <option value="loans">{t("reports.b4.metricLoans")}</option>
            <option value="searches">{t("reports.b4.metricSearches")}</option>
          </select>
        </label>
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
      {result.status === "ready" && result.items.length > 0 && matrix && (
        <div className="heatmap-card">
          <div className="heatmap-head">
            <span>
              {matrix.peak &&
                t("reports.b4.peakSummary", {
                  slot: `${t(`reports.b4.dow.${matrix.peak.dow}`)} · ${String(matrix.peak.hour).padStart(2, "0")}:00`,
                  count: matrix.peak.value.toLocaleString(locale),
                })}
            </span>
            <span className="heatmap-scale" aria-hidden="true">
              {t("reports.b4.legendLow")}
              {[0, 1, 2, 3, 4].map((lv) => (
                <span key={lv} className={`heatmap-swatch hm-${lv}`} />
              ))}
              {t("reports.b4.legendHigh")}
            </span>
          </div>

          <div className="heatmap-scroll">
            <table className="heatmap-table">
              <thead>
                <tr>
                  <th>{t("reports.b4.hourCol")}</th>
                  {B4_DOW_ORDER.map((dow) => (
                    <th key={dow}>{t(`reports.b4.dow.${dow}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matrix.rows.map((row) => (
                  <tr key={row.hour}>
                    <th className="report-mono">{String(row.hour).padStart(2, "0")}:00</th>
                    {row.cells.map((cell) => (
                      <td
                        key={`${cell.dow}-${cell.hour}`}
                        className={`heatmap-cell hm-${cell.level}`}
                        title={`${t(`reports.b4.dow.${cell.dow}`)} ${String(cell.hour).padStart(2, "0")}:00 — ${cell.value}`}
                      >
                        {cell.value > 0 ? cell.value.toLocaleString(locale) : "·"}
                      </td>
                    ))}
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
