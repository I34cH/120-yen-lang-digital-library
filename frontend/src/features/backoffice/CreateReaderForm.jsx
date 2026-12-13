import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { toFriendlyErrorMessage } from "./lifecycleRules.js";
import { createDeskReader, validateCreateReaderForm } from "./readersAdminApi.js";

const EMPTY_FORM = {
  student_code: "",
  full_name: "",
  email: "",
  reader_type: "student",
  faculty: "",
  card_expiry: "",
};

// Desk form for registering a reader and issuing a temporary password (M2).
export default function CreateReaderForm({ onCreated }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors = validateCreateReaderForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const created = await createDeskReader(form, token);
      notify({
        kind: "success",
        title: t("ops.readers.createdTitle"),
        message: created?.temp_password
          ? t("ops.readers.tempPasswordMsg", { password: created.temp_password })
          : `${t("ops.desk.cardCode")}: ${created?.card_no || form.student_code}`,
      });
      setForm(EMPTY_FORM);
      onCreated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.readers.newBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="bo-form-panel" onSubmit={handleSubmit} noValidate>
      <h2>{t("ops.readers.createHeading")}</h2>
      <div className="bo-form-grid">
        <label className="bo-field">
          <span>{t("ops.readers.fieldStudentCode")}</span>
          <input
            name="student_code"
            type="text"
            value={form.student_code}
            onChange={(e) => setForm((f) => ({ ...f, student_code: e.target.value }))}
          />
          {errors.student_code && <small className="bo-field__err">{errors.student_code}</small>}
        </label>
        <label className="bo-field">
          <span>{t("ops.readers.fieldFullName")}</span>
          <input
            name="full_name"
            type="text"
            value={form.full_name}
            onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
          />
          {errors.full_name && <small className="bo-field__err">{errors.full_name}</small>}
        </label>
        <label className="bo-field">
          <span>{t("ops.readers.fieldEmail")}</span>
          <input
            name="email"
            type="email"
            value={form.email}
            onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
          />
          {errors.email && <small className="bo-field__err">{errors.email}</small>}
        </label>
        <label className="bo-field">
          <span>{t("ops.readers.fieldType")}</span>
          <select
            name="reader_type"
            value={form.reader_type}
            onChange={(e) => setForm((f) => ({ ...f, reader_type: e.target.value }))}
          >
            <option value="student">{t("ops.readers.typeStudent")}</option>
            <option value="lecturer">{t("ops.readers.typeLecturer")}</option>
            <option value="postgrad">{t("ops.readers.typePostgrad")}</option>
          </select>
        </label>
        <label className="bo-field">
          <span>{t("ops.readers.fieldFaculty")}</span>
          <input
            name="faculty"
            type="text"
            value={form.faculty}
            onChange={(e) => setForm((f) => ({ ...f, faculty: e.target.value }))}
          />
        </label>
        <label className="bo-field">
          <span>{t("ops.readers.fieldExpiry")}</span>
          <input
            name="card_expiry"
            type="date"
            value={form.card_expiry}
            onChange={(e) => setForm((f) => ({ ...f, card_expiry: e.target.value }))}
          />
          {errors.card_expiry && <small className="bo-field__err">{errors.card_expiry}</small>}
        </label>
      </div>
      <div className="bo-form-actions">
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? t("ops.readers.creating") : t("ops.readers.createSubmit")}
        </button>
      </div>
    </form>
  );
}
