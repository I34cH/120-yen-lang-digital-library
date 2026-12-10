import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import ReaderRequestsTab from "./ReaderRequestsTab.jsx";
import {
  READER_TABS,
  cancelOwnReservation,
  fetchReaderTabData,
  markNotificationRead,
  readReaderTab,
  removeBookmark,
  renewOwnLoan,
} from "./readerApi.js";
import "../borrowing/borrowing.css";
import "../catalog/documentDetail.css";
import "./reader.css";

// CERN PatronProfile equivalent (/tai-khoan):
// 6 URL-synced tabs: loans, holds, fines, bookmarks, requests, notifications.
export default function ReaderPortalPage() {
  const { t } = useLanguage();
  const { user, token, isPending } = useAuth();
  const { notify } = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = readReaderTab(searchParams);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReaderTabData(activeTab, token, { signal: controller.signal })
      .then((data) => setState({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [activeTab, token, attempt]);

  function selectTab(nextTab) {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "loans") next.delete("tab");
    else next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  }

  async function runAction(key, fn, successMsg) {
    if (busyKey) return;
    setBusyKey(key);
    try {
      await fn();
      notify({ kind: "success", title: successMsg });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: t("state.error.title"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  const items = Array.isArray(state.data?.items) ? state.data.items : [];

  return (
    <div className="wrap reader-page">
      <div className="reader-head">
        <div>
          <h1>{t("reader.title")}</h1>
          <p className="reader-head__meta">
            <strong>{user?.full_name || user?.email}</strong>
            {user?.card_no && <span className="tabular"> · {user.card_no}</span>}
          </p>
        </div>
        <Link className="btn" to="/doi-mat-khau">
          {t("auth.changePw.title")}
        </Link>
      </div>

      <div className="detail-tabs__nav" role="tablist" aria-label={t("reader.title")}>
        {READER_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            className={activeTab === tab ? "detail-tabs__btn is-active" : "detail-tabs__btn"}
            onClick={() => selectTab(tab)}
          >
            {t(`reader.tab.${tab}`)}
          </button>
        ))}
      </div>

      <div className="detail-tabs__panel">
        {state.status === "loading" && <Loading rows={3} />}
        {state.status === "error" && (
          <ErrorState title={t("state.error.title")} message={state.message} onRetry={() => setAttempt((n) => n + 1)} />
        )}

        {state.status === "ready" && activeTab === "loans" && (
          items.length === 0 ? (
            <p className="detail-empty">{t("reader.loans.empty")}</p>
          ) : (
            <table className="cern-table">
              <thead>
                <tr>
                  <th>{t("reader.col.title")}</th>
                  <th>{t("detail.copies.barcode")}</th>
                  <th>{t("detail.copies.dueAt")}</th>
                  <th>{t("detail.copies.status")}</th>
                  <th>{t("reader.col.action")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("reader.col.title")}>
                      <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                    </td>
                    <td data-label={t("detail.copies.barcode")} className="cern-table__mono tabular">
                      {row.barcode}
                    </td>
                    <td data-label={t("detail.copies.dueAt")} className="tabular">
                      {formatShortDate(row.due_at) || "—"}
                    </td>
                    <td data-label={t("detail.copies.status")}>
                      <span className={`badge badge--${row.status === "borrowed" ? "out" : "available"}`}>{row.status}</span>
                    </td>
                    <td data-label={t("reader.col.action")}>
                      {row.status === "borrowed" && (
                        <button
                          type="button"
                          className="btn desk-sm-btn"
                          disabled={isPending || busyKey === `renew-${row.id}`}
                          onClick={() => runAction(`renew-${row.id}`, () => renewOwnLoan(row.id, token), t("reader.loans.renewed"))}
                        >
                          {t("reader.loans.renew")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {state.status === "ready" && activeTab === "holds" && (
          items.length === 0 ? (
            <p className="detail-empty">{t("reader.holds.empty")}</p>
          ) : (
            <table className="cern-table">
              <thead>
                <tr>
                  <th>{t("reader.col.title")}</th>
                  <th>{t("detail.copies.status")}</th>
                  <th>{t("reader.holds.pickupUntil")}</th>
                  <th>{t("reader.col.action")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => (
                  <tr key={row.id}>
                    <td data-label={t("reader.col.title")}>
                      <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                    </td>
                    <td data-label={t("detail.copies.status")}>
                      <span className={`badge badge--${row.status === "ready" ? "available" : "out"}`}>{row.status}</span>
                    </td>
                    <td data-label={t("reader.holds.pickupUntil")} className="tabular">
                      {formatShortDate(row.expires_at) || "—"}
                    </td>
                    <td data-label={t("reader.col.action")}>
                      {(row.status === "waiting" || row.status === "ready") && (
                        <button
                          type="button"
                          className="btn desk-sm-btn"
                          disabled={busyKey === `hold-${row.id}`}
                          onClick={() =>
                            runAction(`hold-${row.id}`, () => cancelOwnReservation(row.id, token), t("reader.holds.cancelled"))
                          }
                        >
                          {t("reader.holds.cancel")}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )
        )}

        {state.status === "ready" && activeTab === "fines" && (
          <div className="reader-stack">
            <div className="form-alert">
              <strong className="tabular">
                {t("reader.fines.totalDebt")}: {formatVnd(state.data?.total_debt)}
              </strong>
              <p>{t("reader.fines.deskNote")}</p>
            </div>
            {items.length === 0 ? (
              <p className="detail-empty">{t("reader.fines.empty")}</p>
            ) : (
              <table className="cern-table">
                <thead>
                  <tr>
                    <th>{t("reader.fines.type")}</th>
                    <th>{t("reader.fines.amount")}</th>
                    <th>{t("detail.copies.status")}</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((row) => (
                    <tr key={row.id}>
                      <td data-label={t("reader.fines.type")}>{row.type}</td>
                      <td data-label={t("reader.fines.amount")} className="tabular">
                        {formatVnd(row.amount)}
                      </td>
                      <td data-label={t("detail.copies.status")}>
                        <span className={`badge badge--${row.status === "paid" ? "available" : "unavailable"}`}>{row.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {state.status === "ready" && activeTab === "bookmarks" && (
          items.length === 0 ? (
            <p className="detail-empty">{t("reader.bookmarks.empty")}</p>
          ) : (
            <ul className="reader-list">
              {items.map((row) => (
                <li key={row.title_id || row.id}>
                  <Link to={`/tai-lieu/${row.title_id || row.id}`}>{row.title}</Link>
                  <button
                    type="button"
                    className="link-btn"
                    disabled={busyKey === `bm-${row.title_id || row.id}`}
                    onClick={() =>
                      runAction(
                        `bm-${row.title_id || row.id}`,
                        () => removeBookmark(row.title_id || row.id, token),
                        t("reader.bookmarks.removed")
                      )
                    }
                  >
                    {t("reader.bookmarks.remove")}
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        {state.status === "ready" && activeTab === "requests" && (
          <ReaderRequestsTab items={items} onCreated={() => setAttempt((n) => n + 1)} />
        )}

        {state.status === "ready" && activeTab === "notifications" && (
          items.length === 0 ? (
            <p className="detail-empty">{t("reader.notifications.empty")}</p>
          ) : (
            <ul className="reader-list">
              {items.map((row) => (
                <li key={row.id} className={row.is_read ? undefined : "is-unread"}>
                  <div>
                    <strong>{row.title}</strong>
                    <p>{row.message}</p>
                  </div>
                  {!row.is_read && (
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() =>
                        runAction(`noti-${row.id}`, () => markNotificationRead(row.id, token), t("reader.notifications.marked"))
                      }
                    >
                      {t("reader.notifications.markRead")}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )
        )}
      </div>
    </div>
  );
}
