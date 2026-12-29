import { Link, Navigate, useLocation } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { buildLoginRedirectPath, hasRole } from "./authApi.js";
import "./auth.css";

// Frontend route guard (UX only; Backend FastAPI dependencies enforce real authorization).
export default function ProtectedRoute({ allowedRoles, standalone = false, children }) {
  const { user, isAuthenticated, checking } = useAuth();
  const { t } = useLanguage();
  const location = useLocation();
  const Wrapper = standalone ? "main" : "div";

  if (checking) {
    return (
      <Wrapper className="wrap auth-guard">
        <Loading rows={2} />
      </Wrapper>
    );
  }

  if (!isAuthenticated) {
    return <Navigate to={buildLoginRedirectPath(location.pathname, location.search)} replace />;
  }

  // Spec M1/M2: Accounts with a temporary password must complete password change before accessing other routes.
  if (user?.must_change_password && location.pathname !== "/doi-mat-khau") {
    return <Navigate to="/doi-mat-khau" replace />;
  }

  if (allowedRoles && !hasRole(user, allowedRoles)) {
    return (
      <Wrapper className="wrap auth-guard">
        <ErrorState title={t("auth.forbidden.title")} message={t("auth.forbidden.body")} />
        <p className="auth-guard__back">
          <Link className="btn" to="/">
            {t("notFound.home")}
          </Link>
        </p>
      </Wrapper>
    );
  }

  return children;
}
