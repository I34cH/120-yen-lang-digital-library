import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { getReaderCardState } from "../auth/authApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import ReaderHistoryTab from "./ReaderHistoryTab.jsx";
import ReaderRequestsTab from "./ReaderRequestsTab.jsx";
import ReaderLoansTab from "./tabs/ReaderLoansTab.jsx";
import ReaderHoldsTab from "./tabs/ReaderHoldsTab.jsx";
import ReaderFinesTab from "./tabs/ReaderFinesTab.jsx";
import ReaderBookmarksTab from "./tabs/ReaderBookmarksTab.jsx";
import ReaderNotificationsTab from "./tabs/ReaderNotificationsTab.jsx";
import {
  READER_TABS,
  classifyReaderError,
  fetchReaderTabData,
  readHistoryState,
  readReaderTab,
  resolveActiveTabState,
} from "./readerApi.js";
import "../auth/auth.css";
import "./reader.css";

const TAB_LABEL_KEYS = {
  loans: "reader.tab.activeLoans",
  history: "reader.tab.history",
  holds: "reader.tab.holds",
  fines: "reader.tab.fines",
  bookmarks: "reader.tab.bookmarks",
  requests: "reader.tab.requests",
  notifications: "reader.tab.notifications",
};

const CARD_BADGE_TONE = {
  active: "available",
  pending: "out",
  expired: "out",
  locked: "unavailable",
  closed: "none",
};

const CARD_NOTICE_META = {
  pending: {
    alertClass: "form-alert--warning",
    titleKey: "reader.notice.pendingTitle",
    bodyKey: "reader.notice.pendingBody",
  },
  expired: {
    alertClass: "form-alert--warning",
    titleKey: "reader.notice.expiredTitle",
    bodyKey: "reader.notice.expiredBody",
  },
  locked: {
    alertClass: "form-alert--error",
    titleKey: "reader.notice.lockedTitle",
    bodyKey: "reader.notice.lockedBody",
  },
  closed: {
    alertClass: "",
    titleKey: "reader.notice.closedTitle",
    bodyKey: "reader.notice.closedBody",
  },
};

