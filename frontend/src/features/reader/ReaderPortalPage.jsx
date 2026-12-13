import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { getReaderCardState } from "../auth/authApi.js";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import ReaderHistoryTab from "./ReaderHistoryTab.jsx";
import ReaderRequestsTab from "./ReaderRequestsTab.jsx";
import {
  READER_TABS,
  cancelOwnReservation,
  classifyReaderError,
  evaluateRenewEligibility,
  fetchReaderTabData,
  formatDayMonth,
  getFineStatusMeta,
  getFineTypeKey,
  getHoldStatusMeta,
  getNotificationTypeKey,
  isLoanOverdue,
  markAllNotificationsRead,
  markNotificationRead,
  readHistoryState,
  readReaderTab,
  removeBookmark,
  renewOwnLoan,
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

  const [state, setState] = useState({ status: "loading" });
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
    setState({ status: "loading" });
    fetchReaderTabData(activeTab, token, {
      signal: controller.signal,
      historyParams: activeTab === "history" ? historyState : undefined,
    })
      .then((data) => setState({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({ status: "error", message: t(classifyReaderError(error, "load")) });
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

  const items = Array.isArray(state.data?.items) ? state.data.items : [];
  const payments = Array.isArray(state.data?.payments) ? state.data.payments : [];
  const unreadCount = activeTab === "notifications" ? items.filter((item) => !item.is_read).length : 0;
  const totalDebt = Number(state.data?.total_debt || 0);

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
        {state.status === "loading" && <Loading rows={3} />}
        {state.status === "error" && (
          <ErrorState title={t("reader.err.title")} message={state.message} onRetry={() => setAttempt((n) => n + 1)} />
        )}

        {state.status === "ready" && activeTab === "loans" && (
          items.length === 0 ? (
            <EmptyState title={t("reader.loans.activeEmptyTitle")} hint={t("reader.loans.activeEmptyHint")}>
              <Link className="btn btn--primary" to="/tra-cuu">
                {t("reader.loans.browseCatalog")}
              </Link>
            </EmptyState>
          ) : (
            <>
              <div className="reader-table-wrap reader-desktop-table">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t("reader.col.title")}</th>
                      <th>{t("detail.copies.barcode")}</th>
                      <th>{t("detail.copies.circulation")}</th>
                      <th>{t("reader.loans.borrowedAt")}</th>
                      <th>{t("detail.copies.dueAt")}</th>
                      <th>{t("detail.copies.status")}</th>
                      <th>{t("reader.col.action")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((row) => {
                      const overdue = isLoanOverdue(row);
                      const renewState = evaluateRenewEligibility(row, user);
                      const isInLibrary = row.loan_type === "in_library";
                      return (
                        <tr key={row.id}>
                          <td data-label={t("reader.col.title")}>
                            <div className="reader-cell-title">
                              {row.title_id ? (
                                <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                              ) : (
                                <span>{row.title}</span>
                              )}
                              {Number.isFinite(Number(row.renewal_count)) && Number(row.renewal_count) > 0 && (
                                <span className="reader-cell-sub tabular">
                                  {t("reader.loans.renewals")}: {row.renewal_count}
                                  {Number.isFinite(Number(row.max_renewals)) ? `/${row.max_renewals}` : ""}
                                </span>
                              )}
                            </div>
                          </td>
                          <td data-label={t("detail.copies.barcode")} className="data-table__mono tabular reader-nowrap">
                            {row.barcode || "—"}
                          </td>
                          <td data-label={t("detail.copies.circulation")} className="reader-nowrap">
                            {t(isInLibrary ? "reader.loans.typeInLibrary" : "reader.loans.typeHome")}
                          </td>
                          <td data-label={t("reader.loans.borrowedAt")} className="tabular reader-nowrap">
                            {formatShortDate(row.borrowed_at) || "—"}
                          </td>
                          <td data-label={t("detail.copies.dueAt")} className="tabular reader-nowrap">
                            {formatShortDate(row.due_at) || "—"}
                          </td>
                          <td data-label={t("detail.copies.status")}>
                            <span className={`badge badge--${overdue ? "unavailable" : "out"}`}>
                              {t(overdue ? "reader.loans.statusOverdue" : "reader.loans.statusBorrowed")}
                            </span>
                          </td>
                          <td data-label={t("reader.col.action")}>
                            {renewState.allowed ? (
                              <button
                                type="button"
                                className="btn reader-sm-btn"
                                disabled={busyKey === `renew-${row.id}`}
                                onClick={() =>
                                  runAction(
                                    `renew-${row.id}`,
                                    () => renewOwnLoan(row.id, token),
                                    t("reader.loans.renewed"),
                                    "renew"
                                  )
                                }
                              >
                                {t("reader.loans.renew")}
                              </button>
                            ) : renewState.reasonKey ? (
                              <span className="reader-action-hint">{t(renewState.reasonKey)}</span>
                            ) : (
                              "—"
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <ul className="reader-mobile-cards" aria-label={t("reader.tab.activeLoans")}>
                {items.map((row) => {
                  const overdue = isLoanOverdue(row);
                  const renewState = evaluateRenewEligibility(row, user);
                  const isInLibrary = row.loan_type === "in_library";
                  const borrowedShort = formatDayMonth(row.borrowed_at);
                  const dueShort = formatDayMonth(row.due_at);
                  const dateSpan = [
                    borrowedShort ? t("reader.card.borrowedShort", { date: borrowedShort }) : "",
                    dueShort ? t("reader.card.dueShort", { date: dueShort }) : "",
                  ]
                    .filter(Boolean)
                    .join(" → ");

                  return (
                    <li key={row.id} className="reader-card">
                      <div className="reader-card__top">
                        <div className="reader-card__heading">
                          {row.title_id ? (
                            <Link className="reader-card__title" to={`/tai-lieu/${row.title_id}`}>
                              {row.title}
                            </Link>
                          ) : (
                            <span className="reader-card__title">{row.title}</span>
                          )}
                          {row.call_number && <span className="reader-card__call tabular">{row.call_number}</span>}
                        </div>
                        <span className={`badge badge--${overdue ? "unavailable" : "out"}`}>
                          {t(overdue ? "reader.loans.statusOverdue" : "reader.loans.statusBorrowed")}
                        </span>
                      </div>

                      <p className="reader-card__meta">
                        {row.barcode && <span className="reader-card__barcode">{row.barcode}</span>}
                        {row.barcode && dateSpan && <span className="reader-card__sep" aria-hidden="true">·</span>}
                        {dateSpan && <span>{dateSpan}</span>}
                        {isInLibrary && (
                          <>
                            <span className="reader-card__sep" aria-hidden="true">·</span>
                            <span>{t("reader.loans.typeInLibrary")}</span>
                          </>
                        )}
                        {Number.isFinite(Number(row.renewal_count)) && Number(row.renewal_count) > 0 && (
                          <>
                            <span className="reader-card__sep" aria-hidden="true">·</span>
                            <span>
                              {t("reader.loans.renewals")}: {row.renewal_count}
                              {Number.isFinite(Number(row.max_renewals)) ? `/${row.max_renewals}` : ""}
                            </span>
                          </>
                        )}
                      </p>

                      {(renewState.allowed || renewState.reasonKey) && (
                        <div className="reader-card__foot">
                          {renewState.allowed ? (
                            <button
                              type="button"
                              className="btn reader-sm-btn"
                              disabled={busyKey === `renew-${row.id}`}
                              onClick={() =>
                                runAction(
                                  `renew-${row.id}`,
                                  () => renewOwnLoan(row.id, token),
                                  t("reader.loans.renewed"),
                                  "renew"
                                )
                              }
                            >
                              {t("reader.loans.renew")}
                            </button>
                          ) : (
                            <span className="reader-action-hint">{t(renewState.reasonKey)}</span>
                          )}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )
        )}

        {state.status === "ready" && activeTab === "history" && (
          <ReaderHistoryTab
            data={state.data}
            statusFilter={historyState.status}
            page={historyState.page}
            onFilterChange={(nextStatus) => updateHistoryParams({ status: nextStatus, page: 1 })}
            onPageChange={(nextPage) => updateHistoryParams({ status: historyState.status, page: nextPage })}
          />
        )}

        {state.status === "ready" && activeTab === "holds" && (
          items.length === 0 ? (
            <EmptyState title={t("reader.holds.emptyTitle")} hint={t("reader.holds.emptyHint")}>
              <Link className="btn btn--primary" to="/tra-cuu">
                {t("reader.loans.browseCatalog")}
              </Link>
            </EmptyState>
          ) : (
            <div className="reader-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("reader.col.title")}</th>
                    <th>{t("reader.holds.requestedAt")}</th>
                    <th>{t("detail.copies.status")}</th>
                    <th>{t("reader.holds.pickupUntil")}</th>
                    <th>{t("reader.col.action")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => {
                    const statusMeta = getHoldStatusMeta(row.status);
                    const canCancel = row.status === "waiting" || row.status === "ready";
                    return (
                      <tr key={row.id}>
                        <td data-label={t("reader.col.title")}>
                          <div className="reader-cell-title">
                            {row.title_id ? (
                              <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                            ) : (
                              <span>{row.title}</span>
                            )}
                          </div>
                        </td>
                        <td data-label={t("reader.holds.requestedAt")} className="tabular">
                          {formatShortDate(row.requested_at) || "—"}
                        </td>
                        <td data-label={t("detail.copies.status")}>
                          <span className={`badge badge--${statusMeta.tone}`}>{t(statusMeta.labelKey)}</span>
                        </td>
                        <td data-label={t("reader.holds.pickupUntil")} className="tabular">
                          {formatShortDate(row.expires_at) || "—"}
                        </td>
                        <td data-label={t("reader.col.action")}>
                          {canCancel ? (
                            <button
                              type="button"
                              className="btn reader-sm-btn"
                              disabled={busyKey === `hold-${row.id}`}
                              onClick={() =>
                                askConfirm({
                                  title: t("reader.holds.confirmTitle"),
                                  message: t("reader.holds.confirmBody", { title: row.title || "" }),
                                  confirmLabel: t("reader.holds.confirmAction"),
                                  cancelLabel: t("reader.holds.cancelAction"),
                                  tone: "danger",
                                  run: () =>
                                    runAction(
                                      `hold-${row.id}`,
                                      () => cancelOwnReservation(row.id, token),
                                      t("reader.holds.cancelled")
                                    ),
                                })
                              }
                            >
                              {t("reader.holds.cancel")}
                            </button>
                          ) : (
                            "—"
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )
        )}

        {state.status === "ready" && activeTab === "fines" && (
          <div className="reader-stack">
            <div className={`reader-debt-bar${totalDebt > 0 ? " reader-debt-bar--owed" : ""}`}>
              <div>
                <div className="reader-debt-bar__label">{t("reader.fines.totalDebt")}</div>
                <div className="reader-debt-bar__amount">{formatVnd(totalDebt)}</div>
              </div>
              <p className="reader-debt-bar__note">{t("reader.fines.deskNote")}</p>
            </div>

            {items.length === 0 ? (
              <EmptyState title={t("reader.fines.emptyTitle")} hint={t("reader.fines.emptyHint")} />
            ) : (
              <div className="reader-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t("reader.fines.type")}</th>
                      <th>{t("reader.fines.createdAt")}</th>
                      <th className="reader-num">{t("reader.fines.amount")}</th>
                      <th className="reader-num">{t("reader.fines.paid")}</th>
                      <th className="reader-num">{t("reader.fines.remaining")}</th>
                      <th>{t("detail.copies.status")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((row) => {
                      const statusMeta = getFineStatusMeta(row.status);
                      const amount = Number(row.amount || 0);
                      const paid = Number.isFinite(Number(row.paid_amount))
                        ? Number(row.paid_amount)
                        : row.status === "paid"
                          ? amount
                          : 0;
                      const remaining = Number.isFinite(Number(row.remaining_amount))
                        ? Number(row.remaining_amount)
                        : row.status === "waived" || row.status === "refunded"
                          ? 0
                          : Math.max(0, amount - paid);
                      return (
                        <tr key={row.id}>
                          <td data-label={t("reader.fines.type")}>
                            <div className="reader-cell-title">
                              <span>{t(getFineTypeKey(row.type))}</span>
                              {row.title && <span className="reader-cell-sub">{row.title}</span>}
                              {row.waive_reason && <span className="reader-cell-sub">{row.waive_reason}</span>}
                            </div>
                          </td>
                          <td data-label={t("reader.fines.createdAt")} className="tabular">
                            {formatShortDate(row.created_at) || "—"}
                          </td>
                          <td data-label={t("reader.fines.amount")} className="reader-num">
                            {formatVnd(amount)}
                          </td>
                          <td data-label={t("reader.fines.paid")} className="reader-num">
                            {formatVnd(paid)}
                          </td>
                          <td data-label={t("reader.fines.remaining")} className="reader-num">
                            {formatVnd(remaining)}
                          </td>
                          <td data-label={t("detail.copies.status")}>
                            <span className={`badge badge--${statusMeta.tone}`}>{t(statusMeta.labelKey)}</span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {payments.length > 0 && (
              <div className="reader-subsection">
                <h2 className="reader-subsection__title">{t("reader.fines.paymentsTitle")}</h2>
                <div className="reader-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("reader.fines.paidAt")}</th>
                        <th>{t("reader.fines.receiptNo")}</th>
                        <th>{t("reader.fines.method")}</th>
                        <th>{t("detail.copies.status")}</th>
                        <th className="reader-num">{t("reader.fines.amount")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((pay) => (
                        <tr key={pay.id}>
                          <td data-label={t("reader.fines.paidAt")} className="tabular">
                            {formatShortDate(pay.paid_at) || "—"}
                          </td>
                          <td data-label={t("reader.fines.receiptNo")} className="data-table__mono tabular">
                            {pay.receipt_no || "—"}
                          </td>
                          <td data-label={t("reader.fines.method")}>
                            {t(pay.method === "transfer" ? "reader.fines.methodTransfer" : "reader.fines.methodCash")}
                          </td>
                          <td data-label={t("detail.copies.status")}>
                            <span className={`badge badge--${pay.kind === "refund" ? "reference" : "available"}`}>
                              {t(pay.kind === "refund" ? "reader.fines.kindRefund" : "reader.fines.kindPayment")}
                            </span>
                          </td>
                          <td data-label={t("reader.fines.amount")} className="reader-num">
                            {formatVnd(pay.amount)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {state.status === "ready" && activeTab === "bookmarks" && (
          items.length === 0 ? (
            <EmptyState title={t("reader.bookmarks.emptyTitle")} hint={t("reader.bookmarks.emptyHint")}>
              <Link className="btn btn--primary" to="/tra-cuu">
                {t("reader.loans.browseCatalog")}
              </Link>
            </EmptyState>
          ) : (
            <ul className="reader-list">
              {items.map((row) => {
                const titleId = row.title_id || row.id;
                const savedDate = formatShortDate(row.created_at);
                return (
                  <li key={titleId} className="reader-list__item">
                    <div className="reader-list__content">
                      <div className="reader-list__top">
                        <Link className="reader-list__title" to={`/tai-lieu/${titleId}`}>
                          {row.title}
                        </Link>
                        {row.call_number && <span className="reader-cell-sub data-table__mono tabular">{row.call_number}</span>}
                      </div>
                      {savedDate && (
                        <span className="reader-list__date">{t("reader.bookmarks.savedAt", { date: savedDate })}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn reader-sm-btn"
                      disabled={busyKey === `bm-${titleId}`}
                      onClick={() =>
                        runAction(
                          `bm-${titleId}`,
                          () => removeBookmark(titleId, token),
                          t("reader.bookmarks.removed")
                        )
                      }
                    >
                      {t("reader.bookmarks.remove")}
                    </button>
                  </li>
                );
              })}
            </ul>
          )
        )}

        {state.status === "ready" && activeTab === "requests" && (
          <ReaderRequestsTab items={items} onCreated={() => setAttempt((n) => n + 1)} />
        )}

        {state.status === "ready" && activeTab === "notifications" && (
          items.length === 0 ? (
            <EmptyState title={t("reader.notifications.emptyTitle")} hint={t("reader.notifications.emptyHint")} />
          ) : (
            <div className="reader-stack">
              {unreadCount > 0 && (
                <div className="reader-toolbar">
                  <span className="reader-toolbar__summary tabular">
                    {t("reader.notifications.unreadCount", { count: unreadCount })}
                  </span>
                  <button
                    type="button"
                    className="btn reader-sm-btn"
                    disabled={busyKey === "noti-all"}
                    onClick={() =>
                      runAction(
                        "noti-all",
                        () => markAllNotificationsRead(token),
                        t("reader.notifications.markedAll")
                      )
                    }
                  >
                    {t("reader.notifications.markAllRead")}
                  </button>
                </div>
              )}
              <ul className="reader-list">
                {items.map((row) => {
                  const typeKey = getNotificationTypeKey(row.type);
                  const createdDate = formatShortDate(row.created_at);
                  return (
                    <li
                      key={row.id}
                      className={row.is_read ? "reader-list__item" : "reader-list__item is-unread"}
                    >
                      <div className="reader-list__content">
                        <div className="reader-list__top">
                          {typeKey && (
                            <span className={`badge badge--${row.is_read ? "none" : "reference"}`}>
                              {t(typeKey)}
                            </span>
                          )}
                          {row.title && <strong className="reader-list__title">{row.title}</strong>}
                          {createdDate && <span className="reader-list__date">{createdDate}</span>}
                        </div>
                        {row.message && <p className="reader-list__text">{row.message}</p>}
                      </div>
                      {!row.is_read && (
                        <button
                          type="button"
                          className="btn reader-sm-btn"
                          disabled={busyKey === `noti-${row.id}`}
                          onClick={() =>
                            runAction(
                              `noti-${row.id}`,
                              () => markNotificationRead(row.id, token),
                              t("reader.notifications.marked")
                            )
                          }
                        >
                          {t("reader.notifications.markRead")}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )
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
