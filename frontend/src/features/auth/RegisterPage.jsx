import { useState } from "react";
import { Link, Navigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { classifyAuthError, defaultLandingRoute, validateRegisterForm } from "./authApi.js";
import "./auth.css";

const EMPTY_FORM = {
  student_code: "",
  full_name: "",
  email: "",
  password: "",
  confirm_password: "",
};

function StatusIcon({ kind = "info" }) {
  if (kind === "success") {
    return (
      <svg className="form-alert__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
        <path d="m6.5 10.2 2.4 2.4 4.6-5" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    );
  }
  return (
    <svg className="form-alert__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 6v4.5M10 13.6h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

export default function RegisterPage() {
  const { t } = useLanguage();
  const { user, isAuthenticated, register } = useAuth();
  const { notify } = useToast();

  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  if (isAuthenticated) {
    return <Navigate to={defaultLandingRoute(user)} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateRegisterForm(form);
    setErrors(nextErrors);
    setServerError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      await register(form);
      setCreated(true);
      notify({
        kind: "success",
        title: t("auth.register.successTitle"),
        message: t("auth.register.pendingNotice"),
      });
    } catch (error) {
      const classified = classifyAuthError(error, "register");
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
            <h1>{t("auth.register.title")}</h1>
            <p>{t("auth.register.lead")}</p>
          </div>

          {created ? (
            <div className="auth-success">
              <div className="form-alert form-alert--success" role="status">
                <StatusIcon kind="success" />
                <div className="form-alert__body">
                  <strong>{t("auth.register.successTitle")}</strong>
                  <p>{t("auth.register.pendingNotice")}</p>
                </div>
              </div>
              <div className="auth-success__actions">
                <Link className="btn btn--primary" to="/dang-nhap">
                  {t("auth.login.submit")}
                </Link>
                <Link className="btn" to="/tra-cuu">
                  {t("auth.register.browseCatalogue")}
                </Link>
              </div>
            </div>
          ) : (
            <>
              {serverError && (
                <div className="form-alert form-alert--error" role="alert">
                  <StatusIcon kind="error" />
                  <div className="form-alert__body">{serverError}</div>
                </div>
              )}

              <form className="auth-form" onSubmit={handleSubmit} noValidate>
                <div className="form-field">
                  <label htmlFor="reg-code">{t("auth.field.studentCode")}</label>
                  <input
                    id="reg-code"
                    name="student_code"
                    type="text"
                    className="tabular"
                    value={form.student_code}
                    onChange={(e) => setForm({ ...form, student_code: e.target.value })}
                    aria-invalid={Boolean(errors.student_code)}
                  />
                  {errors.student_code && <span className="form-field__error">{t(errors.student_code)}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="reg-name">{t("auth.field.fullName")}</label>
                  <input
                    id="reg-name"
                    name="full_name"
                    type="text"
                    autoComplete="name"
                    value={form.full_name}
                    onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                    aria-invalid={Boolean(errors.full_name)}
                  />
                  {errors.full_name && <span className="form-field__error">{t(errors.full_name)}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="reg-email">{t("auth.field.email")}</label>
                  <input
                    id="reg-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    aria-invalid={Boolean(errors.email)}
                  />
                  {errors.email && <span className="form-field__error">{t(errors.email)}</span>}
                </div>

                <div className="form-field">
                  <label htmlFor="reg-password">{t("auth.field.password")}</label>
                  <input
                    id="reg-password"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                    aria-invalid={Boolean(errors.password)}
                  />
                  {errors.password ? (
                    <span className="form-field__error">{t(errors.password)}</span>
                  ) : (
                    <span className="form-field__hint">{t("auth.passwordRule")}</span>
                  )}
                </div>

                <div className="form-field">
                  <label htmlFor="reg-confirm">{t("auth.field.confirmPassword")}</label>
                  <input
                    id="reg-confirm"
                    name="confirm_password"
                    type="password"
                    autoComplete="new-password"
                    value={form.confirm_password}
                    onChange={(e) => setForm({ ...form, confirm_password: e.target.value })}
                    aria-invalid={Boolean(errors.confirm_password)}
                  />
                  {errors.confirm_password && <span className="form-field__error">{t(errors.confirm_password)}</span>}
                </div>

                <button type="submit" className="btn btn--primary auth-form__submit" disabled={submitting}>
                  {submitting ? t("auth.register.submitting") : t("auth.register.submit")}
                </button>
              </form>
            </>
          )}

          <p className="auth-card__switch">
            <span>{t("auth.register.hasAccount")} </span>
            <Link to="/dang-nhap">{t("auth.login.link")}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
