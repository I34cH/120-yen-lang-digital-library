import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import Logo from "../components/Logo.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import { useSearchShortcut } from "../hooks/useSearchShortcut.js";
import "./backoffice.css";

const STAFF_GROUPS = [
  {
    headingKey: "bo.group.circulation",
    items: [
      { to: "/thu-thu", labelKey: "bo.nav.overview", end: true },
      { to: "/thu-thu/luu-thong", labelKey: "bo.nav.desk" },
      { to: "/thu-thu/ban-doc", labelKey: "bo.nav.readers" },
      { to: "/thu-thu/giu-cho", labelKey: "bo.nav.reservations" },
      { to: "/thu-thu/phieu-phat", labelKey: "bo.nav.fines" },
    ],
  },
  {
    headingKey: "bo.group.cataloging",
    items: [
      { to: "/thu-thu/tai-lieu", labelKey: "bo.nav.catalog" },
      { to: "/thu-thu/danh-muc", labelKey: "bo.nav.referenceData" },
      { to: "/thu-thu/chuan-hoa", labelKey: "bo.nav.quality" },
      { to: "/thu-thu/nhap-excel", labelKey: "bo.nav.import" },
    ],
  },
  {
    headingKey: "bo.group.acquisition",
    items: [
      { to: "/thu-thu/de-xuat-mua", labelKey: "bo.nav.purchaseRequests" },
      { to: "/thu-thu/bao-cao", labelKey: "bo.nav.reports" },
    ],
  },
];

const ADMIN_GROUP = {
  headingKey: "bo.group.admin",
  items: [
    { to: "/thu-thu/quan-tri/nhan-vien", labelKey: "bo.nav.adminStaff" },
    { to: "/thu-thu/quan-tri/chinh-sach", labelKey: "bo.nav.adminPolicy" },
    { to: "/thu-thu/quan-tri/gop-trung", labelKey: "bo.nav.adminDuplicates" },
    { to: "/thu-thu/quan-tri/nhat-ky", labelKey: "bo.nav.adminAudit" },
  ],
};

// Strips trailing parenthetical role suffix if display name already includes the role label.
function cleanDisplayName(rawName) {
  return String(rawName || "")
    .replace(/\s*\((?:thủ thư|librarian|admin|quản trị(?: viên)?)\)\s*$/i, "")
    .trim();
}

// Modern academic Backoffice shell:
// Desktop: compact topbar + fixed 248px left sidebar.
// Mobile (<= 900px): single-row header (logo + hamburger) with slide-out drawer holding nav and controls.
export default function BackofficeLayout() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = user?.role === "admin";
  useSearchShortcut();
  const groups = isAdmin ? [...STAFF_GROUPS, ADMIN_GROUP] : STAFF_GROUPS;

  const displayName = cleanDisplayName(user?.full_name) || user?.email || "";
  const roleLabel = isAdmin ? t("bo.roleAdmin") : t("bo.roleLibrarian");

  useEffect(() => {
    if (!menuOpen) return undefined;
    function onKeyDown(event) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  function handleLogout() {
    setMenuOpen(false);
    logout();
    navigate("/dang-nhap", { replace: true });
  }

  return (
    <div className="bo-shell">
      <header className="bo-topbar">
        <div className="bo-topbar__left">
          <Link to="/thu-thu" className="bo-topbar__brand">
            <Logo />
          </Link>
          <span className="bo-topbar__env">{t("bo.env")}</span>
        </div>

        <div className="bo-topbar__right">
          <Link to="/tra-cuu" className="bo-topbar__link">
            {t("bo.backToCatalog")}
          </Link>
          <LanguageSwitch />
          <ThemeSwitch />
          {user && (
            <span className="bo-topbar__user">
              <strong>{displayName}</strong>
              <span className="bo-topbar__role">{roleLabel}</span>
            </span>
          )}
          <button type="button" className="bo-topbar__logout" onClick={handleLogout}>
            {t("bo.logout")}
          </button>
        </div>

        <button
          type="button"
          className="bo-topbar__hamburger"
          aria-expanded={menuOpen}
          aria-controls="bo-mobile-drawer"
          aria-label={t("bo.menuToggle")}
          onClick={() => setMenuOpen((v) => !v)}
        >
          {menuOpen ? (
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h16M4 12h16M4 17h16" />
            </svg>
          )}
        </button>
      </header>

      {menuOpen && (
        <div
          className="bo-drawer-backdrop"
          aria-hidden="true"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <div className="backoffice">
        <aside
          id="bo-mobile-drawer"
          className={`bo-sidebar${menuOpen ? " is-open" : ""}`}
          aria-label={t("bo.menuAria")}
        >
          <div className="bo-drawer-head">
            <span className="bo-drawer-head__title">{t("bo.menuToggle")}</span>
            <button
              type="button"
              className="bo-drawer-head__close"
              aria-label={t("ops.common.close")}
              onClick={() => setMenuOpen(false)}
            >
              ×
            </button>
          </div>

          <div className="bo-drawer-utils">
            {user && (
              <div className="bo-drawer-user">
                <strong>{displayName}</strong>
                <span className="bo-topbar__role">{roleLabel}</span>
              </div>
            )}
            <div className="bo-drawer-switches">
              <LanguageSwitch />
              <ThemeSwitch />
            </div>
            <div className="bo-drawer-links">
              <Link to="/tra-cuu" className="bo-drawer-link" onClick={() => setMenuOpen(false)}>
                {t("bo.backToCatalog")}
              </Link>
              <button type="button" className="bo-topbar__logout" onClick={handleLogout}>
                {t("bo.logout")}
              </button>
            </div>
          </div>

          <nav className="bo-sidebar__nav">
            {groups.map((group) => (
              <div key={group.headingKey} className="bo-menu-group">
                <p className="bo-menu-group__heading">{t(group.headingKey)}</p>
                <ul className="bo-menu">
                  {group.items.map((item) => (
                    <li key={item.to}>
                      <NavLink to={item.to} end={item.end} onClick={() => setMenuOpen(false)}>
                        {t(item.labelKey)}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </nav>
        </aside>

        <main id="main" className="bo-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
