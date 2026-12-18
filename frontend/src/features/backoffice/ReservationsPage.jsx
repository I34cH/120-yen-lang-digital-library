import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { getAllowedReservationActions, toFriendlyErrorMessage } from "./lifecycleRules.js";
import { actOnReservation, fetchReservationsQueue } from "./opsAdminApi.js";
import "./backofficePages.css";

const STATUS_LABEL_KEY = {
  ready: "ops.reservations.statusReady",
  waiting: "ops.reservations.statusWaiting",
  expired: "ops.reservations.statusExpired",
  fulfilled: "ops.reservations.statusFulfilled",
  cancelled: "ops.reservations.statusCancelled",
};

const STATUS_TONE = {
  ready: "ok",
  waiting: "warn",
  expired: "danger",
  fulfilled: "info",
  cancelled: "",
};

// M6: Reservation pickup queue following spec Section 5.3 lifecycle.
export default function ReservationsPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [status, setStatus] = useState("ready");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReservationsQueue({ status, q: debouncedQuery }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("ops.common.invalidResponse"));
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({
            status: "error",
            message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
          });
        }
      });
    return () => controller.abort();
  }, [status, debouncedQuery, token, attempt, t]);

  async function handleAction(item, action, successLabel) {
    if (busyKey) return;
    setBusyKey(`${action}:${item.id}`);
    try {
      await actOnReservation(item.id, action, token);
      notify({ kind: "success", title: successLabel, message: `${item.reader_name} · ${item.title}` });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: successLabel,
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.reservations.title")}</h1>
          <p>{t("ops.reservations.subtitle")}</p>
        </div>
      </div>

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field">
            <span>{t("ops.reservations.statusLabel")}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="ready">{t("ops.reservations.statusReady")}</option>
              <option value="waiting">{t("ops.reservations.statusWaiting")}</option>
              <option value="expired">{t("ops.reservations.statusExpired")}</option>
              <option value="fulfilled">{t("ops.reservations.statusFulfilled")}</option>
              <option value="cancelled">{t("ops.reservations.statusCancelled")}</option>
              <option value="">{t("ops.reservations.statusAll")}</option>
            </select>
          </label>
          <label className="bo-field bo-field--wide">
            <span>{t("ops.reservations.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("ops.reservations.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.reservations.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("ops.reservations.emptyTitle")} hint={t("ops.reservations.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.reservations.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.reservations.colReader")}</th>
                <th>{t("ops.reservations.colDocument")}</th>
                <th>{t("ops.common.status")}</th>
                <th className="num">{t("ops.reservations.colDates")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => {
                const allowed = getAllowedReservationActions(item.status);
                const tone = STATUS_TONE[item.status] || "";
                return (
                  <tr key={item.id}>
                    <td data-label={t("ops.reservations.colReader")}>
                      <strong>{item.reader_name}</strong>
                      <div className="bo-cell-sub bo-mono">{item.card_no || item.student_code}</div>
                    </td>
                    <td data-label={t("ops.reservations.colDocument")} className="data-table__break">
                      <Link to={`/tai-lieu/${item.title_id}`}>
                        <strong>{item.title}</strong>
                      </Link>
                      <div className="bo-cell-sub bo-mono">
                        {item.copy_barcode || t("ops.reservations.unassigned")}
                      </div>
                    </td>
                    <td data-label={t("ops.common.status")}>
                      <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                        {STATUS_LABEL_KEY[item.status] ? t(STATUS_LABEL_KEY[item.status]) : item.status}
                      </span>
                    </td>
                    <td data-label={t("ops.reservations.colDates")} className="num">
                      {formatShortDate(item.requested_at || item.created_at) || t("ops.common.emptyDash")} /{" "}
                      <strong>{formatShortDate(item.expires_at || item.hold_expires_at) || t("ops.common.emptyDash")}</strong>
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        {allowed.includes("fulfill") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleAction(item, "fulfill", t("ops.reservations.fulfilledMsg"))}
                          >
                            {t("ops.reservations.fulfill")}
                          </button>
                        )}
                        {allowed.includes("expire") && (
                          <button
                            type="button"
                            className="bo-btn-sm"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleAction(item, "expire", t("ops.reservations.expiredMsg"))}
                          >
                            {t("ops.reservations.expire")}
                          </button>
                        )}
                        {allowed.includes("cancel") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: t("ops.reservations.cancel"),
                                message: `${item.reader_name} · ${item.title}`,
                                confirmLabel: t("ops.reservations.cancel"),
                                tone: "danger",
                                run: () => handleAction(item, "cancel", t("ops.reservations.cancelledMsg")),
                              })
                            }
                          >
                            {t("ops.reservations.cancel")}
                          </button>
                        )}
                        {allowed.length === 0 && (
                          <span className="bo-muted-note">{t("ops.common.emptyDash")}</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel || t("ops.common.confirm")}
        cancelLabel={t("ops.common.cancel")}
        tone={pending?.tone}
        busy={Boolean(busyKey)}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </section>
  );
}
