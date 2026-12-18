import { useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import {
  classifyAuthError,
  defaultLandingRoute,
  isPendingReader,
  resolveSafeNextPath,
  validateLoginForm,
} from "./authApi.js";
import "./auth.css";

function EyeIcon({ visible }) {
  return visible ? (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M3 3l14 14M8.4 8.5a2.5 2.5 0 0 0 3.1 3.1M5.6 5.8C3.8 7 2.5 8.7 2 10c1.2 3 4.3 5 8 5 1.4 0 2.7-.3 3.8-.9M9 5.1c.3-.1.7-.1 1-.1 3.7 0 6.8 2 8 5-.5 1.1-1.3 2.2-2.3 3"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  ) : (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M2 10c1.2-3 4.3-5 8-5s6.8 2 8 5c-1.2 3-4.3 5-8 5s-6.8-2-8-5Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="10" cy="10" r="2.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}

function AlertIcon({ kind = "error" }) {
  if (kind === "info") {
    return (
      <svg className="form-alert__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
        <path d="M10 9v5M10 6.2h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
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

export default function LoginPage() {
  const { t } = useLanguage();
  const { user, isAuthenticated, login } = useAuth();
  const { notify } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const [form, setForm] = useState({ identifier: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [errors, setErrors] = useState({});
  const [serverError, setServerError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const nextParam = searchParams.get("next");

  if (isAuthenticated) {
    const dest = user?.must_change_password
      ? "/doi-mat-khau"
      : resolveSafeNextPath(nextParam, defaultLandingRoute(user));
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
      if (isPendingReader(loggedUser)) {
        notify({
          kind: "warning",
          title: t("auth.login.pendingToastTitle"),
          message: t("auth.login.pendingToastBody"),
        });
      } else {
        notify({
          kind: "success",
          title: t("auth.login.successTitle"),
          message: loggedUser.full_name || loggedUser.email,
        });
      }
      if (loggedUser.must_change_password) {
        navigate("/doi-mat-khau", { replace: true });
        return;
      }
      const safeNext = resolveSafeNextPath(nextParam, defaultLandingRoute(loggedUser));
      navigate(safeNext, { replace: true });
    } catch (error) {
      const classified = classifyAuthError(error, "login");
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
            <h1>{t("auth.login.title")}</h1>
            <p>{t("auth.login.lead")}</p>
          </div>

          {nextParam && !serverError && (
            <div className="form-alert" role="status">
              <AlertIcon kind="info" />
              <div className="form-alert__body">{t("auth.login.nextHint")}</div>
            </div>
          )}

          {serverError && (
            <div className="form-alert form-alert--error" role="alert">
              <AlertIcon kind="error" />
              <div className="form-alert__body">{serverError}</div>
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
              <div className="form-field__head">
                <label htmlFor="login-password">{t("auth.field.password")}</label>
                <button
                  type="button"
                  className="form-field__forgot"
                  onClick={() => setShowForgotHelp((prev) => !prev)}
                  aria-expanded={showForgotHelp}
                >
                  {t("auth.login.forgotLink")}
                </button>
              </div>
              <div className="form-field__password">
                <input
                  id="login-password"
                  name="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  aria-invalid={Boolean(errors.password)}
                />
                <button
                  type="button"
                  className="form-field__toggle"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? t("auth.login.hidePassword") : t("auth.login.showPassword")}
                  aria-pressed={showPassword}
                >
                  <EyeIcon visible={showPassword} />
                </button>
              </div>
              {errors.password && <span className="form-field__error">{t(errors.password)}</span>}
              {showForgotHelp && (
                <div className="form-alert auth-forgot-help" role="status">
                  <AlertIcon kind="info" />
                  <div className="form-alert__body">
                    <span>{t("auth.login.forgotNote")} </span>
                    <Link to="/lien-he">{t("auth.login.forgotContact")}</Link>
                  </div>
                </div>
              )}
            </div>

            <button type="submit" className="btn btn--primary auth-form__submit" disabled={submitting}>
              {submitting ? t("auth.login.submitting") : t("auth.login.submit")}
            </button>
          </form>

          <p className="auth-card__switch">
            <span>{t("auth.login.noAccount")} </span>
            <Link to="/dang-ky">{t("auth.register.link")}</Link>
          </p>
        </div>
      </div>
    </section>
  );
}
