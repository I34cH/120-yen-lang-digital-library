import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../../catalog/docTypes.js";
import { buildS4Path, computeMaxLoanCount, downloadCsv } from "../reportsApi.js";

// S4: Top borrowed titles ranked per subject category (RANK() OVER PARTITION BY category_id).
export function S4TopTitlesTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ category_id: "", doc_type: "", date_from: "", date_to: "", top_n: "5" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildS4Path(filters);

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

  const maxLoans = result.status === "ready" ? computeMaxLoanCount(result.items) : 1;
  const hasFilters = Boolean(filters.category_id || filters.doc_type || filters.date_from || filters.date_to || filters.top_n !== "5");

  function exportCsv() {
    downloadCsv(
      "report-s4-top-titles.csv",
      [t("reports.s4.colCategory"), t("reports.s4.colRank"), t("reports.s6.colCallNo"), t("reports.s4.colTitle"), t("reports.s2.colType"), t("reports.s4.colLoans")],
      result.items.map((r) => [r.category_name || "", r.rank_in_category ?? "", r.call_number || "", r.title, t(`docType.${r.doc_type}`), Number(r.loan_count) || 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s4-top-titles.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s4")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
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
          <span>{t("reports.s2.docType")}</span>
          <select value={filters.doc_type} onChange={(e) => setFilters((f) => ({ ...f, doc_type: e.target.value }))}>
            <option value="">{t("reports.allDocTypes")}</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>{t(`docType.${code}`)}</option>
            ))}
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
        <label className="report-field">
          <span>{t("reports.s4.topN")}</span>
          <select value={filters.top_n} onChange={(e) => setFilters((f) => ({ ...f, top_n: e.target.value }))}>
            <option value="3">Top 3</option>
            <option value="5">Top 5</option>
            <option value="10">Top 10</option>
          </select>
        </label>
        {hasFilters && (
          <button type="button" className="btn" onClick={() => setFilters({ category_id: "", doc_type: "", date_from: "", date_to: "", top_n: "5" })}>
            {t("reports.clearFilters")}
          </button>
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
        <div className="report-table-wrap report-table-wrap--cards">
          <table className="report-table report-table--cards">
            <thead>
              <tr>
                <th>{t("reports.s4.colCategory")}</th>
                <th className="num">{t("reports.s4.colRank")}</th>
                <th>{t("reports.s4.colTitle")}</th>
                <th>{t("reports.s2.colType")}</th>
                <th className="num">{t("reports.s4.colLoans")}</th>
                <th>{t("reports.s2.colShare")}</th>
              </tr>
            </thead>
            <tbody>
              {result.items.map((row, idx) => {
                const count = Number(row.loan_count) || 0;
                const pct = Math.round((count / maxLoans) * 100);
                return (
                  <tr key={`${row.category_id}-${row.title_id}-${idx}`}>
                    <td data-label={t("reports.s4.colCategory")}><strong>{row.category_name || "—"}</strong></td>
                    <td data-label={t("reports.s4.colRank")} className="num">
                      <span className={`r-tag ${row.rank_in_category === 1 ? "r-tag--warn" : "r-tag--info"}`}>
                        #{row.rank_in_category ?? idx + 1}
                      </span>
                    </td>
                    <td data-label={t("reports.s4.colTitle")}>
                      <strong>{row.title}</strong>
                      {row.call_number && <div className="report-sub report-mono">{row.call_number}</div>}
                    </td>
                    <td data-label={t("reports.s2.colType")}>{t(`docType.${row.doc_type}`)}</td>
                    <td data-label={t("reports.s4.colLoans")} className="num"><strong>{count.toLocaleString(locale)}</strong></td>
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
      )}
    </div>
  );
}
