import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { DOC_TYPES } from "../catalog/docTypes.js";
import {
  batchUpdateTitles,
  fetchQualityQueue,
  flagTitleField,
  summarizeBatchUpdateResult,
  undoBatchEdit,
  validateBatchUpdate,
} from "./curationApi.js";
import { toFriendlyErrorMessage } from "./lifecycleRules.js";
import "./backofficePages.css";

const BATCH_FIELDS = [
  { value: "publisher", labelKey: "ops.quality.batchFieldPublisher" },
  { value: "category", labelKey: "ops.quality.batchFieldCategory" },
  { value: "pub_year", labelKey: "ops.quality.batchFieldYear" },
  { value: "degree_level", labelKey: "ops.quality.batchFieldDegree" },
];

// Flow L3 (M4b): Data quality queue from v_title_quality + batch update with preview & undo + field flags.
export default function DataQualityQueuePage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [filters, setFilters] = useState({ doc_type: "", source_sheet: "", missing_field: "", max_score: "" });
  const debouncedSheet = useDebouncedValue(filters.source_sheet, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState([]);
  const [batchField, setBatchField] = useState("publisher");
  const [batchValue, setBatchValue] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [lastBatch, setLastBatch] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchQualityQueue(
      { ...filters, source_sheet: debouncedSheet },
      token,
      { signal: controller.signal }
    )
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("ops.common.invalidResponse"));
        setState({ status: "ready", items: data.items });
        setSelected([]);
        setPreviewOpen(false);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({
            status: "error",
            message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
          });
        }
      });
    return () => controller.abort();
  }, [filters.doc_type, debouncedSheet, filters.missing_field, filters.max_score, token, attempt, t]);

  const items = state.status === "ready" ? state.items : [];
  const selectedRows = items.filter((row) => selected.includes(row.id));

  function toggleSelect(id) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
    setPreviewOpen(false);
  }

  function toggleSelectAll() {
    if (selected.length === items.length && items.length > 0) {
      setSelected([]);
    } else {
      setSelected(items.map((row) => row.id));
    }
    setPreviewOpen(false);
  }

  function handleOpenPreview(event) {
    event.preventDefault();
    const err = validateBatchUpdate({ title_ids: selected, field: batchField, value: batchValue });
    if (err) {
      notify({ kind: "error", title: t("ops.quality.previewBtn"), message: err });
      return;
    }
    setPreviewOpen(true);
  }

  async function handleBatchApply() {
    if (submitting) return;
    const err = validateBatchUpdate({ title_ids: selected, field: batchField, value: batchValue });
    if (err) {
      notify({ kind: "error", title: t("ops.quality.applyBatch"), message: err });
      return;
    }
    setSubmitting(true);
    try {
      const valuePayload = batchField === "pub_year" ? Number(batchValue.trim()) : batchValue.trim();
      const res = await batchUpdateTitles(
        { title_ids: selected, updates: { [batchField]: valuePayload } },
        token
      );
      const summary = summarizeBatchUpdateResult(res, selected.length);
      if (summary.batchEditId) {
        setLastBatch({ id: summary.batchEditId, count: summary.updatedCount });
      }
      notify({
        kind: summary.toastKind,
        title: t(summary.titleKey, { count: summary.updatedCount }),
      });
      setBatchValue("");
      setPreviewOpen(false);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.quality.applyBatch"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUndoLastBatch() {
    if (!lastBatch?.id || submitting) return;
    setSubmitting(true);
    try {
      await undoBatchEdit(lastBatch.id, token);
      notify({ kind: "success", title: t("ops.quality.undoBatchSuccess") });
      setLastBatch(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.quality.undoLastBatch", { count: lastBatch.count }),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFlagField(titleId, field, flag) {
    try {
      await flagTitleField(titleId, { field, flag }, token);
      notify({
        kind: "success",
        title: flag === "unknown" ? t("ops.quality.flaggedUnknown") : t("ops.quality.flaggedReview"),
      });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: flag === "unknown" ? t("ops.quality.flagUnknown") : t("ops.quality.flagReview"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    }
  }

  const batchFieldLabel = t(
    BATCH_FIELDS.find((item) => item.value === batchField)?.labelKey || "ops.quality.batchFieldPublisher"
  );

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.quality.title")}</h1>
          <p>{t("ops.quality.subtitle")}</p>
        </div>
      </div>

      {lastBatch && (
        <div className="bo-banner bo-banner--warn" role="status">
          <span>{t("ops.quality.batchApplied", { count: lastBatch.count })}</span>
          <button
            type="button"
            className="bo-btn-sm"
            disabled={submitting}
            onClick={handleUndoLastBatch}
          >
            {t("ops.quality.undoLastBatch", { count: lastBatch.count })}
          </button>
        </div>
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field">
            <span>{t("ops.quality.docTypeLabel")}</span>
            <select
              value={filters.doc_type}
              onChange={(e) => setFilters({ ...filters, doc_type: e.target.value })}
            >
              <option value="">{t("ops.common.all")}</option>
              {DOC_TYPES.map((code) => (
                <option key={code} value={code}>
                  {t(`docType.${code}`)}
                </option>
              ))}
            </select>
          </label>

          <label className="bo-field">
            <span>{t("ops.quality.sheetLabel")}</span>
            <input
              type="text"
              placeholder={t("ops.quality.sheetPlaceholder")}
              value={filters.source_sheet}
              onChange={(e) => setFilters({ ...filters, source_sheet: e.target.value })}
            />
          </label>

          <label className="bo-field">
            <span>{t("ops.quality.missingLabel")}</span>
            <select
              value={filters.missing_field}
              onChange={(e) => setFilters({ ...filters, missing_field: e.target.value })}
            >
              <option value="">{t("ops.quality.missingAll")}</option>
              <option value="author">{t("ops.quality.missingAuthor")}</option>
              <option value="supervisor">{t("ops.quality.missingSupervisor")}</option>
              <option value="publisher">{t("ops.quality.missingPublisher")}</option>
              <option value="pub_year">{t("ops.quality.missingYear")}</option>
              <option value="category">{t("ops.quality.missingCategory")}</option>
              <option value="degree_level">{t("ops.quality.missingDegree")}</option>
            </select>
          </label>

          <label className="bo-field bo-field--compact">
            <span>{t("ops.quality.maxScoreLabel")}</span>
            <input
              type="number"
              min="0"
              max="100"
              className="tabular"
              placeholder="80"
              value={filters.max_score}
              onChange={(e) => setFilters({ ...filters, max_score: e.target.value })}
            />
          </label>
        </div>
      </search>

      {selected.length > 0 && (
        <form className="bo-banner" onSubmit={handleOpenPreview}>
          <strong>{t("ops.quality.selectedCount", { count: selected.length })}</strong>
          <div className="bo-banner__controls">
            <select
              value={batchField}
              onChange={(e) => {
                setBatchField(e.target.value);
                setPreviewOpen(false);
              }}
            >
              {BATCH_FIELDS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {t(opt.labelKey)}
                </option>
              ))}
            </select>
            <input
              type={batchField === "pub_year" ? "number" : "text"}
              value={batchValue}
              onChange={(e) => {
                setBatchValue(e.target.value);
                setPreviewOpen(false);
              }}
              placeholder={t("ops.quality.batchValuePlaceholder")}
            />
            <button type="submit" className="bo-btn-sm bo-btn-sm--primary" disabled={!batchValue.trim()}>
              {t("ops.quality.previewBtn")}
            </button>
          </div>
        </form>
      )}

      {previewOpen && selectedRows.length > 0 && (
        <div className="bo-form-panel" role="region" aria-label={t("ops.quality.previewHeading", { count: selectedRows.length })}>
          <div className="bo-form-panel__head">
            <div>
              <h2>{t("ops.quality.previewHeading", { count: selectedRows.length })}</h2>
              <p className="bo-form-panel__meta">
                {t("ops.quality.previewSummary", {
                  field: batchFieldLabel,
                  value: batchValue.trim(),
                  count: selectedRows.length,
                })}
              </p>
            </div>
            <button type="button" className="bo-btn-sm" onClick={() => setPreviewOpen(false)}>
              {t("ops.common.close")}
            </button>
          </div>
          <div className="bo-chip-list">
            {selectedRows.map((row) => (
              <span key={row.id} className="bo-chip">
                {row.call_number ? `${row.call_number} — ` : ""}
                {row.title}
              </span>
            ))}
          </div>
          <div className="bo-form-actions">
            <button
              type="button"
              className="btn btn--primary"
              disabled={submitting}
              onClick={handleBatchApply}
            >
              {submitting ? t("ops.quality.applying") : t("ops.quality.applyBatch")}
            </button>
          </div>
        </div>
      )}

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.quality.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && items.length === 0 && (
        <EmptyState title={t("ops.quality.emptyTitle")} hint={t("ops.quality.emptyHint")} />
      )}
      {state.status === "ready" && items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.quality.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>
                  <input
                    type="checkbox"
                    checked={selected.length === items.length && items.length > 0}
                    onChange={toggleSelectAll}
                    aria-label={t("ops.quality.selectAll")}
                  />
                </th>
                <th>{t("ops.quality.colDocument")}</th>
                <th className="num">{t("ops.quality.colScore")}</th>
                <th>{t("ops.quality.colMissing")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const score = Number(row.completeness_score ?? 0);
                const scoreTone = score >= 80 ? "ok" : score >= 50 ? "warn" : "danger";
                const firstMissing = row.missing_fields?.[0];
                return (
                  <tr key={row.id}>
                    <td data-label={t("ops.quality.colSelect")}>
                      <input
                        type="checkbox"
                        checked={selected.includes(row.id)}
                        onChange={() => toggleSelect(row.id)}
                        aria-label={`${t("ops.quality.colSelect")} ${row.title}`}
                      />
                    </td>
                    <td data-label={t("ops.quality.colDocument")} className="data-table__break">
                      <Link to={`/tai-lieu/${row.id}`}>
                        <strong>{row.title}</strong>
                      </Link>
                      <div className="bo-cell-sub">
                        {row.call_number && <span className="bo-mono">{row.call_number}</span>}
                        {row.source_sheet && ` · ${row.source_sheet}`}
                      </div>
                    </td>
                    <td data-label={t("ops.quality.colScore")} className="num">
                      <span className={`bo-pill bo-pill--${scoreTone}`}>{score}%</span>
                    </td>
                    <td data-label={t("ops.quality.colMissing")}>
                      <div>{(row.missing_fields || []).join(", ") || t("ops.common.emptyDash")}</div>
                      {Array.isArray(row.warnings) && row.warnings.length > 0 && (
                        <div className="bo-cell-sub">{row.warnings.join(" · ")}</div>
                      )}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        {firstMissing && (
                          <>
                            <button
                              type="button"
                              className="bo-btn-sm"
                              onClick={() => handleFlagField(row.id, firstMissing, "unknown")}
                            >
                              {t("ops.quality.flagUnknown")}
                            </button>
                            <button
                              type="button"
                              className="bo-btn-sm"
                              onClick={() => handleFlagField(row.id, firstMissing, "needs_review")}
                            >
                              {t("ops.quality.flagReview")}
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
