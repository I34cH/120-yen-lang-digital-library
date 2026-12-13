import { useState } from "react";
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

// Modern academic Backoffice shell: bilingual VI/EN staff workspace,
// compact topbar, structured left sidebar with mobile collapse, fluid workspace container.
export default function BackofficeLayout() {
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isAdmin = user?.role === "admin";
  useSearchShortcut();
  const groups = isAdmin ? [...STAFF_GROUPS, ADMIN_GROUP] : STAFF_GROUPS;

  function handleLogout() {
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
              <strong>{user.full_name || user.email}</strong>
              <span className="bo-topbar__role">{isAdmin ? t("bo.roleAdmin") : t("bo.roleLibrarian")}</span>
            </span>
          )}
          <button type="button" className="bo-topbar__logout" onClick={handleLogout}>
            {t("bo.logout")}
          </button>
        </div>
      </header>

      <div className="backoffice">
        <aside className="bo-sidebar" aria-label={t("bo.menuAria")}>
          <button
            type="button"
            className="bo-sidebar__toggle"
            aria-expanded={menuOpen}
            aria-controls="bo-sidebar-nav"
            onClick={() => setMenuOpen((v) => !v)}
          >
            <span>{t("bo.menuToggle")}</span>
            <span className="bo-sidebar__chevron" aria-hidden="true">
              {menuOpen ? "▴" : "▾"}
            </span>
          </button>

          <nav id="bo-sidebar-nav" className={`bo-sidebar__nav${menuOpen ? " is-open" : ""}`}>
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
