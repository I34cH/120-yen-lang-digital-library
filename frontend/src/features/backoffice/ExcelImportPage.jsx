import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  buildImportErrorsCsv,
  fetchImportBatches,
  uploadExcelImport,
  validateImportFile,
} from "./curationApi.js";
import { toFriendlyErrorMessage } from "./lifecycleRules.js";
import "./backofficePages.css";

// Flow L3 (M4a): Upload Excel/CSV (<= 5MB), review per-row statuses, and export error rows to CSV.
export default function ExcelImportPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [batch, setBatch] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");
  const [recentBatches, setRecentBatches] = useState([]);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchImportBatches(token, { signal: controller.signal })
      .then((data) => setRecentBatches(Array.isArray(data?.items) ? data.items : []))
      .catch(() => setRecentBatches([]));
    return () => controller.abort();
  }, [token, refreshTick]);

  function handlePickFile(event) {
    const picked = event.target.files?.[0] || null;
    setFile(picked);
    setFileError(picked ? validateImportFile(picked) : "");
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (submitting) return;
    const err = validateImportFile(file);
    setFileError(err);
    if (err) return;

    setSubmitting(true);
    try {
      const data = await uploadExcelImport(file, token);
      setBatch(data);
      setRefreshTick((n) => n + 1);
      notify({
        kind: "success",
        title: t("ops.import.successTitle"),
        message: `${t("ops.import.kpiImported")}: ${data?.summary?.imported ?? 0} · ${t("ops.import.kpiWarning")}: ${data?.summary?.warning ?? 0}`,
      });
    } catch (error) {
      const msg = toFriendlyErrorMessage(error, t("ops.common.friendlyError"));
      setFileError(msg);
      notify({ kind: "error", title: t("ops.import.submitBtn"), message: msg });
    } finally {
      setSubmitting(false);
    }
  }

  function handleExportErrorsCsv() {
    const csv = buildImportErrorsCsv(rows);
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `import-errors-${batch?.id || "batch"}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const rows = Array.isArray(batch?.rows) ? batch.rows : [];
  const filteredRows = statusFilter === "all" ? rows : rows.filter((r) => r.status === statusFilter);
  const problemCount = rows.filter((r) => r.status !== "imported").length;

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.import.title")}</h1>
          <p>{t("ops.import.subtitle")}</p>
        </div>
      </div>

      <form className="bo-form-panel" onSubmit={handleUpload}>
        <h2>{t("ops.import.uploadHeading")}</h2>
        {fileError && (
          <div className="bo-alert" role="alert">
            {fileError}
          </div>
        )}
        <label className="bo-field">
          <span>{t("ops.import.pickLabel")}</span>
          <input id="excel-file" name="file" type="file" accept=".xlsx,.csv" onChange={handlePickFile} />
        </label>
        <div className="bo-form-actions">
          <button type="submit" className="btn btn--primary" disabled={submitting || !file || Boolean(fileError)}>
            {submitting ? t("ops.import.submitting") : t("ops.import.submitBtn")}
          </button>
        </div>
      </form>

      {batch && (
        <div className="bo-section">
          <div className="bo-kpi-grid">
            <div className="bo-kpi">
              <span className="bo-kpi__label">{t("ops.import.kpiImported")}</span>
              <span className="bo-kpi__value">{batch.summary?.imported ?? 0}</span>
            </div>
            <div className="bo-kpi">
              <span className="bo-kpi__label">{t("ops.import.kpiWarning")}</span>
              <span className="bo-kpi__value">{batch.summary?.warning ?? 0}</span>
            </div>
            <div className="bo-kpi">
              <span className="bo-kpi__label">{t("ops.import.kpiSkipped")}</span>
              <span className="bo-kpi__value">{batch.summary?.skipped ?? 0}</span>
            </div>
            <div className={`bo-kpi${(batch.summary?.rejected ?? 0) > 0 ? " bo-kpi--warn" : ""}`}>
              <span className="bo-kpi__label">{t("ops.import.kpiRejected")}</span>
              <span className="bo-kpi__value">{batch.summary?.rejected ?? 0}</span>
            </div>
          </div>

          <div className="bo-filter-bar">
            <label className="bo-field">
              <span>{t("ops.import.filterLabel")}</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">
                  {t("ops.common.all")} ({rows.length})
                </option>
                <option value="imported">{t("ops.import.kpiImported")}</option>
                <option value="warning">{t("ops.import.kpiWarning")}</option>
                <option value="skipped">{t("ops.import.kpiSkipped")}</option>
                <option value="rejected">{t("ops.import.kpiRejected")}</option>
              </select>
            </label>
            {problemCount > 0 && (
              <button type="button" className="btn" onClick={handleExportErrorsCsv}>
                {t("ops.import.exportErrorsCsv")} ({problemCount})
              </button>
            )}
          </div>

          <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.import.title")}>
            <table className="data-table">
              <thead>
                <tr>
                  <th className="num">{t("ops.import.colRow")}</th>
                  <th>{t("ops.import.colSheet")}</th>
                  <th>{t("ops.import.colResult")}</th>
                  <th>{t("ops.import.colReason")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr key={`${row.row_no}-${idx}`}>
                    <td data-label={t("ops.import.colRow")} className="num">
                      #{row.row_no}
                    </td>
                    <td data-label={t("ops.import.colSheet")}>{row.sheet_name || t("ops.common.emptyDash")}</td>
                    <td data-label={t("ops.import.colResult")}>
                      <span
                        className={`bo-pill ${
                          row.status === "imported"
                            ? "bo-pill--ok"
                            : row.status === "warning"
                              ? "bo-pill--warn"
                              : "bo-pill--danger"
                        }`}
                      >
                        {row.status === "imported"
                          ? t("ops.import.kpiImported")
                          : row.status === "warning"
                            ? t("ops.import.kpiWarning")
                            : row.status === "skipped"
                              ? t("ops.import.kpiSkipped")
                              : t("ops.import.kpiRejected")}
                      </span>
                    </td>
                    <td data-label={t("ops.import.colReason")} className="data-table__break">
                      {row.reason || row.message || t("ops.common.emptyDash")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {recentBatches.length > 0 && (
        <div className="bo-form-panel">
          <h2>{t("ops.import.recentHeading")}</h2>
          <div className="bo-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ops.import.colFile")}</th>
                  <th>{t("ops.common.status")}</th>
                  <th className="num">{t("ops.import.colDate")}</th>
                </tr>
              </thead>
              <tbody>
                {recentBatches.map((item) => (
                  <tr key={item.id}>
                    <td data-label={t("ops.import.colFile")} className="data-table__break">
                      <strong>{item.file_name}</strong>
                    </td>
                    <td data-label={t("ops.common.status")}>
                      <span className="bo-pill bo-pill--info">{item.status}</span>
                    </td>
                    <td data-label={t("ops.import.colDate")} className="num">
                      {formatShortDate(item.uploaded_at) || t("ops.common.emptyDash")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
