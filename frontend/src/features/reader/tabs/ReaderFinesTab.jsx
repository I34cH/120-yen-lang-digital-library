import { EmptyState } from "../../../shared/components/States.jsx";
import { formatVnd } from "../../borrowing/borrowingApi.js";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { getFineStatusMeta, getFineTypeKey } from "../readerApi.js";

export default function ReaderFinesTab({ items, totalDebt, payments, t }) {
  return (
    <div className="reader-stack">
      <div className={`reader-debt-bar${totalDebt > 0 ? " reader-debt-bar--owed" : ""}`}>
        <div>
          <div className="reader-debt-bar__label">{t("reader.fines.totalDebt")}</div>
          <div className="reader-debt-bar__amount">{formatVnd(totalDebt)}</div>
        </div>
        <p className="reader-debt-bar__note">{t("reader.fines.deskNote")}</p>
      </div>

      {items.length === 0 ? (
        <EmptyState title={t("reader.fines.emptyTitle")} hint={t("reader.fines.emptyHint")} />
      ) : (
        <div className="reader-table-wrap">
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("reader.fines.type")}</th>
                <th>{t("reader.fines.createdAt")}</th>
                <th className="reader-num">{t("reader.fines.amount")}</th>
                <th className="reader-num">{t("reader.fines.paid")}</th>
                <th className="reader-num">{t("reader.fines.remaining")}</th>
                <th>{t("detail.copies.status")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((row) => {
                const statusMeta = getFineStatusMeta(row.status);
                const amount = Number(row.amount || 0);
                const paid = Number.isFinite(Number(row.paid_amount))
                  ? Number(row.paid_amount)
                  : row.status === "paid"
                    ? amount
                    : 0;
                const remaining = Number.isFinite(Number(row.remaining_amount))
                  ? Number(row.remaining_amount)
                  : row.status === "waived" || row.status === "refunded"
                    ? 0
                    : Math.max(0, amount - paid);
                return (
                  <tr key={row.id}>
                    <td data-label={t("reader.fines.type")}>
                      <div className="reader-cell-title">
                        <span>{t(getFineTypeKey(row.type))}</span>
                        {row.title && <span className="reader-cell-sub">{row.title}</span>}
                        {row.waive_reason && <span className="reader-cell-sub">{row.waive_reason}</span>}
                      </div>
                    </td>
                    <td data-label={t("reader.fines.createdAt")} className="tabular">
                      {formatShortDate(row.created_at) || "—"}
                    </td>
                    <td data-label={t("reader.fines.amount")} className="reader-num">
                      {formatVnd(amount)}
                    </td>
                    <td data-label={t("reader.fines.paid")} className="reader-num">
                      {formatVnd(paid)}
                    </td>
                    <td data-label={t("reader.fines.remaining")} className="reader-num">
                      {formatVnd(remaining)}
                    </td>
                    <td data-label={t("detail.copies.status")}>
                      <span className={`badge badge--${statusMeta.tone}`}>{t(statusMeta.labelKey)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {payments.length > 0 && (
        <div className="reader-subsection">
          <h2 className="reader-subsection__title">{t("reader.fines.paymentsTitle")}</h2>
          <div className="reader-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("reader.fines.paidAt")}</th>
                  <th>{t("reader.fines.receiptNo")}</th>
                  <th>{t("reader.fines.method")}</th>
                  <th>{t("detail.copies.status")}</th>
                  <th className="reader-num">{t("reader.fines.amount")}</th>
                </tr>
              </thead>
              <tbody>
                {payments.map((pay) => (
                  <tr key={pay.id}>
                    <td data-label={t("reader.fines.paidAt")} className="tabular">
                      {formatShortDate(pay.paid_at) || "—"}
                    </td>
                    <td data-label={t("reader.fines.receiptNo")} className="data-table__mono tabular">
                      {pay.receipt_no || "—"}
                    </td>
                    <td data-label={t("reader.fines.method")}>
                      {t(pay.method === "transfer" ? "reader.fines.methodTransfer" : "reader.fines.methodCash")}
                    </td>
                    <td data-label={t("detail.copies.status")}>
                      <span className={`badge badge--${pay.kind === "refund" ? "reference" : "available"}`}>
                        {t(pay.kind === "refund" ? "reader.fines.kindRefund" : "reader.fines.kindPayment")}
                      </span>
                    </td>
                    <td data-label={t("reader.fines.amount")} className="reader-num">
                      {formatVnd(pay.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
