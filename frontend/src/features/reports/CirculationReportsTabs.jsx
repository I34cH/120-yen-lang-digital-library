import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import PageControls from "../catalog/PageControls.jsx";
import {
  INVENTORY_STATUSES,
  REPORT_PAGE_SIZE,
  buildS4Path,
  buildS5Path,
  buildS6Path,
  buildS7Path,
  computeInventoryMix,
  computeMaxLoanCount,
  computeMaxMetric,
  createPurchaseRequestFromReport,
  downloadCsv,
} from "./reportsApi.js";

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

// S5: Inventory status across all 6 copy lifecycle states grouped by shelf.
export function S5InventoryStatusTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [filters, setFilters] = useState({ shelf_code: "", circulation_type: "" });
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const path = buildS5Path(filters);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({ status: "ready", items: data.items, summary: data.summary || null });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [path, token, attempt, t]);

  function exportCsv() {
    downloadCsv(
      "report-s5-inventory-status.csv",
      [t("reports.s5.colShelf"), ...INVENTORY_STATUSES.map((s) => t(`reports.s5.status.${s}`)), t("reports.s5.colTotal")],
      result.items.map((r) => [r.shelf_code, ...INVENTORY_STATUSES.map((s) => Number(r[s]) || 0), Number(r.total) || 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: "report-s5-inventory-status.csv" });
  }

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.desc.s5")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || result.items.length === 0} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>{t("reports.s5.shelf")}</span>
          <input
            type="search"
            placeholder={t("reports.s5.shelfPlaceholder")}
            value={filters.shelf_code}
            onChange={(e) => setFilters((f) => ({ ...f, shelf_code: e.target.value }))}
          />
        </label>
        <label className="report-field">
          <span>{t("reports.s5.circType")}</span>
          <select value={filters.circulation_type} onChange={(e) => setFilters((f) => ({ ...f, circulation_type: e.target.value }))}>
            <option value="">{t("reports.s5.circAll")}</option>
            <option value="lend">{t("reports.s5.circLend")}</option>
            <option value="reference">{t("reports.s5.circRef")}</option>
          </select>
        </label>
        {(filters.shelf_code || filters.circulation_type) && (
          <button type="button" className="btn" onClick={() => setFilters({ shelf_code: "", circulation_type: "" })}>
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
        <>
          {result.summary && (
            <div className="report-kpis">
              {INVENTORY_STATUSES.map((status) => (
                <div key={status} className="report-kpi">
                  <span className="report-kpi__label">{t(`reports.s5.status.${status}`)}</span>
                  <span className="report-kpi__val">{Number(result.summary[status] ?? 0).toLocaleString(locale)}</span>
                </div>
              ))}
            </div>
          )}

          <div className="r-legend" aria-hidden="true">
            {INVENTORY_STATUSES.map((status) => (
              <span key={status} className="r-legend__item">
                <span className={`r-legend__dot r-seg--${status}`} />
                {t(`reports.s5.status.${status}`)}
              </span>
            ))}
          </div>

          <div className="report-table-wrap">
            <table className="report-table">
              <thead>
                <tr>
                  <th>{t("reports.s5.colShelf")}</th>
                  {INVENTORY_STATUSES.map((status) => (
                    <th key={status} className="num">{t(`reports.s5.status.${status}`)}</th>
                  ))}
                  <th className="num">{t("reports.s5.colTotal")}</th>
                  <th>{t("reports.s5.colMix")}</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => {
                  const mix = computeInventoryMix(row);
                  return (
                    <tr key={row.shelf_id || row.shelf_code}>
                      <td>
                        <strong className="report-mono">{row.shelf_code}</strong>
                        {row.location && <div className="report-sub">{row.location}</div>}
                      </td>
                      {INVENTORY_STATUSES.map((status) => (
                        <td key={status} className="num">{Number(row[status] ?? 0).toLocaleString(locale)}</td>
                      ))}
                      <td className="num"><strong>{mix.total.toLocaleString(locale)}</strong></td>
                      <td>
                        <div className="r-stack" aria-hidden="true">
                          {mix.segments.map((seg) =>
                            seg.pct > 0 ? (
                              <span key={seg.status} className={`r-stack__seg r-seg--${seg.status}`} style={{ width: `${seg.pct}%` }} />
                            ) : null
                          )}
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
