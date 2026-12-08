import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import LanguageSwitch from "../components/LanguageSwitch.jsx";
import Logo from "../components/Logo.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import { SITE_INFO } from "../../features/site/siteInfo.js";
import "./layout.css";

const LINKS = [
  { to: "/", key: "nav.home", end: true },
  { to: "/gioi-thieu", key: "nav.about" },
  { to: "/dich-vu", key: "nav.services" },
  { to: "/tra-cuu", key: "nav.search" },
  { to: "/lien-he", key: "nav.contact" },
];

// Layout for guests and readers: two-state top bar (transparent over the home hero, solid elsewhere),
// page content, and compact solid footer.
export default function PublicLayout() {
  const { t, lang } = useLanguage();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  // A new page starts at the top, with the phone menu closed.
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

  // True while the hero's text is still clear of the bar. The bar stays transparent over the photo
  // and turns solid just before the headline would slide under it, so the two never overlap.
  // Pages without a hero have no ".hero__content", so their bar is always solid.
  const [nearTop, setNearTop] = useState(true);
  useEffect(() => {
    const update = () => {
      const heroText = document.querySelector(".hero__content");
      const bar = document.querySelector(".site-header");
      setNearTop(Boolean(heroText) && heroText.getBoundingClientRect().top > bar.offsetHeight + 16);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, [pathname]);

  const transparentBar = pathname === "/" && nearTop && !menuOpen;
  const contactLines = [SITE_INFO.address[lang], SITE_INFO.hours[lang], SITE_INFO.email, SITE_INFO.phone].filter(Boolean);

  return (
    <>
      <a className="skip-link" href="#main">
        {t("skip")}
      </a>

      <header className={transparentBar ? "site-header site-header--transparent" : "site-header"}>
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
          </div>
        </div>
      </header>

      <main id="main">
        <Outlet />
      </main>

      <footer className="site-footer">
        <div className="wrap site-footer__grid">
          <div>
            <p className="site-footer__brand">
              <Logo className="logo--footer" />
            </p>
            <p className="site-footer__tagline">{t("footer.tagline")}</p>
          </div>
          <div>
            <h2 className="site-footer__heading">{t("footer.explore")}</h2>
            <ul className="site-footer__links">
              {LINKS.map((link) => (
                <li key={link.to}>
                  <Link to={link.to}>{t(link.key)}</Link>
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="site-footer__heading">{t("footer.contact")}</h2>
            {contactLines.length > 0 ? (
              <ul className="site-footer__links">
                {contactLines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            ) : (
              <p className="site-footer__pending">
                <Link to="/lien-he">{t("contact.pending")}</Link>
              </p>
            )}
          </div>
        </div>
        <div className="site-footer__bar">
          <p className="wrap site-footer__credit">{t("footer.credit")}</p>
        </div>
      </footer>
    </>
  );
}
