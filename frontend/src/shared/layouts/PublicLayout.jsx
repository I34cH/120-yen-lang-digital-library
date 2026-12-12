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

// CERN Library Catalogue Frontsite shell:
// - Fixed 73px charcoal header (#34373e) with 2px CERN-ILS orange top border (#f2711c)
// - Stacked brand + sublogo, crisp 4px inverted menu items, theme & language controls
// - Two-tier 4-column footer (.footer-upper gradient + #2a2d34 .footer-lower)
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
            </ul>
          </nav>

          <div className="site-header__tools">
            <ThemeSwitch />
            <LanguageSwitch />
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
                <button type="button" className="hdr-auth-btn" onClick={logout} title={user?.full_name || user?.email}>
                  {t("nav.logout")}
                </button>
              </>
            ) : (
              <Link className="hdr-auth-btn" to="/dang-nhap">
                {t("nav.login")}
              </Link>
            )}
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
              <h2 className="site-footer__heading">{t("footer.aboutCol")}</h2>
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
              </ul>
            </div>

            <div>
              <h2 className="site-footer__heading">{t("footer.helpCol")}</h2>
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
              <h2 className="site-footer__heading">{t("footer.collectionsCol")}</h2>
              <ul className="site-footer__links">
                {DOC_TYPES.map((type) => (
                  <li key={type}>
                    <Link to={`/tra-cuu?doc_type=${type}`}>{t(`docType.${type}`)}</Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h2 className="site-footer__heading">{t("footer.libraryCol")}</h2>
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
            <Logo className="logo--footer" showSub={false} />
            <p className="site-footer__credit">{t("footer.credit")}</p>
          </div>
        </div>
      </footer>

      <LibraryChatbotWidget />
    </div>
  );
}
