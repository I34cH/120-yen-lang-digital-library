import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  B4_DOW_ORDER,
  buildB1Path,
  buildB2Path,
  buildB3Path,
  buildB4Path,
  buildB5Path,
  buildB6Path,
  buildPeakHoursMatrix,
  computeDeltaPct,
  computeMaxLoanCount,
  computeMaxMetric,
  createPurchaseRequestFromReport,
  downloadCsv,
} from "./reportsApi.js";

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

// B5: Individual patron behaviour profile (Librarian/Admin only per spec 7.2).
export function B5ReaderBehaviorTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [result, setResult] = useState({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const path = buildB5Path({ q: submitted });
    if (!path) {
      setResult({ status: "idle" });
      return undefined;
    }
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => setResult({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [submitted, token, attempt]);

  function handleSubmit(event) {
    event.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    setSubmitted(clean);
    setAttempt((n) => n + 1);
  }

  function exportCsv() {
    if (result.status !== "ready" || !result.data?.reader) return;
    const { reader, top_categories = [] } = result.data;
    downloadCsv(
      `report-b5-reader-${reader.card_no || reader.id}.csv`,
      [t("reports.s4.colRank"), t("reports.s4.colCategory"), t("reports.s4.colLoans")],
      top_categories.map((c, idx) => [c.rank ?? idx + 1, c.category_name, c.loan_count ?? 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: `report-b5-reader-${reader.card_no || reader.id}.csv` });
  }

  const topCategories = result.status === "ready" && Array.isArray(result.data?.top_categories) ? result.data.top_categories : [];
  const maxCatLoans = computeMaxLoanCount(topCategories);

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.b5.privacyNote")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || !result.data?.reader} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <form className="report-filters" onSubmit={handleSubmit}>
        <label className="report-field report-field--wide">
          <span>{t("reports.b5.queryLabel")}</span>
          <input
            type="search"
            placeholder={t("reports.b5.queryPlaceholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn--primary">
          {t("reports.b5.searchBtn")}
        </button>
      </form>

      {result.status === "idle" && (
        <EmptyState title={t("reports.b5.promptTitle")} hint={t("reports.b5.promptHint")} />
      )}
      {result.status === "loading" && <Loading rows={3} />}
      {result.status === "error" && (
        <ErrorState title={t("reports.errorTitle")} message={result.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {result.status === "ready" && result.data?.reader && (
        <div className="b5-profile">
          <div className="b5-profile__head">
            <div>
              <h2>{result.data.reader.full_name}</h2>
              <p className="report-sub">
                <span className="report-mono">{result.data.reader.card_no}</span>
                {result.data.reader.student_code && <> · <span className="report-mono">{result.data.reader.student_code}</span></>}
                {result.data.reader.faculty_name && <> · {result.data.reader.faculty_name}</>}
                {result.data.reader.reader_type_name && <> · {result.data.reader.reader_type_name}</>}
              </p>
            </div>
            <span className={`r-tag ${result.data.reader.status === "active" ? "r-tag--ok" : "r-tag--warn"}`}>
              {t(`reports.b5.status.${result.data.reader.status}`)}
            </span>
          </div>

          <div className="report-kpis">
            <div className="report-kpi">
              <span className="report-kpi__label">{t("reports.b5.totalLoans")}</span>
              <span className="report-kpi__val">{Number(result.data.metrics?.total_loans ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi report-kpi--warn">
              <span className="report-kpi__label">{t("reports.b5.lateCount")}</span>
              <span className="report-kpi__val">{Number(result.data.metrics?.late_count ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi__label">{t("reports.b5.avgLate")}</span>
              <span className="report-kpi__val">
                {t("reports.s3.daysSuffix", { count: Number(result.data.metrics?.avg_days_late ?? 0).toFixed(1) })}
              </span>
            </div>
            <div className="report-kpi report-kpi--danger">
              <span className="report-kpi__label">{t("reports.b5.totalFines")}</span>
              <span className="report-kpi__val">{formatVnd(result.data.metrics?.total_fines ?? 0)}</span>
              <span className="report-kpi__sub">
                {t("reports.b5.currentDebt", { amount: formatVnd(result.data.metrics?.debt_total ?? 0) })}
              </span>
            </div>
          </div>

          {topCategories.length > 0 && (
            <div className="q1-block">
              <h3 className="q1-block__title">{t("reports.b5.topCategories")}</h3>
              <div className="report-table-wrap report-table-wrap--cards">
                <table className="report-table report-table--cards">
                  <thead>
                    <tr>
                      <th className="num">{t("reports.s4.colRank")}</th>
                      <th>{t("reports.s4.colCategory")}</th>
                      <th className="num">{t("reports.s4.colLoans")}</th>
                      <th>{t("reports.s2.colShare")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topCategories.map((cat, idx) => {
                      const count = Number(cat.loan_count) || 0;
                      const pct = Math.round((count / maxCatLoans) * 100);
                      return (
                        <tr key={`${cat.category_name}-${idx}`}>
                          <td data-label={t("reports.s4.colRank")} className="num">#{cat.rank ?? idx + 1}</td>
                          <td data-label={t("reports.s4.colCategory")}><strong>{cat.category_name}</strong></td>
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
            </div>
          )}
        </div>
      )}
    </div>
  );
}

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
