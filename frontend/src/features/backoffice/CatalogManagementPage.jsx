import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { DOC_TYPES } from "../catalog/docTypes.js";
import CatalogTitleDrawer from "./CatalogTitleDrawer.jsx";
import {
  createTitle,
  deleteTitle,
  fetchAdminTitles,
  updateTitle,
  validateTitleForm,
} from "./catalogAdminApi.js";
import { isAcademicThesisDocType, toFriendlyErrorMessage } from "./lifecycleRules.js";
import "./backofficePages.css";

const EMPTY_TITLE = {
  call_number: "",
  doc_type: "book",
  title: "",
  authors: "",
  publisher: "",
  pub_year: "",
  isbn: "",
  language: "",
  summary: "",
  degree_level: "",
  education_system: "",
  cohort: "",
  survey_org: "",
  report_kind: "",
};

function mapItemToForm(item) {
  const contributors = Array.isArray(item.contributors)
    ? item.contributors.map((c) => c.name).filter(Boolean).join("; ")
    : Array.isArray(item.authors)
      ? item.authors.join("; ")
      : item.authors || "";
  return {
    call_number: item.call_number || "",
    doc_type: item.doc_type || "book",
    title: item.title || "",
    authors: contributors,
    publisher: item.publisher || "",
    pub_year: item.pub_year ? String(item.pub_year) : "",
    isbn: item.isbn || "",
    language: item.language || "",
    summary: item.summary || item.abstract || "",
    degree_level: item.degree_level || "",
    education_system: item.education_system || item.program_type || "",
    cohort: item.cohort || "",
    survey_org: item.survey_org || "",
    report_kind: item.report_kind || "",
  };
}

