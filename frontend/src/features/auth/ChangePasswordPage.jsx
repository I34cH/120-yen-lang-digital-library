import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { classifyAuthError, defaultLandingRoute, isStaffUser, validateChangePasswordForm } from "./authApi.js";
import "./auth.css";

const EMPTY_FORM = { current_password: "", new_password: "", confirm_password: "" };

function AlertIcon() {
  return (
    <svg className="form-alert__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 6v4.5M10 13.6h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

// Spec M1 & M2: Change password (requires current password; supports first-login temp password reset).
export default function ChangePasswordPage() {
  const { t } = useLanguage();
  const { user, changePassword } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateChangePasswordForm(form);
    setErrors(nextErrors);
    setServerError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await changePassword(form);
      setForm(EMPTY_FORM);
      notify({
        kind: "success",
        title: t("auth.changePw.successTitle"),
        message: t("auth.changePw.successBody"),
      });
      navigate(isStaffUser(user) ? defaultLandingRoute(user) : "/tai-khoan", { replace: true });
    } catch (error) {
      const classified = classifyAuthError(error, "changePassword");
      setServerError(t(classified.key, classified.params));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-shell">
      <div className="wrap auth-shell__inner">
        <div className="auth-card">
          <div className="auth-card__head">
            <h1>{t("auth.changePw.title")}</h1>
            <p>{t("auth.changePw.lead")}</p>
          </div>

          {user?.must_change_password && (
            <div className="form-alert form-alert--warning" role="status">
              <AlertIcon />
              <div className="form-alert__body">{t("auth.changePw.tempNotice")}</div>
            </div>
          )}

          {serverError && (
            <div className="form-alert form-alert--error" role="alert">
              <AlertIcon />
              <div className="form-alert__body">{serverError}</div>
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="cp-current">{t("auth.field.currentPassword")}</label>
              <input
                id="cp-current"
                type="password"
                autoComplete="current-password"
                value={form.current_password}
                onChange={(e) => setForm({ ...form, current_password: e.target.value })}
                aria-invalid={Boolean(errors.current_password)}
              />
              {errors.current_password && <span className="form-field__error">{t(errors.current_password)}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="cp-new">{t("auth.field.newPassword")}</label>
              <input
                id="cp-new"
                type="password"
                autoComplete="new-password"
                value={form.new_password}
                onChange={(e) => setForm({ ...form, new_password: e.target.value })}
                aria-invalid={Boolean(errors.new_password)}
              />
              {errors.new_password ? (
                <span className="form-field__error">{t(errors.new_password)}</span>
              ) : (
                <span className="form-field__hint">{t("auth.passwordRule")}</span>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="cp-confirm">{t("auth.field.confirmPassword")}</label>
              <input
                id="cp-confirm"
                type="password"
                autoComplete="new-password"
                value={form.confirm_password}
                onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                aria-invalid={Boolean(errors.confirm_password)}
              />
              {errors.confirm_password && <span className="form-field__error">{t(errors.confirm_password)}</span>}
            </div>

            <button type="submit" className="btn btn--primary auth-form__submit" disabled={submitting}>
              {submitting ? t("auth.changePw.submitting") : t("auth.changePw.submit")}
            </button>
          </form>

          {!user?.must_change_password && (
            <p className="auth-card__switch">
              <Link to={isStaffUser(user) ? "/thu-thu" : "/tai-khoan"}>
                {isStaffUser(user) ? t("nav.backoffice") : t("auth.changePw.backAccount")}
              </Link>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
