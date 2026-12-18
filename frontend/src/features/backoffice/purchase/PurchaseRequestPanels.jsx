import { PURCHASE_SOURCE_TYPES } from "../purchaseRequestsApi.js";

export function PurchaseCreatePanel({ createForm, setCreateForm, createErrors, busyKey, onSubmit, onClose, t }) {
  return (
    <form className="bo-form-panel" onSubmit={onSubmit} noValidate>
      <div className="bo-form-panel__head">
        <h2>{t("ops.purchase.createHeading")}</h2>
        <button type="button" className="bo-btn-sm" onClick={onClose}>
          {t("ops.common.close")}
        </button>
      </div>
      <div className="bo-form-grid">
        <label className="bo-field">
          <span>{t("ops.purchase.fieldSource")}</span>
          <select
            value={createForm.source_type}
            onChange={(e) => setCreateForm((f) => ({ ...f, source_type: e.target.value }))}
          >
            <option value="">{t("ops.purchase.sourcePlaceholder")}</option>
            {PURCHASE_SOURCE_TYPES.map((src) => (
              <option key={src} value={src}>
                {t(`ops.purchase.source.${src}`)}
              </option>
            ))}
          </select>
          {createErrors.source_type && <small className="bo-field__err">{t("ops.ref.requiredErr")}</small>}
        </label>
        <label className="bo-field bo-field--wide">
          <span>{t("ops.purchase.fieldTitle")}</span>
          <input
            type="text"
            value={createForm.requested_title}
            onChange={(e) => setCreateForm((f) => ({ ...f, requested_title: e.target.value }))}
          />
          {createErrors.requested_title && <small className="bo-field__err">{t("ops.ref.requiredErr")}</small>}
        </label>
        <label className="bo-field">
          <span>{t("ops.purchase.fieldAuthor")}</span>
          <input
            type="text"
            value={createForm.requested_author}
            onChange={(e) => setCreateForm((f) => ({ ...f, requested_author: e.target.value }))}
          />
          {createErrors.requested_author && <small className="bo-field__err">{t("ops.ref.requiredErr")}</small>}
        </label>
        <label className="bo-field bo-field--wide">
          <span>{t("ops.purchase.fieldReason")}</span>
          <input
            type="text"
            value={createForm.reason}
            onChange={(e) => setCreateForm((f) => ({ ...f, reason: e.target.value }))}
          />
          {createErrors.reason && <small className="bo-field__err">{t("ops.ref.requiredErr")}</small>}
        </label>
      </div>
      <div className="bo-form-actions">
        <button type="submit" className="btn btn--primary" disabled={busyKey === "create"}>
          {busyKey === "create" ? t("ops.common.saving") : t("ops.purchase.createSubmit")}
        </button>
      </div>
    </form>
  );
}

export function PurchaseRejectPanel({ target, reason, setReason, busyKey, onSubmit, onClose, t }) {
  return (
    <form
      className="bo-form-panel"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="bo-form-panel__head">
        <h2>{t("ops.purchase.rejectHeading", { id: target.id, title: target.requested_title })}</h2>
        <button type="button" className="bo-btn-sm" onClick={onClose}>
          {t("ops.common.close")}
        </button>
      </div>
      <label className="bo-field">
        <span>{t("ops.purchase.rejectReasonLabel")}</span>
        <input type="text" value={reason} onChange={(e) => setReason(e.target.value)} required />
      </label>
      <div className="bo-form-actions">
        <button type="submit" className="btn btn--primary" disabled={Boolean(busyKey)}>
          {t("ops.purchase.actionReject")}
        </button>
      </div>
    </form>
  );
}

export function PurchaseReceivePanel({ target, linkedTitleId, setLinkedTitleId, busyKey, onSubmit, onClose, t }) {
  return (
    <form
      className="bo-form-panel"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      <div className="bo-form-panel__head">
        <h2>{t("ops.purchase.receiveHeading", { id: target.id, title: target.requested_title })}</h2>
        <button type="button" className="bo-btn-sm" onClick={onClose}>
          {t("ops.common.close")}
        </button>
      </div>
      <label className="bo-field bo-field--compact">
        <span>{t("ops.purchase.linkedTitleLabel")}</span>
        <input
          type="number"
          min="1"
          className="tabular"
          value={linkedTitleId}
          onChange={(e) => setLinkedTitleId(e.target.value)}
          required
        />
      </label>
      <div className="bo-form-actions">
        <button type="submit" className="btn btn--primary" disabled={Boolean(busyKey)}>
          {t("ops.purchase.actionReceive")}
        </button>
      </div>
    </form>
  );
}

export function PurchaseMergeBar({ selectedItems, primaryId, setPrimaryId, busyKey, onMerge, t }) {
  return (
    <form className="bo-banner" onSubmit={onMerge}>
      <strong>{t("ops.purchase.mergeBar", { count: selectedItems.length })}</strong>
      <div className="bo-banner__controls">
        <label className="desk-inline-select">
          <span>{t("ops.purchase.mergePrimary")}</span>
          <select value={primaryId} onChange={(e) => setPrimaryId(e.target.value)}>
            {selectedItems.map((item) => (
              <option key={item.id} value={String(item.id)}>
                #{item.id} — {item.requested_title}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className="bo-btn-sm bo-btn-sm--primary" disabled={busyKey === "merge"}>
          {t("ops.purchase.mergeBtn")}
        </button>
      </div>
    </form>
  );
}
