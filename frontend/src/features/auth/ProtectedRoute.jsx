import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { hasRole } from "./authApi.js";

// Frontend route guard (UX only; Backend FastAPI dependencies enforce real authorization).
export default function ProtectedRoute({ allowedRoles, children }) {
  const { user, isAuthenticated, checking } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();

  if (checking) {
    return (
      <div className="wrap auth-guard">
        <Loading rows={2} />
      </div>
    );
  }

  if (!isAuthenticated) {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return <Navigate to={`/dang-nhap?next=${next}`} replace />;
  }

  if (allowedRoles && !hasRole(user, allowedRoles)) {
    return (
      <div className="wrap auth-guard">
        <ErrorState title={t("auth.forbidden.title")} message={t("auth.forbidden.body")} />
        <p className="auth-guard__back">
          <Link className="btn" to="/">
            {t("notFound.home")}
          </Link>
        </p>
      </div>
    );
  }

  return children;
}
