import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { buildB2Path, computeMaxMetric, createPurchaseRequestFromReport, downloadCsv } from "../reportsApi.js";

// B2: Zero-result search keywords (result_count = 0) with direct M10 purchase request action.
export function B2ZeroResultsTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ date_from: "", date_to: "", min_count: "" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [requested, setRequested] = useState({});
  const [busyKey, setBusyKey] = useState("");
  const path = buildB2Path(filters);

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

  const maxCount = result.status === "ready" ? computeMaxMetric(result.items, (r) => r.search_count) : 1;

  async function handleCreateRequest(row) {
    const key = row.query_text;
    if (busyKey || requested[key] || row.has_purchase_request) return;
    setBusyKey(key);
    try {
      await createPurchaseRequestFromReport(
        {
          source_type: "report_b2",
          requested_title: row.query_text,
          reason: t("reports.b2.purchaseReason", { count: Number(row.search_count || 0) }),
        },
        token
      );
      setRequested((prev) => ({ ...prev, [key]: true }));
      notify({ kind: "success", title: t("reports.purchaseCreated"), message: row.query_text });
    } catch (error) {
      notify({ kind: "error", title: t("reports.purchaseErr"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  function exportCsv() {
    downloadCsv(
      "report-b2-zero-result-keywords.csv",
      [t("reports.b1.colKeyword"), t("reports.b2.colSearches"), t("reports.b2.colLastAt")],
      result.items.map((r) => [r.query_text, r.search_count ?? 0, formatShortDate(r.last_searched_at)])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-b2-zero-result-keywords.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.b2")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("admin.audit.dateFrom")}</span>
          <input type="date" value={filters.date_from} onChange={(e) => setFilters((f) => ({ ...f, date_from: e.target.value }))} />
        </label>
        <label className="report-field">
          <span>{t("admin.audit.dateTo")}</span>
          <input type="date" value={filters.date_to} onChange={(e) => setFilters((f) => ({ ...f, date_to: e.target.value }))} />
        </label>
        <label className="report-field">
          <span>{t("reports.b2.minCount")}</span>
          <input
            type="number"
            min="1"
            placeholder="2"
            className="tabular"
            value={filters.min_count}
            onChange={(e) => setFilters((f) => ({ ...f, min_count: e.target.value }))}
          />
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
                <th className="num">{t("reports.b2.colSearches")}</th>
                <th>{t("reports.s2.colShare")}</th>
                <th>{t("reports.b2.colLastAt")}</th>
                <th>{t("reports.b2.colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((row, idx) => {
                const count = Number(row.search_count) || 0;
                const pct = Math.round((count / maxCount) * 100);
                const done = Boolean(requested[row.query_text] || row.has_purchase_request);
                return (
                  <tr key={`${row.query_text}-${idx}`}>
                    <td data-label={t("reports.b1.colKeyword")}><strong>{row.query_text}</strong></td>
                    <td data-label={t("reports.b2.colSearches")} className="num"><strong>{count.toLocaleString(locale)}</strong></td>
                    <td data-label={t("reports.s2.colShare")}>
                      <div className="report-bar" aria-hidden="true">
                        <span className="report-bar__fill report-bar__fill--danger" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td data-label={t("reports.b2.colLastAt")} className="tabular">{formatShortDate(row.last_searched_at) || "—"}</td>
                    <td data-label={t("reports.b2.colAction")}>
                      <button
                        type="button"
                        className="report-sm-btn"
                        disabled={done || busyKey === row.query_text}
                        onClick={() => handleCreateRequest(row)}
                      >
                        {done ? t("reports.purchaseAlready") : t("reports.createPurchaseBtn")}
                      </button>
                    </td>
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
