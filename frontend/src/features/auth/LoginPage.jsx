import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { defaultLandingRoute, validateLoginForm } from "./authApi.js";
import "./auth.css";

export default function LoginPage() {
  const { t } = useLanguage();
  const { user, isAuthenticated, login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({ identifier: "", password: "" });
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  if (isAuthenticated) {
    const dest = user?.must_change_password ? "/doi-mat-khau" : defaultLandingRoute(user);
    return <Navigate to={dest} replace />;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;

    const nextErrors = validateLoginForm(form);
    setErrors(nextErrors);
    setServerError("");
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const loggedUser = await login(form);
      notify({ kind: "success", title: t("auth.login.successTitle"), message: loggedUser.full_name || loggedUser.email });
      if (loggedUser.must_change_password) {
        navigate("/doi-mat-khau", { replace: true });
        return;
      }
      const nextPath = searchParams.get("next");
      const safeNext = nextPath && nextPath.startsWith("/") && !nextPath.startsWith("//") ? nextPath : defaultLandingRoute(loggedUser);
      navigate(safeNext, { replace: true });
    } catch (error) {
      if (error.status === 423) setServerError(t("auth.err.locked"));
      else if (error.status === 401) setServerError(t("auth.err.invalidCredentials"));
      else setServerError(error.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="auth-shell">
      <div className="wrap auth-shell__inner">
        <div className="auth-card">
          <div className="auth-card__head">
            <h1>{t("auth.login.title")}</h1>
            <p>{t("auth.login.lead")}</p>
          </div>

          {serverError && (
            <div className="form-alert form-alert--error" role="alert">
              {serverError}
            </div>
          )}

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="login-identifier">{t("auth.field.identifier")}</label>
              <input
                id="login-identifier"
                name="identifier"
                type="text"
                autoComplete="username"
                value={form.identifier}
                onChange={(e) => setForm({ ...form, identifier: e.target.value })}
                aria-invalid={Boolean(errors.identifier)}
                placeholder={t("auth.placeholder.identifier")}
              />
              {errors.identifier && <span className="form-field__error">{t(errors.identifier)}</span>}
            </div>

            <div className="form-field">
              <label htmlFor="login-password">{t("auth.field.password")}</label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                value={form.password}
                onChange={(e) => setForm({ ...form, password: e.target.value })}
                aria-invalid={Boolean(errors.password)}
              />
              {errors.password && <span className="form-field__error">{t(errors.password)}</span>}
            </div>

            <button type="submit" className="btn btn--primary auth-form__submit" disabled={submitting}>
              {submitting ? t("auth.login.submitting") : t("auth.login.submit")}
            </button>
          </form>

          <p className="auth-card__note">{t("auth.login.forgotNote")}</p>
          <p className="auth-card__switch">
            <span>{t("auth.login.noAccount")} </span>
            <Link to="/dang-ky">{t("auth.register.link")}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
