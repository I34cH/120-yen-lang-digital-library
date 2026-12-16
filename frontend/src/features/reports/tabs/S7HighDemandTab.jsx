import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../../catalog/docTypes.js";
import { buildS7Path, computeMaxMetric, createPurchaseRequestFromReport, downloadCsv } from "../reportsApi.js";

// S7: High-demand ratio = (loans + holds + views) / copies with direct M10 acquisition action.
export function S7HighDemandTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ doc_type: "", category_id: "", min_ratio: "", limit: "20" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [requestedIds, setRequestedIds] = useState({});
  const [busyId, setBusyId] = useState("");
  const path = buildS7Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({
          status: "ready",
          items: data.items,
          categories: Array.isArray(data.categories) ? data.categories : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  const maxRatio = result.status === "ready" ? computeMaxMetric(result.items, (r) => r.demand_ratio) : 1;

  async function handleRequestPurchase(row) {
    const key = String(row.title_id || row.call_number);
    if (busyId || requestedIds[key]) return;
    setBusyId(key);
    try {
      await createPurchaseRequestFromReport(
        {
          source_type: "report_s7",
          requested_title: row.title,
          reason: t("reports.s7.purchaseReason", {
            ratio: Number(row.demand_ratio || 0).toFixed(1),
            loans: Number(row.loan_count || 0),
            holds: Number(row.waiting_count || 0),
            copies: Number(row.copy_count || 0),
          }),
          linked_title_id: row.title_id,
        },
        token
      );
      setRequestedIds((prev) => ({ ...prev, [key]: true }));
      notify({ kind: "success", title: t("reports.purchaseCreated"), message: row.title });
    } catch (error) {
      notify({ kind: "error", title: t("reports.purchaseErr"), message: error.message });
    } finally {
      setBusyId("");
    }
  }

  function exportCsv() {
    downloadCsv(
      "report-s7-high-demand.csv",
      [t("reports.s6.colCallNo"), t("reports.s4.colTitle"), t("reports.s7.colLoans"), t("reports.s7.colWaiting"), t("reports.s7.colViews"), t("reports.s7.colCopies"), t("reports.s7.colRatio")],
      result.items.map((r) => [r.call_number, r.title, r.loan_count ?? 0, r.waiting_count ?? 0, r.view_count ?? 0, r.copy_count ?? 0, Number(r.demand_ratio || 0).toFixed(1)])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s7-high-demand.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s7")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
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
        {result.status === "ready" && result.categories.length > 0 && (
          <label className="report-field">
            <span>{t("reports.s4.category")}</span>
            <select value={filters.category_id} onChange={(e) => setFilters((f) => ({ ...f, category_id: e.target.value }))}>
              <option value="">{t("reports.allCategories")}</option>
              {result.categories.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
            </select>
          </label>
        )}
        <label className="report-field">
          <span>{t("reports.s7.minRatio")}</span>
          <input
            type="number"
            min="1"
            step="0.5"
            placeholder="5"
            className="tabular"
            value={filters.min_ratio}
            onChange={(e) => setFilters((f) => ({ ...f, min_ratio: e.target.value }))}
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
                <th>{t("reports.s4.colTitle")}</th>
                <th className="num">{t("reports.s7.colLoans")}</th>
                <th className="num">{t("reports.s7.colWaiting")}</th>
                <th className="num">{t("reports.s7.colViews")}</th>
                <th className="num">{t("reports.s7.colCopies")}</th>
                <th className="num">{t("reports.s7.colRatio")}</th>
                <th>{t("reports.s7.colAction")}</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((row) => {
                const ratio = Number(row.demand_ratio) || 0;
                const pct = Math.round((ratio / maxRatio) * 100);
                const key = String(row.title_id || row.call_number);
                const done = Boolean(requestedIds[key]);
                return (
                  <tr key={key}>
                    <td data-label={t("reports.s4.colTitle")}>
                      <strong>{row.title}</strong>
                      <div className="report-sub report-mono">{row.call_number}</div>
                    </td>
                    <td data-label={t("reports.s7.colLoans")} className="num">{Number(row.loan_count ?? 0).toLocaleString(locale)}</td>
                    <td data-label={t("reports.s7.colWaiting")} className="num">{Number(row.waiting_count ?? 0).toLocaleString(locale)}</td>
                    <td data-label={t("reports.s7.colViews")} className="num">{Number(row.view_count ?? 0).toLocaleString(locale)}</td>
                    <td data-label={t("reports.s7.colCopies")} className="num">{Number(row.copy_count ?? 0).toLocaleString(locale)}</td>
                    <td data-label={t("reports.s7.colRatio")} className="num">
                      <strong>{ratio.toFixed(1)}</strong>
                      <div className="report-bar" aria-hidden="true" style={{ marginLeft: 8 }}>
                        <span className="report-bar__fill report-bar__fill--warm" style={{ width: `${pct}%` }} />
                      </div>
                    </td>
                    <td data-label={t("reports.s7.colAction")}>
                      <button
                        type="button"
                        className="report-sm-btn"
                        disabled={done || busyId === key}
                        onClick={() => handleRequestPurchase(row)}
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
