import { Loading } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { getAllowedCopyTransitions, isSystemManagedCopyStatus } from "../lifecycleRules.js";

const COPY_STATUS_TONE = {
  available: "ok",
  on_loan: "info",
  on_hold: "info",
  in_repair: "warn",
  lost: "danger",
  withdrawn: "",
};

export default function TitleCopiesTab({
  copies,
  loadingDetail,
  showAddCopies,
  setShowAddCopies,
  copiesForm,
  setCopiesForm,
  busyKey,
  onAddCopies,
  onCopyTransition,
  askConfirm,
  t,
}) {
  return (
    <div className="bo-section">
      <div className="bo-form-panel__head">
        <h3>{t("ops.catalog.copyListHeading", { count: copies.length })}</h3>
        <button
          type="button"
          className="bo-btn-sm bo-btn-sm--primary"
          onClick={() => setShowAddCopies((v) => !v)}
        >
          {showAddCopies ? t("ops.common.close") : t("ops.catalog.addCopiesBtn")}
        </button>
      </div>

      {showAddCopies && (
        <form className="bo-fieldset" onSubmit={onAddCopies}>
          <legend>{t("ops.catalog.addCopiesHeading")}</legend>
          <div className="bo-form-grid">
            <label className="bo-field bo-field--compact">
              <span>{t("ops.catalog.copyCount")}</span>
              <input
                type="number"
                min="1"
                max="100"
                className="tabular"
                value={copiesForm.count}
                onChange={(e) => setCopiesForm((f) => ({ ...f, count: e.target.value }))}
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.copyShelf")}</span>
              <input
                type="text"
                className="bo-mono"
                placeholder="B2-04"
                value={copiesForm.shelf_code}
                onChange={(e) => setCopiesForm((f) => ({ ...f, shelf_code: e.target.value }))}
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.copyCircType")}</span>
              <select
                value={copiesForm.circulation_type}
                onChange={(e) => setCopiesForm((f) => ({ ...f, circulation_type: e.target.value }))}
              >
                <option value="lend">{t("ops.catalog.circLend")}</option>
                <option value="reference">{t("ops.catalog.circReference")}</option>
              </select>
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.copySource")}</span>
              <select
                value={copiesForm.source}
                onChange={(e) => setCopiesForm((f) => ({ ...f, source: e.target.value }))}
              >
                <option value="purchase">{t("ops.catalog.sourcePurchase")}</option>
                <option value="gift">{t("ops.catalog.sourceGift")}</option>
                <option value="compensation">{t("ops.catalog.sourceComp")}</option>
              </select>
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.copyPrice")}</span>
              <input
                type="number"
                min="0"
                className="tabular"
                value={copiesForm.price}
                onChange={(e) => setCopiesForm((f) => ({ ...f, price: e.target.value }))}
              />
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "copies"}>
              {t("ops.catalog.copySubmit")}
            </button>
          </div>
        </form>
      )}

      <div>
        {loadingDetail ? (
          <Loading rows={2} />
        ) : copies.length === 0 ? (
          <p className="bo-muted-note">{t("ops.catalog.noCopies")}</p>
        ) : (
          <div className="bo-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ops.desk.colBarcode")}</th>
                  <th>{t("ops.catalog.colShelf")}</th>
                  <th>{t("ops.catalog.colCirc")}</th>
                  <th>{t("ops.common.status")}</th>
                  <th>{t("ops.catalog.colBorrowerDue")}</th>
                  <th>{t("ops.common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {copies.map((copy) => {
                  const transitions = getAllowedCopyTransitions(copy.status);
                  const sysLocked = isSystemManagedCopyStatus(copy.status);
                  const tone = COPY_STATUS_TONE[copy.status] || "";
                  return (
                    <tr key={copy.id}>
                      <td data-label={t("ops.desk.colBarcode")} className="bo-mono">
                        {copy.barcode}
                      </td>
                      <td data-label={t("ops.catalog.colShelf")} className="bo-mono">
                        {copy.shelf || copy.shelf_code || t("ops.common.emptyDash")}
                      </td>
                      <td data-label={t("ops.catalog.colCirc")}>
                        {copy.circulation_type === "reference"
                          ? t("ops.catalog.circReference")
                          : t("ops.catalog.circLend")}
                      </td>
                      <td data-label={t("ops.common.status")}>
                        <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                          {t(`ops.catalog.copyStatus.${copy.status}`)}
                        </span>
                      </td>
                      <td data-label={t("ops.catalog.colBorrowerDue")} className="tabular">
                        {copy.borrower_name ? `${copy.borrower_name} · ` : ""}
                        {formatShortDate(copy.due_at) || t("ops.common.emptyDash")}
                      </td>
                      <td data-label={t("ops.common.actions")}>
                        {sysLocked ? (
                          <span className="bo-muted-note">{t("ops.catalog.systemLocked")}</span>
                        ) : transitions.length === 0 ? (
                          <span className="bo-muted-note">{t("ops.catalog.terminalState")}</span>
                        ) : (
                          <div className="bo-actions-cell">
                            {transitions.map((nextStatus) => (
                              <button
                                key={nextStatus}
                                type="button"
                                className={`bo-btn-sm${nextStatus === "withdrawn" || nextStatus === "lost" ? " bo-btn-sm--danger" : ""}`}
                                disabled={Boolean(busyKey)}
                                onClick={() => {
                                  if (nextStatus === "withdrawn") {
                                    askConfirm({
                                      title: t("ops.catalog.copyWithdrawnConfirm", { barcode: copy.barcode }),
                                      message: t("ops.catalog.copyWithdrawnMsg"),
                                      confirmLabel: t("ops.catalog.copyAction.withdrawn"),
                                      tone: "danger",
                                      run: () => onCopyTransition(copy, nextStatus),
                                    });
                                  } else {
                                    onCopyTransition(copy, nextStatus);
                                  }
                                }}
                              >
                                {t(`ops.catalog.copyAction.${nextStatus}`)}
                              </button>
                            ))}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
