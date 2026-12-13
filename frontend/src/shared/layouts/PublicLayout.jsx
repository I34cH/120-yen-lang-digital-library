import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { DOC_TYPES } from "../../features/catalog/docTypes.js";
import LibraryChatbotWidget from "../../features/chatbot/LibraryChatbotWidget.jsx";
import { SITE_INFO } from "../../features/site/siteInfo.js";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import Logo from "../components/Logo.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import { useSearchShortcut } from "../hooks/useSearchShortcut.js";
import "./layout.css";

const LINKS = [
  { to: "/", key: "nav.home", end: true },
  { to: "/tra-cuu", key: "nav.search" },
  { to: "/dich-vu", key: "nav.services" },
  { to: "/gioi-thieu", key: "nav.about" },
  { to: "/lien-he", key: "nav.contact" },
];

// Modern academic public shell:
// - Distinct deep-navy header bar separated from bright page ground
// - Real SVG library emblem + "Thư viện" / "Library"
// - Theme toggle, VI/EN switch, auth actions, accessible mobile drawer, and 4-column university footer
export default function PublicLayout() {
  const { t, lang } = useLanguage();
  const { user, isAuthenticated, isStaff, isPending, logout } = useAuth();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  useSearchShortcut();

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [menuOpen]);

  const contactLines = [
    SITE_INFO.address[lang] && { label: t("contact.address"), value: SITE_INFO.address[lang] },
    SITE_INFO.hours[lang] && { label: t("contact.hours"), value: SITE_INFO.hours[lang] },
    SITE_INFO.email && { label: t("contact.email"), value: SITE_INFO.email },
    SITE_INFO.phone && { label: t("contact.phone"), value: SITE_INFO.phone },
  ].filter(Boolean);

  return (
    <div className="frontsite">
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>

      <header className="site-header">
        <div className="wrap site-header__inner">
          <Link className="brand" to="/">
            <Logo />
          </Link>

          <nav className="site-nav" aria-label={t("nav.label")}>
            <button
              type="button"
              className="site-nav__toggle"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={t("nav.menu")}
              onClick={() => setMenuOpen(!menuOpen)}
            >
              <span className={menuOpen ? "site-nav__bars is-open" : "site-nav__bars"} aria-hidden="true" />
              <span className="site-nav__label">{t("nav.menu")}</span>
            </button>
            <ul id="site-menu" className={menuOpen ? "site-nav__list is-open" : "site-nav__list"}>
              {LINKS.map((link) => (
                <li key={link.to}>
                  <NavLink to={link.to} end={link.end}>
                    {t(link.key)}
                  </NavLink>
                </li>
              ))}
              <li className="site-nav__mobile-auth">
                {isAuthenticated ? (
                  <div className="site-nav__mobile-actions">
                    <Link className="btn btn--primary" to={isStaff ? "/thu-thu" : "/tai-khoan"}>
                      {isStaff ? t("nav.backoffice") : t("nav.account")}
                    </Link>
                    <button type="button" className="btn btn--ghost-light" onClick={logout}>
                      {t("nav.logout")}
                    </button>
                  </div>
                ) : (
                  <div className="site-nav__mobile-actions">
                    <Link className="btn btn--primary" to="/dang-nhap">
                      {t("nav.login")}
                    </Link>
                    <Link className="btn btn--ghost-light" to="/dang-ky">
                      {t("nav.register")}
                    </Link>
                  </div>
                )}
              </li>
            </ul>
          </nav>

          <div className="site-header__tools">
            <ThemeSwitch />
            <LanguageSwitch />
            <div className="site-header__auth">
              {isAuthenticated ? (
                <>
                  {isStaff ? (
                    <Link className="hdr-auth-btn hdr-auth-btn--accent" to="/thu-thu">
                      {t("nav.backoffice")}
                    </Link>
                  ) : (
                    <Link className="hdr-auth-btn hdr-auth-btn--accent" to="/tai-khoan">
                      {t("nav.account")}
                    </Link>
                  )}
                  <button
                    type="button"
                    className="hdr-auth-btn"
                    onClick={logout}
                    title={user?.full_name || user?.email}
                  >
                    {t("nav.logout")}
                  </button>
                </>
              ) : (
                <Link className="hdr-auth-btn hdr-auth-btn--accent" to="/dang-nhap">
                  {t("nav.login")}
                </Link>
              )}
            </div>
          </div>
        </div>
      </header>

      <main id="main">
        {isPending && (
          <div className="pending-banner" role="status">
            <div className="wrap">{t("auth.pendingBanner")}</div>
          </div>
        )}
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="site-footer__upper">
          <div className="wrap site-footer__grid">
            <div>
              <p className="site-footer__heading">{t("footer.aboutCol")}</p>
              <ul className="site-footer__links">
                <li>
                  <Link to="/gioi-thieu">{t("nav.about")}</Link>
                </li>
                <li>
                  <Link to="/dich-vu">{t("nav.services")}</Link>
                </li>
                <li>
                  <Link to="/tra-cuu">{t("nav.search")}</Link>
                </li>
                {!isAuthenticated && (
                  <li>
                    <Link to="/dang-ky">{t("nav.register")}</Link>
                  </li>
                )}
              </ul>
            </div>

            <div>
              <p className="site-footer__heading">{t("footer.helpCol")}</p>
              <ul className="site-footer__links">
                <li>
                  <Link to="/lien-he">{t("footer.faq")}</Link>
                </li>
                <li>
                  <Link to="/dich-vu">{t("footer.rules")}</Link>
                </li>
                <li>
                  <Link to="/lien-he">{t("nav.contact")}</Link>
                </li>
              </ul>
            </div>

            <div>
              <p className="site-footer__heading">{t("footer.collectionsCol")}</p>
              <ul className="site-footer__links">
                {DOC_TYPES.map((type) => (
                  <li key={type}>
                    <Link to={`/tra-cuu?doc_type=${type}`}>{t(`docType.${type}`)}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <p className="site-footer__heading">{t("footer.libraryCol")}</p>
              <p className="site-footer__tagline">{t("footer.tagline")}</p>
              {contactLines.length > 0 ? (
                <ul className="site-footer__links site-footer__links--meta">
                  {contactLines.map((entry) => (
                    <li key={entry.label}>
                      <span>{entry.label}:</span> {entry.value}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="site-footer__pending">
                  <Link to="/lien-he">
                    {t("contact.info.title")}: {t("contact.pending")}
                  </Link>
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="site-footer__bar">
          <div className="wrap site-footer__bar-inner">
            <Logo className="logo--footer" />
            <p className="site-footer__credit">
              {t("footer.credit")} · {t("footer.photoCredit")}
            </p>
          </div>
        </div>
      </footer>

      <LibraryChatbotWidget />
    </div>
  );
}
