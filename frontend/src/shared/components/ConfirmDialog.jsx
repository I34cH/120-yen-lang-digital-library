import { useEffect, useRef } from "react";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import "./productUi.css";

// Native HTML5 <dialog> confirmation modal with built-in Esc handling and focus trapping.
export default function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  tone = "default",
  busy = false,
  onConfirm,
  onCancel,
}) {
  const { t } = useLanguage();
  const resolvedConfirm = confirmLabel || t("ops.common.confirm");
  const resolvedCancel = cancelLabel || t("ops.common.cancel");
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  function handleBackdropClick(event) {
    if (event.target === ref.current && !busy) {
      onCancel?.();
    }
  }

  return (
    <dialog
      ref={ref}
      className={`cern-dialog${tone === "danger" ? " cern-dialog--danger" : ""}`}
      aria-labelledby="cern-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel?.();
      }}
      onClick={handleBackdropClick}
    >
      <div className="cern-dialog__inner">
        <h2 id="cern-dialog-title" className="cern-dialog__title">{title}</h2>
        {message && <p className="cern-dialog__body">{message}</p>}
        <div className="cern-dialog__actions">
          <button type="button" className="btn" disabled={busy} onClick={onCancel}>
            {resolvedCancel}
          </button>
          <button
            type="button"
            className={`btn ${tone === "danger" ? "cern-dialog__danger-btn" : "btn--primary"}`}
            disabled={busy}
            onClick={onConfirm}
          >
            {busy ? t("state.processing") : resolvedConfirm}
          </button>
        </div>
      </div>
    </dialog>
  );
}
