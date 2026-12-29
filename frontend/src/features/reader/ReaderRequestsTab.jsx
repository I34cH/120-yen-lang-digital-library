import { useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import {
  classifyReaderError,
  createPurchaseRequest,
  getRequestStatusMeta,
  validateSuggestionForm,
} from "./readerApi.js";

const EMPTY_SUGGEST = { title: "", author: "", reason: "" };

export default function ReaderRequestsTab({ items, onCreated }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [form, setForm] = useState(EMPTY_SUGGEST);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors = validateSuggestionForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await createPurchaseRequest(form, token);
      setForm(EMPTY_SUGGEST);
      notify({ kind: "success", title: t("reader.requests.created") });
      onCreated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("reader.err.title"),
        message: t(classifyReaderError(error, "action")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="reader-stack">
      <form className="reader-form" onSubmit={handleSubmit} noValidate>
        <h2>{t("reader.requests.newTitle")}</h2>
        <div className="reader-form__grid">
          <div className="form-field">
            <label htmlFor="req-title">{t("reader.requests.bookTitle")}</label>
            <input
              id="req-title"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              aria-invalid={Boolean(errors.title)}
            />
            {errors.title && <span className="form-field__error">{t(errors.title)}</span>}
          </div>
          <div className="form-field">
            <label htmlFor="req-author">{t("reader.requests.author")}</label>
            <input
              id="req-author"
              value={form.author}
              onChange={(e) => setForm({ ...form, author: e.target.value })}
              aria-invalid={Boolean(errors.author)}
            />
            {errors.author && <span className="form-field__error">{t(errors.author)}</span>}
          </div>
        </div>
        <div className="form-field">
          <label htmlFor="req-reason">{t("reader.requests.reason")}</label>
          <textarea
            id="req-reason"
            rows={2}
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            aria-invalid={Boolean(errors.reason)}
          />
          {errors.reason && <span className="form-field__error">{t(errors.reason)}</span>}
        </div>
        <div className="reader-form__actions">
          <button type="submit" className="btn btn--primary" disabled={submitting}>
            {submitting ? t("auth.register.submitting") : t("reader.requests.submit")}
          </button>
        </div>
      </form>

      <div className="reader-subsection">
        <h3 className="reader-subsection__title">{t("reader.requests.listTitle")}</h3>
        {items.length === 0 ? (
          <EmptyState title={t("reader.requests.emptyTitle")} hint={t("reader.requests.emptyHint")} />
        ) : (
          <div className="reader-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("reader.requests.bookTitle")}</th>
                  <th>{t("reader.requests.author")}</th>
                  <th className="reader-num">{t("reader.requests.supporters")}</th>
                  <th>{t("detail.copies.status")}</th>
                  <th>{t("reader.requests.note")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row, index) => {
                  const statusMeta = getRequestStatusMeta(row.status);
                  const note = row.reject_reason || row.staff_note || "";
                  const rowKey =
                    row.id ?? `${row.requested_title || row.title || "request"}-${row.created_at || index}`;
                  return (
                    <tr key={rowKey}>
                      <td data-label={t("reader.requests.bookTitle")}>
                        <div className="reader-cell-title">
                          <span>{row.requested_title || row.title}</span>
                          {row.linked_title_id && (
                            <Link className="reader-cell-sub" to={`/tai-lieu/${row.linked_title_id}`}>
                              {t("reader.requests.viewTitle")}
                            </Link>
                          )}
                        </div>
                      </td>
                      <td data-label={t("reader.requests.author")}>{row.requested_author || row.author || "—"}</td>
                      <td data-label={t("reader.requests.supporters")} className="reader-num">
                        {Number.isFinite(Number(row.supporter_count)) ? row.supporter_count : 1}
                      </td>
                      <td data-label={t("detail.copies.status")}>
                        <span className={`badge badge--${statusMeta.tone}`}>{t(statusMeta.labelKey)}</span>
                      </td>
                      <td data-label={t("reader.requests.note")}>{note || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