export default function CatalogManagementPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [query, setQuery] = useState("");
  const [docType, setDocType] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [formMode, setFormMode] = useState(null); // null | { kind: "create" } | { kind: "edit", item }
  const [titleForm, setTitleForm] = useState(EMPTY_TITLE);
  const [titleErrors, setTitleErrors] = useState({});
  const [selectedTitle, setSelectedTitle] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminTitles({ q: debouncedQuery, doc_type: docType }, token, { signal: controller.signal })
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
  }, [debouncedQuery, docType, token, attempt, t]);

  function openCreate() {
    setFormMode((cur) => (cur?.kind === "create" ? null : { kind: "create" }));
    setTitleForm(EMPTY_TITLE);
    setTitleErrors({});
  }

  function openEdit(item) {
    setFormMode({ kind: "edit", item });
    setTitleForm(mapItemToForm(item));
    setTitleErrors({});
  }

  async function handleSaveTitle(event) {
    event.preventDefault();
    if (submitting || !formMode) return;
    const errors = validateTitleForm(titleForm);
    setTitleErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      if (formMode.kind === "edit") {
        await updateTitle(formMode.item.id, titleForm, token);
        notify({ kind: "success", title: t("ops.catalog.updated"), message: titleForm.title });
      } else {
        const created = await createTitle(titleForm, token);
        notify({ kind: "success", title: t("ops.catalog.created"), message: created?.title || titleForm.title });
      }
      setTitleForm(EMPTY_TITLE);
      setFormMode(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.saveTitle"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDeleteTitle(item) {
    setSubmitting(true);
    try {
      await deleteTitle(item.id, token);
      notify({ kind: "success", title: t("ops.catalog.deleted"), message: item.title });
      if (selectedTitle?.id === item.id) setSelectedTitle(null);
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

  const showAcademicFields = isAcademicThesisDocType(titleForm.doc_type);

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.catalog.title")}</h1>
          <p>{t("ops.catalog.subtitle")}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={openCreate}>
          {formMode?.kind === "create" ? t("ops.catalog.closeForm") : t("ops.catalog.newBtn")}
        </button>
      </div>

      {formMode && (
        <form className="bo-form-panel" onSubmit={handleSaveTitle} noValidate>
          <div className="bo-form-panel__head">
            <h2>
              {formMode.kind === "edit"
                ? t("ops.catalog.editHeading", { callNumber: formMode.item.call_number || `#${formMode.item.id}` })
                : t("ops.catalog.createHeading")}
            </h2>
            <button type="button" className="bo-btn-sm" onClick={() => setFormMode(null)}>
              {t("ops.common.close")}
            </button>
          </div>

          <div className="bo-form-grid">
            <label className="bo-field">
              <span>{t("ops.catalog.fieldCallNumber")}</span>
              <input
                name="call_number"
                type="text"
                className="bo-mono"
                placeholder="LV.01"
                value={titleForm.call_number}
                onChange={(e) => setTitleForm((f) => ({ ...f, call_number: e.target.value }))}
              />
              {titleErrors.call_number && <small className="bo-field__err">{titleErrors.call_number}</small>}
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.fieldDocType")}</span>
              <select
                name="doc_type"
                value={titleForm.doc_type}
                onChange={(e) => setTitleForm((f) => ({ ...f, doc_type: e.target.value }))}
              >
                {DOC_TYPES.map((code) => (
                  <option key={code} value={code}>
                    {t(`docType.${code}`)}
                  </option>
                ))}
              </select>
            </label>
            <label className="bo-field bo-field--wide">
              <span>{t("ops.catalog.fieldTitle")}</span>
              <input
                name="title"
                type="text"
                value={titleForm.title}
                onChange={(e) => setTitleForm((f) => ({ ...f, title: e.target.value }))}
              />
              {titleErrors.title && <small className="bo-field__err">{titleErrors.title}</small>}
            </label>
            <label className="bo-field bo-field--wide">
              <span>{t("ops.catalog.fieldAuthors")}</span>
              <input
                name="authors"
                type="text"
                placeholder="Nguyễn Văn A; Trần Thị B"
                value={titleForm.authors}
                onChange={(e) => setTitleForm((f) => ({ ...f, authors: e.target.value }))}
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.fieldPublisher")}</span>
              <input
                name="publisher"
                type="text"
                value={titleForm.publisher}
                onChange={(e) => setTitleForm((f) => ({ ...f, publisher: e.target.value }))}
              />
            </label>
            <label className="bo-field bo-field--compact">
              <span>{t("ops.catalog.fieldYear")}</span>
              <input
                name="pub_year"
                type="number"
                className="tabular"
                value={titleForm.pub_year}
                onChange={(e) => setTitleForm((f) => ({ ...f, pub_year: e.target.value }))}
              />
              {titleErrors.pub_year && <small className="bo-field__err">{titleErrors.pub_year}</small>}
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.fieldIsbn")}</span>
              <input
                name="isbn"
                type="text"
                className="bo-mono"
                value={titleForm.isbn}
                onChange={(e) => setTitleForm((f) => ({ ...f, isbn: e.target.value }))}
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.fieldLanguage")}</span>
              <input
                name="language"
                type="text"
                value={titleForm.language}
                onChange={(e) => setTitleForm((f) => ({ ...f, language: e.target.value }))}
              />
            </label>
          </div>

          {showAcademicFields && (
            <fieldset className="bo-fieldset">
              <legend>{t("ops.catalog.thesisSection")}</legend>
              <div className="bo-form-grid">
                <label className="bo-field">
                  <span>{t("ops.catalog.fieldDegree")}</span>
                  <input
                    name="degree_level"
                    type="text"
                    value={titleForm.degree_level}
                    onChange={(e) => setTitleForm((f) => ({ ...f, degree_level: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.fieldSystem")}</span>
                  <input
                    name="education_system"
                    type="text"
                    value={titleForm.education_system}
                    onChange={(e) => setTitleForm((f) => ({ ...f, education_system: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.fieldCohort")}</span>
                  <input
                    name="cohort"
                    type="text"
                    value={titleForm.cohort}
                    onChange={(e) => setTitleForm((f) => ({ ...f, cohort: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.fieldSurveyOrg")}</span>
                  <input
                    name="survey_org"
                    type="text"
                    value={titleForm.survey_org}
                    onChange={(e) => setTitleForm((f) => ({ ...f, survey_org: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.fieldReportKind")}</span>
                  <input
                    name="report_kind"
                    type="text"
                    value={titleForm.report_kind}
                    onChange={(e) => setTitleForm((f) => ({ ...f, report_kind: e.target.value }))}
                  />
                </label>
              </div>
            </fieldset>
          )}

          <label className="bo-field">
            <span>{t("ops.catalog.fieldSummary")}</span>
            <textarea
              name="summary"
              value={titleForm.summary}
              onChange={(e) => setTitleForm((f) => ({ ...f, summary: e.target.value }))}
            />
          </label>

          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? t("ops.common.saving") : t("ops.catalog.saveTitle")}
            </button>
          </div>
        </form>
      )}

      {selectedTitle && (
        <CatalogTitleDrawer
          title={selectedTitle}
          onClose={() => setSelectedTitle(null)}
          onUpdated={() => setAttempt((n) => n + 1)}
        />
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field bo-field--wide">
            <span>{t("ops.catalog.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("ops.catalog.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="bo-field">
            <span>{t("ops.catalog.typeFilter")}</span>
            <select value={docType} onChange={(e) => setDocType(e.target.value)}>
              <option value="">{t("ops.catalog.allTypes")}</option>
              {DOC_TYPES.map((code) => (
                <option key={code} value={code}>
                  {t(`docType.${code}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.catalog.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("ops.catalog.emptyTitle")} hint={t("ops.catalog.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.catalog.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.catalog.colCallNumber")}</th>
                <th>{t("ops.catalog.colTitleAuthors")}</th>
                <th>{t("ops.catalog.colTypeYear")}</th>
                <th className="num">{t("ops.catalog.colCopies")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => {
                const availCount = item.availability?.lend_available ?? item.available_copies ?? 0;
                const totalCount = item.availability?.total ?? item.total_copies ?? 0;
                const contributorsText = Array.isArray(item.contributors)
                  ? item.contributors.map((c) => c.name).filter(Boolean).join(", ")
                  : Array.isArray(item.authors)
                    ? item.authors.join(", ")
                    : item.authors || t("ops.common.emptyDash");
                return (
                  <tr key={item.id}>
                    <td data-label={t("ops.catalog.colCallNumber")} className="bo-mono">
                      {item.call_number || t("ops.common.emptyDash")}
                    </td>
                    <td data-label={t("ops.catalog.colTitleAuthors")} className="data-table__break">
                      <Link to={`/tai-lieu/${item.id}`}>
                        <strong>{item.title}</strong>
                      </Link>
                      <div className="bo-cell-sub">{contributorsText}</div>
                    </td>
                    <td data-label={t("ops.catalog.colTypeYear")} className="tabular">
                      {item.doc_type ? t(`docType.${item.doc_type}`) : t("ops.common.emptyDash")} ·{" "}
                      {item.pub_year || t("ops.common.emptyDash")}
                    </td>
                    <td data-label={t("ops.catalog.colCopies")} className="num">
                      {availCount}/{totalCount}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        <button
                          type="button"
                          className="bo-btn-sm bo-btn-sm--primary"
                          onClick={() => setSelectedTitle(item)}
                        >
                          {t("ops.catalog.manageBtn")}
                        </button>
                        <button type="button" className="bo-btn-sm" onClick={() => openEdit(item)}>
                          {t("ops.common.edit")}
                        </button>
                        {totalCount === 0 && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            onClick={() =>
                              askConfirm({
                                title: t("ops.catalog.deleteTitle", {
                                  callNumber: item.call_number || `#${item.id}`,
                                }),
                                message: t("ops.catalog.deleteMsg"),
                                confirmLabel: t("ops.common.delete"),
                                tone: "danger",
                                run: () => handleDeleteTitle(item),
                              })
                            }
                          >
                            {t("ops.common.delete")}
                          </button>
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
