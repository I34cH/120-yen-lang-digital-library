import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { toFriendlyErrorMessage } from "./lifecycleRules.js";
import {
  REFERENCE_ENTITIES,
  canDeleteReferenceItem,
  createReferenceItem,
  deleteReferenceItem,
  fetchReferenceItems,
  getReferenceEntityConfig,
  updateReferenceItem,
  validateReferenceForm,
} from "./referenceDataApi.js";
import "./backofficePages.css";

function emptyFormFor(entityKey) {
  const cfg = getReferenceEntityConfig(entityKey);
  const out = {};
  for (const field of cfg.fields) out[field.name] = "";
  return out;
}

// M3d: Reference Lists CRUD (categories, publishers, authors, faculties, shelves).
// List renders first; Create/Edit form opens on demand via the header Add button or row Edit button.
export default function ReferenceDataPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [entityKey, setEntityKey] = useState("categories");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formValues, setFormValues] = useState(() => emptyFormFor("categories"));
  const [formErrors, setFormErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  const config = getReferenceEntityConfig(entityKey);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReferenceItems(entityKey, debouncedQuery, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("ops.common.invalidResponse"));
        setState({ status: "ready", items: data.items });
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
  }, [entityKey, debouncedQuery, token, attempt, t]);

  function switchEntity(nextKey) {
    setEntityKey(nextKey);
    setQuery("");
    setFormOpen(false);
    setEditingItem(null);
    setFormValues(emptyFormFor(nextKey));
    setFormErrors({});
  }

  function toggleCreateForm() {
    if (formOpen && !editingItem) {
      setFormOpen(false);
      return;
    }
    setEditingItem(null);
    setFormValues(emptyFormFor(entityKey));
    setFormErrors({});
    setFormOpen(true);
  }

  function startEdit(item) {
    const values = {};
    for (const field of config.fields) {
      values[field.name] = item[field.name] || "";
    }
    setEditingItem(item);
    setFormValues(values);
    setFormErrors({});
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditingItem(null);
    setFormValues(emptyFormFor(entityKey));
    setFormErrors({});
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const errs = validateReferenceForm(entityKey, formValues);
    setFormErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setSubmitting(true);
    try {
      if (editingItem) {
        await updateReferenceItem(entityKey, editingItem.id, formValues, token);
        notify({ kind: "success", title: t("ops.ref.updated") });
      } else {
        await createReferenceItem(entityKey, formValues, token);
        notify({ kind: "success", title: t("ops.ref.created") });
      }
      closeForm();
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: editingItem ? t("ops.common.save") : t("ops.common.create"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDelete(item) {
    setSubmitting(true);
    try {
      await deleteReferenceItem(entityKey, item.id, token);
      notify({ kind: "success", title: t("ops.ref.deleted") });
      if (editingItem?.id === item.id) closeForm();
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.common.delete"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  const entityLabel = t(`ops.ref.tab.${entityKey}`);

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.ref.title")}</h1>
          <p>{t("ops.ref.subtitle")}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={toggleCreateForm}>
          {formOpen && !editingItem ? t("ops.common.close") : t("ops.ref.newBtn")}
        </button>
      </div>

      <div className="bo-subtabs" role="tablist" aria-label={t("ops.ref.title")}>
        {REFERENCE_ENTITIES.map((ent) => (
          <button
            key={ent.key}
            type="button"
            role="tab"
            aria-selected={entityKey === ent.key}
            className={entityKey === ent.key ? "is-active" : ""}
            onClick={() => switchEntity(ent.key)}
          >
            {t(`ops.ref.tab.${ent.key}`)}
          </button>
        ))}
      </div>

      {formOpen && (
        <form className="bo-form-panel" onSubmit={handleSubmit} noValidate>
          <div className="bo-form-panel__head">
            <h2>
              {editingItem
                ? t("ops.ref.editHeading", { id: editingItem.id })
                : t("ops.ref.addHeading", { entity: entityLabel })}
            </h2>
            <button type="button" className="bo-btn-sm" onClick={closeForm}>
              {t("ops.common.close")}
            </button>
          </div>
          <div className="bo-form-grid">
            {config.fields.map((field) => (
              <label key={field.name} className="bo-field">
                <span>{t(`ops.ref.field.${field.name}`)}</span>
                <input
                  name={field.name}
                  type="text"
                  className={field.mono ? "bo-mono" : ""}
                  value={formValues[field.name] || ""}
                  onChange={(e) => setFormValues((cur) => ({ ...cur, [field.name]: e.target.value }))}
                />
                {formErrors[field.name] && <small className="bo-field__err">{t("ops.ref.requiredErr")}</small>}
              </label>
            ))}
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting
                ? t("ops.common.saving")
                : editingItem
                  ? t("ops.common.save")
                  : t("ops.common.create")}
            </button>
          </div>
        </form>
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field bo-field--wide">
            <span>{t("ops.common.search")}</span>
            <input
              type="search"
              placeholder={t("ops.ref.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.ref.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("ops.ref.emptyTitle")} hint={t("ops.ref.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={entityLabel}>
          <table className="data-table">
            <thead>
              <tr>
                {config.fields.map((field) => (
                  <th key={field.name}>{t(`ops.ref.field.${field.name}`).replace(" *", "")}</th>
                ))}
                <th className="num">{t("ops.ref.colUsage")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => {
                const deletable = canDeleteReferenceItem(item);
                const displayName = item.name || item.full_name || item.code || `#${item.id}`;
                return (
                  <tr key={item.id}>
                    {config.fields.map((field) => (
                      <td
                        key={field.name}
                        data-label={t(`ops.ref.field.${field.name}`).replace(" *", "")}
                        className={field.mono ? "bo-mono" : "data-table__break"}
                      >
                        {item[field.name] || t("ops.common.emptyDash")}
                      </td>
                    ))}
                    <td data-label={t("ops.ref.colUsage")} className="num">
                      {Number(item.usage_count ?? 0)}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        <button type="button" className="bo-btn-sm" onClick={() => startEdit(item)}>
                          {t("ops.common.edit")}
                        </button>
                        {deletable ? (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            disabled={submitting}
                            onClick={() =>
                              askConfirm({
                                title: t("ops.ref.deleteTitle", { name: displayName }),
                                message: t("ops.ref.deleteMsg"),
                                confirmLabel: t("ops.common.delete"),
                                tone: "danger",
                                run: () => handleDelete(item),
                              })
                            }
                          >
                            {t("ops.common.delete")}
                          </button>
                        ) : (
                          <span className="bo-muted-note">
                            {t("ops.ref.inUseHint", { count: item.usage_count })}
                          </span>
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

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel || t("ops.common.confirm")}
        cancelLabel={t("ops.common.cancel")}
        tone={pending?.tone}
        busy={submitting}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </section>
  );
}
