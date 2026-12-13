import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { getAllowedFineActions, toFriendlyErrorMessage } from "./lifecycleRules.js";
import {
  collectFinePayment,
  fetchFinesList,
  refundFine,
  validateFinePayment,
  validateWaiveReason,
  waiveFine,
} from "./opsAdminApi.js";
import "./backofficePages.css";

const FINE_STATUS_KEY = {
  unpaid: "ops.fines.statusUnpaid",
  partial: "ops.fines.statusPartial",
  paid: "ops.fines.statusPaid",
  waived: "ops.fines.statusWaived",
  refunded: "ops.fines.statusRefunded",
};

const FINE_STATUS_TONE = {
  unpaid: "danger",
  partial: "warn",
  paid: "ok",
  waived: "info",
  refunded: "",
};

const FINE_TYPE_KEY = {
  late: "ops.fines.typeLate",
  damaged: "ops.fines.typeDamaged",
  lost: "ops.fines.typeLost",
  card_fee: "ops.fines.typeCardFee",
};

// M7: Fines & payments management following spec Section 5.4 lifecycle.
export default function FinesManagementPage() {
  const { user, token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const isAdmin = user?.role === "admin";
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [status, setStatus] = useState("unpaid");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selectedFine, setSelectedFine] = useState(null);
  const [payForm, setPayForm] = useState({ amount: "", method: "cash", receipt_no: "" });
  const [waiveReason, setWaiveReason] = useState("");
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchFinesList({ status, q: debouncedQuery }, token, { signal: controller.signal })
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

  function openPayPanel(fine) {
    const remaining = fine.remaining_amount ?? Math.max(0, (fine.amount || 0) - (fine.paid_amount || 0));
    setSelectedFine({ ...fine, remaining });
    setPayForm({ amount: String(remaining), method: "cash", receipt_no: "" });
    setWaiveReason("");
  }

  async function handleCollect(event) {
    event.preventDefault();
    if (!selectedFine || busyKey) return;
    const err = validateFinePayment({ amount: payForm.amount, remaining: selectedFine.remaining });
    if (err) {
      notify({ kind: "error", title: t("ops.fines.collectBtn"), message: err });
      return;
    }
    setBusyKey("pay");
    try {
      await collectFinePayment(selectedFine.id, payForm, token);
      notify({ kind: "success", title: t("ops.fines.collectedToast"), message: formatVnd(Number(payForm.amount)) });
      setSelectedFine(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.fines.collectBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleWaive() {
    if (!selectedFine || !isAdmin || busyKey) return;
    const err = validateWaiveReason(waiveReason);
    if (err) {
      notify({ kind: "error", title: t("ops.fines.waiveBtn"), message: err });
      return;
    }
    setBusyKey("waive");
    try {
      await waiveFine(selectedFine.id, waiveReason, token);
      notify({ kind: "success", title: t("ops.fines.waivedToast"), message: waiveReason.trim() });
      setSelectedFine(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.fines.waiveBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleRefund(fine) {
    if (busyKey) return;
    setBusyKey(`refund:${fine.id}`);
    try {
      await refundFine(fine.id, token);
      notify({
        kind: "success",
        title: t("ops.fines.refundedToast"),
        message: `${fine.reader_name} · ${formatVnd(fine.amount)}`,
      });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.fines.refundBtn"),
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
          <h1>{t("ops.fines.title")}</h1>
          <p>{t("ops.fines.subtitle")}</p>
        </div>
        <button type="button" className="btn" onClick={() => window.print()}>
          {t("ops.fines.printReceipt")}
        </button>
      </div>

      {selectedFine && (
        <div className="bo-form-panel">
          <div className="bo-form-panel__head">
            <div>
              <h2>{t("ops.fines.panelHeading", { id: selectedFine.id, name: selectedFine.reader_name })}</h2>
              <p className="bo-form-panel__meta tabular">
                {t("ops.fines.panelRemaining", {
                  amount: formatVnd(selectedFine.remaining),
                  type: FINE_TYPE_KEY[selectedFine.type] ? t(FINE_TYPE_KEY[selectedFine.type]) : selectedFine.type,
                })}
              </p>
            </div>
            <button type="button" className="bo-btn-sm" onClick={() => setSelectedFine(null)}>
              {t("ops.common.close")}
            </button>
          </div>

          <form onSubmit={handleCollect}>
            <div className="bo-form-grid">
              <label className="bo-field">
                <span>{t("ops.fines.fieldAmount")}</span>
                <input
                  name="amount"
                  type="number"
                  min="1"
                  max={selectedFine.remaining}
                  className="tabular"
                  value={payForm.amount}
                  onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
                />
              </label>
              <label className="bo-field">
                <span>{t("ops.fines.fieldMethod")}</span>
                <select
                  name="method"
                  value={payForm.method}
                  onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
                >
                  <option value="cash">{t("ops.desk.methodCash")}</option>
                  <option value="transfer">{t("ops.desk.methodTransfer")}</option>
                </select>
              </label>
              <label className="bo-field">
                <span>{t("ops.fines.fieldReceipt")}</span>
                <input
                  name="receipt_no"
                  type="text"
                  className="bo-mono"
                  value={payForm.receipt_no}
                  onChange={(e) => setPayForm((f) => ({ ...f, receipt_no: e.target.value }))}
                />
              </label>
            </div>
            <div className="bo-form-actions bo-subblock">
              <button type="submit" className="btn btn--primary" disabled={busyKey === "pay"}>
                {busyKey === "pay" ? t("ops.fines.collecting") : t("ops.fines.confirmCollect")}
              </button>
            </div>
          </form>

          {isAdmin && (
            <div className="bo-subblock bo-banner bo-banner--warn">
              <div className="bo-banner__controls">
                <input
                  type="text"
                  placeholder={t("ops.fines.waivePlaceholder")}
                  value={waiveReason}
                  onChange={(e) => setWaiveReason(e.target.value)}
                  style={{ flex: "1 1 240px" }}
                />
                <button
                  type="button"
                  className="bo-btn-sm bo-btn-sm--danger"
                  disabled={busyKey === "waive"}
                  onClick={() => {
                    const err = validateWaiveReason(waiveReason);
                    if (err) {
                      notify({ kind: "error", title: t("ops.fines.waiveBtn"), message: err });
                      return;
                    }
                    askConfirm({
                      title: t("ops.fines.waiveConfirmTitle", { id: selectedFine.id }),
                      message: t("ops.fines.waiveConfirmMsg", { reason: waiveReason.trim() }),
                      confirmLabel: t("ops.fines.waiveConfirmBtn"),
                      tone: "danger",
                      run: handleWaive,
                    });
                  }}
                >
                  {t("ops.fines.waiveBtn")}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field">
            <span>{t("ops.fines.statusLabel")}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="unpaid">{t("ops.fines.statusUnpaid")}</option>
              <option value="partial">{t("ops.fines.statusPartial")}</option>
              <option value="paid">{t("ops.fines.statusPaid")}</option>
              <option value="waived">{t("ops.fines.statusWaived")}</option>
              <option value="refunded">{t("ops.fines.statusRefunded")}</option>
              <option value="">{t("ops.fines.statusAll")}</option>
            </select>
          </label>
          <label className="bo-field bo-field--wide">
            <span>{t("ops.fines.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("ops.fines.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.fines.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("ops.fines.emptyTitle")} hint={t("ops.fines.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.fines.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.fines.colReader")}</th>
                <th>{t("ops.fines.colTypeDate")}</th>
                <th className="num">{t("ops.fines.colAmount")}</th>
                <th className="num">{t("ops.fines.colRemaining")}</th>
                <th>{t("ops.common.status")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((f) => {
                const rem = f.remaining_amount ?? Math.max(0, (f.amount || 0) - (f.paid_amount || 0));
                const allowed = getAllowedFineActions(f, { isAdmin });
                const tone = FINE_STATUS_TONE[f.status] || "";
                return (
                  <tr key={f.id}>
                    <td data-label={t("ops.fines.colReader")}>
                      <strong>{f.reader_name}</strong>
                      <div className="bo-cell-sub bo-mono">{f.card_no || f.student_code}</div>
                    </td>
                    <td data-label={t("ops.fines.colTypeDate")}>
                      <div>{FINE_TYPE_KEY[f.type] ? t(FINE_TYPE_KEY[f.type]) : f.type}</div>
                      <div className="bo-cell-sub tabular">{formatShortDate(f.created_at) || t("ops.common.emptyDash")}</div>
                    </td>
                    <td data-label={t("ops.fines.colAmount")} className="num">
                      {formatVnd(f.amount)}
                    </td>
                    <td data-label={t("ops.fines.colRemaining")} className="num">
                      <strong>{formatVnd(rem)}</strong>
                    </td>
                    <td data-label={t("ops.common.status")}>
                      <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                        {FINE_STATUS_KEY[f.status] ? t(FINE_STATUS_KEY[f.status]) : f.status}
                      </span>
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        {allowed.includes("collect") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            onClick={() => openPayPanel(f)}
                          >
                            {isAdmin ? t("ops.fines.collectOrWaive") : t("ops.fines.collectBtn")}
                          </button>
                        )}
                        {allowed.includes("refund") && (
                          <button
                            type="button"
                            className="bo-btn-sm"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: t("ops.fines.refundConfirmTitle", { id: f.id }),
                                message: t("ops.fines.refundConfirmMsg", {
                                  amount: formatVnd(f.amount),
                                  name: f.reader_name,
                                }),
                                confirmLabel: t("ops.fines.refundConfirmBtn"),
                                tone: "default",
                                run: () => handleRefund(f),
                              })
                            }
                          >
                            {t("ops.fines.refundBtn")}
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
