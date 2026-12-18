import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { INVENTORY_STATUSES, buildS5Path, computeInventoryMix, downloadCsv } from "../reportsApi.js";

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
