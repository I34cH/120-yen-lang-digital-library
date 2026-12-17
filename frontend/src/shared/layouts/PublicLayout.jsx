import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { DOC_TYPES } from "../../features/catalog/docTypes.js";
import LibraryChatbotWidget from "../../features/chatbot/LibraryChatbotWidget.jsx";
import { SITE_INFO } from "../../features/site/siteInfo.js";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import Logo from "../components/Logo.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import { resolvePublicRouteTitle, useDocumentTitle } from "../hooks/useDocumentTitle.js";
import { useScrollReveal } from "../hooks/useScrollReveal.js";
import { useScrollState } from "../hooks/useScrollState.js";
import { useSearchShortcut } from "../hooks/useSearchShortcut.js";
import "./layout.css";

const LINKS = [
  { to: "/", key: "nav.home", end: true },
  { to: "/tra-cuu", key: "nav.search" },
  { to: "/dich-vu", key: "nav.services" },
  { to: "/gioi-thieu", key: "nav.about" },
  { to: "/lien-he", key: "nav.contact" },
];

export default function PublicLayout() {
  const { t, lang } = useLanguage();
  const { user, isAuthenticated, isStaff, isPending, logout } = useAuth();
  const { pathname, search } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuToggleRef = useRef(null);
  const menuListRef = useRef(null);
  const { scrolled, showBackToTop, progressRef } = useScrollState(pathname);
  useDocumentTitle(resolvePublicRouteTitle(pathname, search, t));
  useScrollReveal(pathname);
  useSearchShortcut();

  const closeMenu = (restoreFocus = false) => {
    setMenuOpen(false);
    if (restoreFocus) {
      window.requestAnimationFrame(() => menuToggleRef.current?.focus());
    }
  };

  const scrollToTop = () => {
    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    window.scrollTo({ top: 0, behavior: prefersReduced ? "auto" : "smooth" });
  };

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const rafId = window.requestAnimationFrame(() => {
      menuListRef.current?.querySelector("a, button")?.focus();
    });
    const closeOnEscape = (event) => {
      if (event.key === "Escape") closeMenu(true);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.cancelAnimationFrame(rafId);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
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

      <header className={scrolled ? "site-header is-scrolled" : "site-header"}>
        <div className="wrap site-header__inner">
          <Link className="brand" to="/">
            <Logo />
          </Link>

          <nav className="site-nav" aria-label={t("nav.label")}>
            <button
              ref={menuToggleRef}
              type="button"
              className="site-nav__toggle"
              aria-expanded={menuOpen}
              aria-controls="site-menu"
              aria-label={t("nav.menu")}
              onClick={() => (menuOpen ? closeMenu(true) : setMenuOpen(true))}
            >
              <span className={menuOpen ? "site-nav__bars is-open" : "site-nav__bars"} aria-hidden="true" />
              <span className="site-nav__label">{t("nav.menu")}</span>
            </button>
            <ul ref={menuListRef} id="site-menu" className={menuOpen ? "site-nav__list is-open" : "site-nav__list"}>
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
                    <button type="button" className="btn" onClick={logout}>
                      {t("nav.logout")}
                    </button>
                  </div>
                ) : (
                  <div className="site-nav__mobile-actions">
                    <Link className="btn btn--primary" to="/dang-nhap">
                      {t("nav.login")}
                    </Link>
                    <Link className="btn" to="/dang-ky">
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
        <span className="site-header__progress" ref={progressRef} aria-hidden="true" />
      </header>

      {menuOpen && (
        <div
          className="site-nav__backdrop"
          aria-hidden="true"
          onClick={() => closeMenu(true)}
        />
      )}

      <main id="main">
        {/* /tai-khoan shows its own pending card, so the site-wide banner would repeat it */}
        {isPending && pathname !== "/tai-khoan" && (
          <div className="pending-banner" role="status">
            <div className="wrap">{t("auth.pendingBanner")}</div>
          </div>
        )}
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="site-footer__upper">
          <div className="wrap site-footer__grid">
            <div className="site-footer__col site-footer__col--identity">
              <Link className="site-footer__identity-lockup" to="/">
                <img
                  className="site-footer__crest"
                  src="/media/logo-ussh.png"
                  width="48"
                  height="48"
                  alt=""
                  aria-hidden="true"
                />
                <div className="site-footer__identity-text">
                  <p className="site-footer__library-full">{t("footer.libraryFull")}</p>
                  <p className="site-footer__institution">{t("footer.institution")}</p>
                </div>
              </Link>
              {contactLines.length > 0 && (
                <ul className="site-footer__links site-footer__links--meta">
                  {contactLines.map((entry) => (
                    <li key={entry.label}>
                      <span>{entry.label}:</span> {entry.value}
                    </li>
                  ))}
                </ul>
              )}
              <a
                className="site-footer__portal"
                href="https://ussh.vnu.edu.vn"
                target="_blank"
                rel="noopener noreferrer"
              >
                {t("footer.portalLink")} ↗
              </a>
            </div>

            <div className="site-footer__col">
              <p className="site-footer__heading">{t("footer.aboutCol")}</p>
              <ul className="site-footer__links">
                <li>
                  <Link to="/tra-cuu">{t("nav.search")}</Link>
                </li>
                <li>
                  <Link to="/dich-vu">{t("nav.services")}</Link>
                </li>
                <li>
                  <Link to="/gioi-thieu">{t("nav.about")}</Link>
                </li>
                <li>
                  <Link to="/lien-he">{t("nav.contact")}</Link>
                </li>
                <li>
                  {isAuthenticated ? (
                    <Link to={isStaff ? "/thu-thu" : "/tai-khoan"}>
                      {isStaff ? t("nav.backoffice") : t("nav.account")}
                    </Link>
                  ) : (
                    <Link to="/dang-ky">{t("nav.register")}</Link>
                  )}
                </li>
              </ul>
            </div>

            <div className="site-footer__col site-footer__col--collections">
              <p className="site-footer__heading">{t("footer.collectionsCol")}</p>
              <ul className="site-footer__links site-footer__links--two-col">
                {DOC_TYPES.map((type) => (
                  <li key={type}>
                    <Link to={`/tra-cuu?doc_type=${type}`}>{t(`docType.${type}`)}</Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="site-footer__bar">
          <div className="wrap site-footer__bar-inner">
            <p className="site-footer__credit">{t("footer.credit")}</p>
          </div>
        </div>
      </footer>

      <button
        type="button"
        className={showBackToTop ? "back-to-top is-visible" : "back-to-top"}
        onClick={scrollToTop}
        aria-label={t("nav.backToTop")}
        title={t("nav.backToTop")}
        tabIndex={showBackToTop ? 0 : -1}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M10 15.5V4.5m0 0-4.5 4.5M10 4.5l4.5 4.5"
            stroke="currentColor"
            strokeWidth="1.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      <LibraryChatbotWidget />
    </div>
  );
}
