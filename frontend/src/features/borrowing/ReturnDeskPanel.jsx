import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { toFriendlyErrorMessage } from "../backoffice/lifecycleRules.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { classifyMutationError, formatVnd, returnCopy } from "./borrowingApi.js";

// Flow L2: Return copy at desk, compute late/damage fine, and assign hold queue if waiting.
export default function ReturnDeskPanel() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [barcode, setBarcode] = useState("");
  const [condition, setCondition] = useState("normal");
  const [submitting, setSubmitting] = useState(false);
  const [errorBox, setErrorBox] = useState(null);
  const [receipt, setReceipt] = useState(null);

  async function handleReturn(event) {
    event.preventDefault();
    if (submitting || !barcode.trim()) return;

    setSubmitting(true);
    setErrorBox(null);
    try {
      const data = await returnCopy({ barcode, condition }, token);
      setReceipt(data);
      setBarcode("");
      notify({
        kind: "success",
        title: t("ops.desk.returnSuccess"),
        message: data?.title ? `${data.barcode} — ${data.title}` : barcode.trim(),
      });
    } catch (error) {
      const parsed = classifyMutationError(error);
      const displayError = {
        isConflict: parsed.isConflict,
        title: parsed.isConflict ? t("ops.desk.conflictTitle") : parsed.title,
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      };
      setErrorBox(displayError);
      notify({ kind: "error", title: displayError.title, message: displayError.message });
    } finally {
      setSubmitting(false);
    }
  }

  function statusTone(status) {
    if (status === "available") return "bo-pill--ok";
    if (status === "on_hold") return "bo-pill--info";
    if (status === "in_repair") return "bo-pill--warn";
    return "bo-pill--danger";
  }

  return (
    <div className="desk-panel">
      <div className="desk-card">
        <h2>{t("ops.desk.returnHeading")}</h2>
        <p className="desk-card__lead">{t("ops.desk.returnLead")}</p>

        {errorBox && (
          <div
            className={errorBox.isConflict ? "form-alert form-alert--conflict" : "form-alert"}
            role="alert"
          >
            <strong>{errorBox.title}</strong>
            <p>{errorBox.message}</p>
          </div>
        )}

        <form className="desk-return-form" onSubmit={handleReturn}>
          <div className="bo-field">
            <label htmlFor="return-barcode">{t("ops.desk.barcodeLabel")}</label>
            <input
              id="return-barcode"
              name="barcode"
              type="text"
              className="tabular"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder={t("ops.desk.barcodePlaceholder")}
              required
            />
          </div>

          <div className="bo-field">
            <label htmlFor="return-condition">{t("ops.desk.returnCondition")}</label>
            <select
              id="return-condition"
              name="condition"
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
            >
              <option value="normal">{t("ops.desk.condNormal")}</option>
              <option value="light_damage">{t("ops.desk.condLight")}</option>
              <option value="heavy_damage">{t("ops.desk.condHeavy")}</option>
            </select>
          </div>

          <button type="submit" className="btn btn--primary" disabled={submitting || !barcode.trim()}>
            {submitting ? t("ops.desk.submittingReturn") : t("ops.desk.confirmReturn")}
          </button>
        </form>
      </div>

      {receipt && (
        <div className="desk-card desk-card--receipt" role="status">
          <h2>{t("ops.desk.receiptHeading")}</h2>
          <dl className="desk-receipt-dl">
            <div className="desk-receipt-dl__row">
              <dt>{t("ops.desk.receiptCopy")}</dt>
              <dd className="bo-mono">{receipt.barcode}</dd>
            </div>
            {receipt.title && (
              <div className="desk-receipt-dl__row">
                <dt>{t("ops.desk.colTitle")}</dt>
                <dd>{receipt.title}</dd>
              </div>
            )}
            <div className="desk-receipt-dl__row">
              <dt>{t("ops.desk.receiptTime")}</dt>
              <dd className="tabular">
                {formatShortDate(receipt.returned_at) || t("ops.desk.receiptJustNow")}
              </dd>
            </div>
            <div className="desk-receipt-dl__row">
              <dt>{t("ops.desk.receiptLateFine")}</dt>
              <dd className="tabular">
                {t("ops.desk.receiptDays", { days: receipt.days_late ?? 0 })} ·{" "}
                <strong>{formatVnd(receipt.fine_amount)}</strong>
              </dd>
            </div>
            <div className="desk-receipt-dl__row">
              <dt>{t("ops.desk.receiptNextStatus")}</dt>
              <dd>
                <span className={`bo-pill ${statusTone(receipt.next_copy_status || "available")}`}>
                  {t(`ops.catalog.copyStatus.${receipt.next_copy_status || "available"}`)}
                </span>
                {receipt.hold_assigned && (
                  <div className="bo-cell-sub">{t("ops.desk.receiptHoldAssigned")}</div>
                )}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
