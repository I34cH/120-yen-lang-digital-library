import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../../catalog/docTypes.js";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import PageControls from "../../catalog/PageControls.jsx";
import { REPORT_PAGE_SIZE, buildS6Path, downloadCsv } from "../reportsApi.js";

// S6: Dormant titles with zero loans over N years (NOT EXISTS, weeding candidates).
export function S6DormantTitlesTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ years: "2", doc_type: "", category_id: "", page: 1 });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildS6Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({
          status: "ready",
          items: data.items,
          total: Number(data.total) || 0,
          categories: Array.isArray(data.categories) ? data.categories : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  const pages = result.status === "ready" ? Math.max(1, Math.ceil(result.total / REPORT_PAGE_SIZE)) : 1;

  function exportCsv() {
    downloadCsv(
      "report-s6-dormant-titles.csv",
      [t("reports.s6.colCallNo"), t("reports.s4.colTitle"), t("reports.s2.colType"), t("reports.s4.colCategory"), t("reports.s6.colYear"), t("reports.s6.colCopies"), t("reports.s6.colLastLoan"), t("reports.s6.colShelves")],
      result.items.map((r) => [
        r.call_number,
        r.title,
        t(`docType.${r.doc_type}`),
        r.category_name || "",
        r.pub_year ?? "",
        Number(r.copy_count) || 0,
        r.last_borrowed_at ? formatShortDate(r.last_borrowed_at) : t("reports.s6.neverBorrowed"),
        Array.isArray(r.shelves) ? r.shelves.join("; ") : "",
      ])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s6-dormant-titles.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s6")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.s6.years")}</span>
          <select value={filters.years} onChange={(e) => setFilters((f) => ({ ...f, years: e.target.value, page: 1 }))}>
            {["1", "2", "3", "5"].map((n) => (
              <option key={n} value={n}>{t("reports.s6.yearsOpt", { n })}</option>
            ))}
          </select>
        </label>
        <label className="report-field">
          <span>{t("reports.s2.docType")}</span>
          <select value={filters.doc_type} onChange={(e) => setFilters((f) => ({ ...f, doc_type: e.target.value, page: 1 }))}>
            <option value="">{t("reports.allDocTypes")}</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>{t(`docType.${code}`)}</option>
            ))}
          </select>
        </label>
        {result.status === "ready" && result.categories.length > 0 && (
          <label className="report-field">
            <span>{t("reports.s4.category")}</span>
            <select value={filters.category_id} onChange={(e) => setFilters((f) => ({ ...f, category_id: e.target.value, page: 1 }))}>
              <option value="">{t("reports.allCategories")}</option>
              {result.categories.map((c) => (
                <option key={c.id} value={String(c.id)}>{c.name}</option>
              ))}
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
                {t("reports.s6.totalDormant")}: <strong className="tabular">{result.total.toLocaleString(locale)}</strong>
              </span>
            </div>
          </div>

          <div className="report-table-wrap report-table-wrap--cards">
            <table className="report-table report-table--cards">
              <thead>
                <tr>
                  <th>{t("reports.s6.colCallNo")}</th>
                  <th>{t("reports.s4.colTitle")}</th>
                  <th>{t("reports.s2.colType")}</th>
                  <th className="num">{t("reports.s6.colYear")}</th>
                  <th className="num">{t("reports.s6.colCopies")}</th>
                  <th>{t("reports.s6.colLastLoan")}</th>
                  <th>{t("reports.s6.colShelves")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => (
                  <tr key={row.title_id || row.call_number}>
                    <td data-label={t("reports.s6.colCallNo")} className="report-mono">{row.call_number}</td>
                    <td data-label={t("reports.s4.colTitle")}>
                      <strong>{row.title}</strong>
                      {row.category_name && <div className="report-sub">{row.category_name}</div>}
                    </td>
                    <td data-label={t("reports.s2.colType")}>{t(`docType.${row.doc_type}`)}</td>
                    <td data-label={t("reports.s6.colYear")} className="num">{row.pub_year || "—"}</td>
                    <td data-label={t("reports.s6.colCopies")} className="num"><strong>{Number(row.copy_count ?? 0).toLocaleString(locale)}</strong></td>
                    <td data-label={t("reports.s6.colLastLoan")} className="tabular">
                      {row.last_borrowed_at ? formatShortDate(row.last_borrowed_at) : (
                        <span className="r-tag r-tag--warn">{t("reports.s6.neverBorrowed")}</span>
                      )}
                    </td>
                    <td data-label={t("reports.s6.colShelves")} className="report-mono">
                      {Array.isArray(row.shelves) && row.shelves.length > 0 ? row.shelves.join(", ") : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="report-footer">
            <span className="report-sub tabular">{t("reports.pageLabel", { page: filters.page, pages })}</span>
            <PageControls page={filters.page} pages={pages} onChange={(p) => setFilters((f) => ({ ...f, page: p }))} t={t} />
          </div>
        </>
      )}
    </div>
  );
}
