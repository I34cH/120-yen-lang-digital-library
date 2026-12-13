import { useState } from "react";
import { useSearchParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { toFriendlyErrorMessage } from "../backoffice/lifecycleRules.js";
import ReaderEligibilityPanel from "./ReaderEligibilityPanel.jsx";
import ReturnDeskPanel from "./ReturnDeskPanel.jsx";
import {
  addBarcodeToQueue,
  checkoutLoans,
  classifyMutationError,
  evaluateEligibility,
  lookupReaderByCard,
  recordFinePayment,
  renewLoanItem,
  reportLostCopy,
} from "./borrowingApi.js";
import "../backoffice/backofficePages.css";
import "./borrowing.css";

// Single-screen Circulation Desk (spec section 9):
// Mode L1 (Checkout + active loans/fines) & Mode L2 (Return + fine/hold assignment).
export default function CirculationDeskPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();
  const [searchParams, setSearchParams] = useSearchParams();
  const mode = searchParams.get("mode") === "return" ? "return" : "checkout";

  const [cardQuery, setCardQuery] = useState("");
  const [readerState, setReaderState] = useState({ status: "idle" });
  const [barcodeInput, setBarcodeInput] = useState("");
  const [barcodes, setBarcodes] = useState([]);
  const [loanType, setLoanType] = useState("home");
  const [submitting, setSubmitting] = useState(false);
  const [busyAction, setBusyAction] = useState("");
  const [checkoutError, setCheckoutError] = useState(null);

  function switchMode(nextMode) {
    const next = new URLSearchParams(searchParams);
    if (nextMode === "checkout") next.delete("mode");
    else next.set("mode", nextMode);
    setSearchParams(next, { replace: true });
  }

  async function loadReader(cardNo) {
    const clean = String(cardNo || "").trim();
    if (!clean) return;
    setReaderState({ status: "loading" });
    setCheckoutError(null);
    try {
      const data = await lookupReaderByCard(clean, token);
      setReaderState({ status: "ready", reader: data });
    } catch (error) {
      setReaderState({
        status: "error",
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    }
  }

  function handleLookupSubmit(event) {
    event.preventDefault();
    loadReader(cardQuery);
  }

  function handleAddBarcode(event) {
    event.preventDefault();
    const { nextQueue, status } = addBarcodeToQueue(barcodes, barcodeInput);
    if (status === "duplicate") {
      notify({
        kind: "warning",
        title: t("ops.desk.dupBarcodeTitle"),
        message: t("ops.desk.dupBarcodeMsg", { code: barcodeInput.trim() }),
      });
    } else if (status === "added") {
      setBarcodes(nextQueue);
      setCheckoutError(null);
    }
    setBarcodeInput("");
  }

  async function handleCheckout() {
    if (submitting || readerState.status !== "ready" || barcodes.length === 0) return;
    setSubmitting(true);
    setCheckoutError(null);
    try {
      const res = await checkoutLoans(
        { card_no: readerState.reader.card_no, barcodes, loan_type: loanType },
        token
      );
      notify({
        kind: "success",
        title: t("ops.desk.checkoutSuccess", { id: res?.loan_id || "" }),
        message: t("ops.desk.checkoutSuccessMsg", { count: barcodes.length }),
      });
      setBarcodes([]);
      await loadReader(readerState.reader.card_no);
    } catch (error) {
      const parsed = classifyMutationError(error);
      const displayError = {
        isConflict: parsed.isConflict,
        title: parsed.isConflict ? t("ops.desk.conflictTitle") : parsed.title,
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      };
      setCheckoutError(displayError);
      notify({ kind: "error", title: displayError.title, message: displayError.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function runReaderAction(actionKey, fn, successTitle) {
    if (busyAction || readerState.status !== "ready") return;
    setBusyAction(actionKey);
    try {
      await fn();
      notify({ kind: "success", title: successTitle });
      await loadReader(readerState.reader.card_no);
    } catch (error) {
      const parsed = classifyMutationError(error);
      notify({
        kind: "error",
        title: parsed.isConflict ? t("ops.desk.conflictTitle") : parsed.title,
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyAction("");
    }
  }

  const reader = readerState.status === "ready" ? readerState.reader : null;
  const eligibility = evaluateEligibility(reader);

  return (
    <section className="desk-page">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.desk.title")}</h1>
          <p>{t("ops.desk.subtitle")}</p>
        </div>

        <div className="desk-mode-tabs" role="tablist" aria-label={t("ops.desk.title")}>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "checkout"}
            className={mode === "checkout" ? "desk-mode-btn is-active" : "desk-mode-btn"}
            onClick={() => switchMode("checkout")}
          >
            {t("ops.desk.tabCheckout")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === "return"}
            className={mode === "return" ? "desk-mode-btn is-active" : "desk-mode-btn"}
            onClick={() => switchMode("return")}
          >
            {t("ops.desk.tabReturn")}
          </button>
        </div>
      </div>

      {mode === "return" ? (
        <ReturnDeskPanel />
      ) : (
        <div className="desk-grid">
          <div className="desk-card">
            <h2>{t("ops.desk.stepCard")}</h2>
            <form className="desk-inline-form" onSubmit={handleLookupSubmit}>
              <label className="visually-hidden" htmlFor="desk-card-no">
                {t("ops.desk.cardLabel")}
              </label>
              <input
                id="desk-card-no"
                name="card_no"
                type="text"
                className="tabular"
                value={cardQuery}
                onChange={(e) => setCardQuery(e.target.value)}
                placeholder={t("ops.desk.cardPlaceholder")}
              />
              <button type="submit" className="btn btn--primary" disabled={!cardQuery.trim()}>
                {t("ops.desk.checkCard")}
              </button>
            </form>

            {readerState.status === "loading" && <Loading rows={2} />}
            {readerState.status === "error" && (
              <ErrorState
                title={t("ops.desk.readerLoadErr")}
                message={readerState.message}
                onRetry={() => loadReader(cardQuery)}
              />
            )}
            {reader && (
              <ReaderEligibilityPanel
                reader={reader}
                busyAction={busyAction}
                onRenew={(id) =>
                  runReaderAction(`renew-${id}`, () => renewLoanItem(id, token), t("ops.desk.renewed"))
                }
                onReportLost={(item) =>
                  askConfirm({
                    title: t("ops.desk.reportLostTitle"),
                    message: t("ops.desk.reportLostMsg", { barcode: item.barcode || `#${item.id}` }),
                    confirmLabel: t("ops.desk.reportLostBtn"),
                    tone: "danger",
                    run: () =>
                      runReaderAction(
                        `lost-${item.id}`,
                        () => reportLostCopy(item.id, token),
                        t("ops.desk.reportedLost")
                      ),
                  })
                }
                onCollectFine={(id, amount, method) =>
                  runReaderAction(
                    `fine-${id}`,
                    () => recordFinePayment(id, { amount, method }, token),
                    t("ops.desk.fineCollected")
                  )
                }
              />
            )}
          </div>

          <div className="desk-card">
            <h2>{t("ops.desk.stepCheckout")}</h2>
            <p className="desk-card__lead">{t("ops.desk.checkoutHint")}</p>

            {checkoutError && (
              <div
                className={
                  checkoutError.isConflict ? "form-alert form-alert--conflict" : "form-alert form-alert--error"
                }
                role="alert"
              >
                <strong>{checkoutError.title}</strong>
                <p>{checkoutError.message}</p>
              </div>
            )}

            <form className="desk-inline-form" onSubmit={handleAddBarcode}>
              <label className="visually-hidden" htmlFor="desk-barcode">
                {t("ops.desk.barcodeLabel")}
              </label>
              <input
                id="desk-barcode"
                name="barcode"
                type="text"
                className="tabular"
                value={barcodeInput}
                onChange={(e) => setBarcodeInput(e.target.value)}
                placeholder={t("ops.desk.barcodePlaceholder")}
              />
              <button type="submit" className="btn" disabled={!barcodeInput.trim()}>
                {t("ops.desk.addBarcode")}
              </button>
            </form>

            <div className="bo-field">
              <label htmlFor="desk-loan-type">{t("ops.desk.loanTypeLabel")}</label>
              <select
                id="desk-loan-type"
                name="loan_type"
                value={loanType}
                onChange={(e) => setLoanType(e.target.value)}
              >
                <option value="home">{t("ops.desk.loanTypeHome")}</option>
                <option value="in_library">{t("ops.desk.loanTypeInLibrary")}</option>
              </select>
            </div>

            {barcodes.length === 0 ? (
              <p className="bo-muted-note">{t("ops.desk.queueEmpty")}</p>
            ) : (
              <ul className="barcode-queue">
                {barcodes.map((code) => (
                  <li key={code} className="tabular">
                    <span className="bo-mono">{code}</span>
                    <button
                      type="button"
                      className="bo-btn-sm bo-btn-sm--danger"
                      onClick={() => setBarcodes(barcodes.filter((item) => item !== code))}
                    >
                      {t("ops.desk.remove")}
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <button
              type="button"
              className="btn btn--primary"
              disabled={submitting || !reader || !eligibility.eligible || barcodes.length === 0}
              onClick={handleCheckout}
            >
              {submitting
                ? t("ops.desk.submittingCheckout")
                : t("ops.desk.confirmCheckout", { count: barcodes.length })}
            </button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel || t("ops.common.confirm")}
        cancelLabel={t("ops.common.cancel")}
        tone={pending?.tone}
        busy={Boolean(busyAction)}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </section>
  );
}
