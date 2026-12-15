import { Link } from "react-router";
import { EmptyState } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { cancelOwnReservation, getHoldStatusMeta } from "../readerApi.js";

export default function ReaderHoldsTab({ items, token, busyKey, askConfirm, runAction, t }) {
  if (items.length === 0) {
    return (
      <EmptyState title={t("reader.holds.emptyTitle")} hint={t("reader.holds.emptyHint")}>
        <Link className="btn btn--primary" to="/tra-cuu">
          {t("reader.loans.browseCatalog")}
        </Link>
      </EmptyState>
    );
  }

  return (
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
  );
}