function StatusAlertIcon() {
  return (
    <svg className="form-alert__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
      <path d="M10 6v4.5M10 13.6h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}

// Spec M9 Reader Portal (/tai-khoan):
// 7 URL-synced tabs: loans, history, holds, fines, bookmarks, requests, notifications.
export default function ReaderPortalPage() {
  const { t } = useLanguage();
  const { user, token } = useAuth();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const { pending: confirmConfig, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const activeTab = readReaderTab(searchParams);
  const historyState = readHistoryState(searchParams);
  const cardState = getReaderCardState(user);
  const cardNotice = cardState && cardState !== "active" ? CARD_NOTICE_META[cardState] : null;

  const [state, setState] = useState({ status: "loading", tab: activeTab });
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState("");
  const tabsNavRef = useRef(null);
  const [tabScrollCue, setTabScrollCue] = useState({ left: false, right: false });

  const updateTabScrollCue = useCallback(() => {
    const el = tabsNavRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    setTabScrollCue({
      left: el.scrollLeft > 4,
      right: maxScroll - el.scrollLeft > 4,
    });
  }, []);

  useEffect(() => {
    const el = tabsNavRef.current;
    if (!el) return undefined;
    let active = true;

    const scrollActiveIntoView = () => {
      if (!active) return;
      const activeBtn = el.querySelector('[aria-selected="true"]');
      if (activeBtn) {
        const targetLeft = activeBtn.offsetLeft - (el.clientWidth - activeBtn.offsetWidth) / 2;
        el.scrollLeft = Math.max(0, Math.min(targetLeft, el.scrollWidth - el.clientWidth));
      }
      updateTabScrollCue();
    };

    scrollActiveIntoView();
    const rafId = window.requestAnimationFrame(scrollActiveIntoView);
    if (document.fonts && typeof document.fonts.ready?.then === "function") {
      document.fonts.ready.then(scrollActiveIntoView);
    }
    el.addEventListener("scroll", updateTabScrollCue, { passive: true });
    window.addEventListener("resize", updateTabScrollCue);
    return () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      el.removeEventListener("scroll", updateTabScrollCue);
      window.removeEventListener("resize", updateTabScrollCue);
    };
  }, [activeTab, updateTabScrollCue]);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading", tab: activeTab });
    fetchReaderTabData(activeTab, token, {
      signal: controller.signal,
      historyParams: activeTab === "history" ? historyState : undefined,
    })
      .then((data) => setState({ status: "ready", tab: activeTab, data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({ status: "error", tab: activeTab, message: t(classifyReaderError(error, "load")) });
        }
      });
    return () => controller.abort();
  }, [activeTab, historyState.status, historyState.page, token, attempt, t]);

  function selectTab(nextTab) {
    const next = new URLSearchParams();
    if (nextTab !== "loans") next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  }

  function updateHistoryParams({ status = historyState.status, page = historyState.page }) {
    const next = new URLSearchParams();
    next.set("tab", "history");
    if (status !== "all") next.set("history_status", status);
    if (page > 1) next.set("page", String(page));
    setSearchParams(next, { replace: true });
  }

  async function runAction(key, fn, successMsg, actionKind = "action") {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
      notify({ kind: "success", title: successMsg });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("reader.err.title"),
        message: t(classifyReaderError(error, actionKind)),
      });
    } finally {
      setBusyKey("");
    }
  }

  const viewState = resolveActiveTabState(state, activeTab);
  const items = Array.isArray(viewState.data?.items) ? viewState.data.items : [];
  const payments = Array.isArray(viewState.data?.payments) ? viewState.data.payments : [];
  const unreadCount = activeTab === "notifications" ? items.filter((item) => !item.is_read).length : 0;
  const totalDebt = Number(viewState.data?.total_debt || 0);

  return (
    <div className="wrap reader-page">
      <header className="reader-head">
        <div className="reader-head__identity">
          <div className="reader-head__title-row">
            <h1>{t("reader.title")}</h1>
            {cardState && (
              <span className={`badge badge--${CARD_BADGE_TONE[cardState] || "none"}`}>
                {t(`reader.cardStatus.${cardState}`)}
              </span>
            )}
          </div>
          <div className="reader-head__meta">
            <strong>{user?.full_name || user?.email}</strong>
            {user?.card_no && (
              <span className="reader-head__meta-item tabular">
                <span className="reader-head__meta-label">{t("reader.meta.cardNo")}:</span>
                <span className="data-table__mono">{user.card_no}</span>
              </span>
            )}
            {user?.student_code && (
              <span className="reader-head__meta-item tabular">
                <span className="reader-head__meta-label">{t("reader.meta.studentCode")}:</span>
                <span className="data-table__mono">{user.student_code}</span>
              </span>
            )}
            {user?.card_expiry && (
              <span className="reader-head__meta-item tabular">
                <span className="reader-head__meta-label">{t("reader.meta.expiry")}:</span>
                <span>{formatShortDate(user.card_expiry)}</span>
              </span>
            )}
          </div>
        </div>
        <div className="reader-head__actions">
          <Link className="btn" to="/doi-mat-khau">
            {t("auth.changePw.title")}
          </Link>
        </div>
      </header>

      {cardNotice && (
        <div className={`form-alert ${cardNotice.alertClass}`.trim()} role="status">
          <StatusAlertIcon />
          <div className="form-alert__body">
            <strong>{t(cardNotice.titleKey)}</strong>
            <p>{t(cardNotice.bodyKey)}</p>
          </div>
        </div>
      )}

      <div
        className={`reader-tabs__wrap${tabScrollCue.left ? " has-more-left" : ""}${tabScrollCue.right ? " has-more-right" : ""}`}
      >
        <div ref={tabsNavRef} className="reader-tabs__nav" role="tablist" aria-label={t("reader.title")}>
          {READER_TABS.map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`reader-tab-${tab}`}
              aria-selected={activeTab === tab}
              aria-controls={`reader-panel-${tab}`}
              className={activeTab === tab ? "reader-tabs__btn is-active" : "reader-tabs__btn"}
              onClick={() => selectTab(tab)}
            >
              {t(TAB_LABEL_KEYS[tab])}
            </button>
          ))}
        </div>
      </div>

      <div
        id={`reader-panel-${activeTab}`}
        role="tabpanel"
        aria-labelledby={`reader-tab-${activeTab}`}
        className="reader-tabs__panel"
      >
        {viewState.status === "loading" && <Loading rows={3} />}
        {viewState.status === "error" && (
          <ErrorState title={t("reader.err.title")} message={viewState.message} onRetry={() => setAttempt((n) => n + 1)} />
        )}

        {viewState.status === "ready" && activeTab === "loans" && (
          <ReaderLoansTab items={items} user={user} token={token} busyKey={busyKey} runAction={runAction} t={t} />
        )}

        {viewState.status === "ready" && activeTab === "history" && (
          <ReaderHistoryTab
            data={viewState.data}
            statusFilter={historyState.status}
            page={historyState.page}
            onFilterChange={(nextStatus) => updateHistoryParams({ status: nextStatus, page: 1 })}
            onPageChange={(nextPage) => updateHistoryParams({ status: historyState.status, page: nextPage })}
          />
        )}

        {viewState.status === "ready" && activeTab === "holds" && (
          <ReaderHoldsTab
            items={items}
            token={token}
            busyKey={busyKey}
            askConfirm={askConfirm}
            runAction={runAction}
            t={t}
          />
        )}

        {viewState.status === "ready" && activeTab === "fines" && (
          <ReaderFinesTab items={items} totalDebt={totalDebt} payments={payments} t={t} />
        )}

        {viewState.status === "ready" && activeTab === "bookmarks" && (
          <ReaderBookmarksTab items={items} token={token} busyKey={busyKey} runAction={runAction} t={t} />
        )}

        {viewState.status === "ready" && activeTab === "requests" && (
          <ReaderRequestsTab items={items} onCreated={() => setAttempt((n) => n + 1)} />
        )}

        {viewState.status === "ready" && activeTab === "notifications" && (
          <ReaderNotificationsTab
            items={items}
            unreadCount={unreadCount}
            token={token}
            busyKey={busyKey}
            runAction={runAction}
            t={t}
          />
        )}
      </div>

      <ConfirmDialog
        open={Boolean(confirmConfig)}
        title={confirmConfig?.title || ""}
        message={confirmConfig?.message}
        confirmLabel={confirmConfig?.confirmLabel}
        cancelLabel={confirmConfig?.cancelLabel}
        tone={confirmConfig?.tone}
        busy={Boolean(busyKey)}
        onConfirm={acceptConfirm}
        onCancel={closeConfirm}
      />
    </div>
  );
}
