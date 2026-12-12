import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { createPurchaseRequest, validateSuggestionForm } from "./readerApi.js";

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
      notify({ kind: "error", title: t("state.error.title"), message: error.message });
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
          <input
            id="req-reason"
            value={form.reason}
            onChange={(e) => setForm({ ...form, reason: e.target.value })}
            aria-invalid={Boolean(errors.reason)}
          />
          {errors.reason && <span className="form-field__error">{t(errors.reason)}</span>}
        </div>
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? t("auth.register.submitting") : t("reader.requests.submit")}
        </button>
      </form>

      {items.length === 0 ? (
        <p className="detail-empty">{t("reader.requests.empty")}</p>
      ) : (
        <table className="cern-table">
          <thead>
            <tr>
              <th>{t("reader.requests.bookTitle")}</th>
              <th>{t("reader.requests.author")}</th>
              <th>{t("detail.copies.status")}</th>
              <th>{t("reader.requests.note")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => (
              <tr key={row.id}>
                <td data-label={t("reader.requests.bookTitle")}>{row.title}</td>
                <td data-label={t("reader.requests.author")}>{row.author}</td>
                <td data-label={t("detail.copies.status")}>
                  <span className="badge badge--none">{row.status}</span>
                </td>
                <td data-label={t("reader.requests.note")}>{row.staff_note || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
