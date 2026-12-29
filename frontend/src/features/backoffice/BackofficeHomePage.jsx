import { useEffect, useState } from "react";
import { Link } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import AnimatedNumber from "../../shared/components/AnimatedNumber.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import "./adminWorkspace.css";

const STAFF_MODULES = [
  { to: "/thu-thu/luu-thong", key: "circulation" },
  { to: "/thu-thu/ban-doc", key: "readers" },
  { to: "/thu-thu/tai-lieu", key: "catalog" },
  { to: "/thu-thu/giu-cho", key: "holds" },
  { to: "/thu-thu/phieu-phat", key: "fines" },
  { to: "/thu-thu/chuan-hoa", key: "curation" },
  { to: "/thu-thu/bao-cao", key: "reports" },
];

// S1 Backoffice Overview Dashboard: live KPIs from GET /api/v1/reports/dashboard.
// Every metric card links directly to its corresponding operational detail screen.
export default function BackofficeHomePage() {
  const { user, token } = useAuth();
  const { t, lang } = useLanguage();
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const isAdmin = user?.role === "admin";
  const locale = lang === "en" ? "en-US" : "vi-VN";

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    apiRequest("/api/v1/reports/dashboard", { token, signal: controller.signal })
      .then((data) => setState({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [token, attempt]);

  const kpis = state.status === "ready" ? state.data : null;
  const modules = isAdmin
    ? [...STAFF_MODULES, { to: "/thu-thu/quan-tri/nhan-vien", key: "admin", isAdminOnly: true }]
    : STAFF_MODULES;

  return (
    <section className="adm-section">
      <div className="adm-head">
        <div className="adm-head__text">
          <h1>{t("bo.home.title")}</h1>
          <p>{t("bo.home.lead", { name: user?.full_name || t("bo.home.defaultStaff") })}</p>
        </div>
        <div className="adm-head__actions">
          <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
            {t("bo.home.refresh")}
          </button>
        </div>
      </div>

      {state.status === "loading" && <Loading rows={3} />}
      {state.status === "error" && (
        <ErrorState
          title={t("bo.home.errorTitle")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}

      {kpis && (
        <div className="s1-kpi-grid" role="region" aria-label={t("bo.home.kpiRegion")}>
          <Link to="/thu-thu/luu-thong" className="s1-kpi">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.activeLoans")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.active_loans ?? 0} format={(n) => n.toLocaleString(locale)} />
            </span>
            <span className="s1-kpi__sub">
              {t("bo.home.kpi.todayFlow", {
                loans: Number(kpis.loans_today ?? 0).toLocaleString(locale),
                returns: Number(kpis.returns_today ?? 0).toLocaleString(locale),
              })}
            </span>
          </Link>

          <Link to="/thu-thu/bao-cao?report=s3" className="s1-kpi s1-kpi--danger">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.overdue")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.overdue_items ?? 0} format={(n) => n.toLocaleString(locale)} />
            </span>
            <span className="s1-kpi__sub">{t("bo.home.kpi.overdueAction")}</span>
          </Link>

          <Link to="/thu-thu/phieu-phat" className="s1-kpi s1-kpi--warn">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.unpaidFines")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.unpaid_fines_total ?? 0} format={formatVnd} />
            </span>
            <span className="s1-kpi__sub">{t("bo.home.kpi.unpaidFinesSub")}</span>
          </Link>

          <Link to="/thu-thu/giu-cho" className="s1-kpi">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.readyHolds")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.ready_holds ?? 0} format={(n) => n.toLocaleString(locale)} />
            </span>
            <span className="s1-kpi__sub">
              {t("bo.home.kpi.waitingHolds", { count: Number(kpis.waiting_holds ?? 0).toLocaleString(locale) })}
            </span>
          </Link>

          <Link to="/thu-thu/ban-doc" className="s1-kpi">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.pendingReaders")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.pending_readers ?? 0} format={(n) => n.toLocaleString(locale)} />
            </span>
            <span className="s1-kpi__sub">
              {t("bo.home.kpi.newRequests", { count: Number(kpis.new_purchase_requests ?? 0).toLocaleString(locale) })}
            </span>
          </Link>

          <Link to="/thu-thu/chuan-hoa" className="s1-kpi s1-kpi--ok">
            <span className="s1-kpi__top">
              <span className="s1-kpi__label">
                <span className="s1-kpi__dot" aria-hidden="true" />
                {t("bo.home.kpi.catalogQuality")}
              </span>
              <span className="s1-kpi__arrow" aria-hidden="true">→</span>
            </span>
            <span className="s1-kpi__value">
              <AnimatedNumber value={kpis.avg_quality_score ?? 0} suffix="%" />
            </span>
            <span className="s1-kpi__sub">
              {t("bo.home.kpi.incompleteTitles", { count: Number(kpis.incomplete_titles ?? 0).toLocaleString(locale) })}
            </span>
          </Link>
        </div>
      )}

      <div className="s1-modules">
        <p className="s1-modules__heading">{t("bo.home.modulesHeading")}</p>
        <div className="s1-cards">
          {modules.map((item) => (
            <article key={item.to} className={`s1-card${item.isAdminOnly ? " s1-card--admin" : ""}`}>
              <div className="s1-card__body">
                <div className="s1-card__title-row">
                  <h2>{t(`bo.home.mod.${item.key}.title`)}</h2>
                  {item.isAdminOnly && (
                    <span className="adm-pill adm-pill--warn">{t("bo.home.mod.admin.badge")}</span>
                  )}
                </div>
                <p>{t(`bo.home.mod.${item.key}.desc`)}</p>
              </div>
              <Link className="btn s1-card__link" to={item.to}>
                {t("bo.home.openModule")}
              </Link>
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}
