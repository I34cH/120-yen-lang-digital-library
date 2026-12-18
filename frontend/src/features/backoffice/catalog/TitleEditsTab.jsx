import { EmptyState, Loading } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";

export default function TitleEditsTab({ edits, loadingEdits, busyKey, onUndo, t }) {
  return (
    <div>
      <h3>{t("ops.catalog.editsHeading", { count: edits.length })}</h3>
      {loadingEdits ? (
        <Loading rows={2} />
      ) : edits.length === 0 ? (
        <EmptyState title={t("ops.catalog.tabEdits")} hint={t("ops.catalog.noEdits")} />
      ) : (
        <div className="bo-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.catalog.colField")}</th>
                <th>{t("ops.catalog.colDiff")}</th>
                <th className="num">{t("ops.catalog.colEditor")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {edits.map((ed) => (
                <tr key={ed.id}>
                  <td data-label={t("ops.catalog.colField")} className="bo-mono">
                    {ed.field_name}
                  </td>
                  <td data-label={t("ops.catalog.colDiff")} className="data-table__break">
                    {ed.old_value || t("ops.catalog.emptyValue")} → {ed.new_value || t("ops.catalog.emptyValue")}
                  </td>
                  <td data-label={t("ops.catalog.colEditor")} className="num">
                    {ed.editor_name || t("ops.common.emptyDash")} ·{" "}
                    {formatShortDate(ed.edited_at || ed.created_at) || t("ops.common.emptyDash")}
                  </td>
                  <td data-label={t("ops.common.actions")}>
                    {ed.is_undone ? (
                      <span className="bo-pill">{t("ops.catalog.undoneTag")}</span>
                    ) : (
                      <button
                        type="button"
                        className="bo-btn-sm"
                        disabled={Boolean(busyKey)}
                        onClick={() => onUndo(ed.id)}
                      >
                        {t("ops.catalog.undoBtn")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
