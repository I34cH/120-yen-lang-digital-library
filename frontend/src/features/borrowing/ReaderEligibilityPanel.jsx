import { useState } from "react";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { PAYMENT_METHODS, evaluateEligibility, formatVnd } from "./borrowingApi.js";

export default function ReaderEligibilityPanel({
  reader,
  busyAction,
  onRenew,
  onReportLost,
  onCollectFine,
}) {
  const [paymentMethod, setPaymentMethod] = useState("cash");
  const eligibility = evaluateEligibility(reader);
  const activeLoans = reader.active_loans || [];
  const unpaidFines = reader.unpaid_fines || [];

  return (
    <div className="desk-reader">
      <div className="desk-reader__header">
        <div>
          <h2 className="desk-reader__name">{reader.full_name}</h2>
          <p className="desk-reader__meta tabular">
            Mã thẻ: <strong>{reader.card_no}</strong>
            {reader.reader_type && ` · ${reader.reader_type}`}
            {reader.faculty_name && ` · ${reader.faculty_name}`}
            {reader.card_expiry && ` · Hạn thẻ: ${formatShortDate(reader.card_expiry)}`}
          </p>
        </div>
        <span className={`badge badge--${eligibility.eligible ? "available" : "unavailable"}`}>
          {eligibility.eligible ? "Đủ điều kiện mượn" : "Chưa đủ điều kiện"}
        </span>
      </div>

      <dl className="desk-kpis">
        <div>
          <dt>Đang mượn / Hạn mức</dt>
          <dd className="tabular">
            {reader.active_loans_count ?? activeLoans.length} / {reader.max_items ?? "—"}
          </dd>
        </div>
        <div>
          <dt>Quá hạn</dt>
          <dd className="tabular">{reader.overdue_count ?? 0}</dd>
        </div>
        <div>
          <dt>Dư nợ phạt</dt>
          <dd className="tabular">{formatVnd(reader.debt_total)}</dd>
        </div>
      </dl>

      {!eligibility.eligible && (
        <div className="form-alert form-alert--error" role="alert">
          <strong>Lý do chặn mượn mới:</strong>
          <ul className="desk-reasons">
            {eligibility.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="desk-section">
        <h3>Tài liệu đang mượn ({activeLoans.length})</h3>
        {activeLoans.length === 0 ? (
          <p className="detail-empty">Bạn đọc hiện không giữ bản sách nào.</p>
        ) : (
          <table className="cern-table">
            <thead>
              <tr>
                <th>Mã vạch</th>
                <th>Nhan đề</th>
                <th>Hạn trả</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {activeLoans.map((item) => (
                <tr key={item.id}>
                  <td data-label="Mã vạch" className="cern-table__mono tabular">
                    {item.barcode}
                  </td>
                  <td data-label="Nhan đề" className="cern-table__break">
                    {item.title}
                  </td>
                  <td data-label="Hạn trả" className="tabular">
                    {formatShortDate(item.due_at) || "—"}
                  </td>
                  <td data-label="Thao tác">
                    <div className="desk-row-actions">
                      <button
                        type="button"
                        className="btn desk-sm-btn"
                        disabled={busyAction === `renew-${item.id}`}
                        onClick={() => onRenew(item.id)}
                      >
                        Gia hạn
                      </button>
                      <button
                        type="button"
                        className="btn desk-sm-btn"
                        disabled={busyAction === `lost-${item.id}`}
                        onClick={() => onReportLost(item.id)}
                      >
                        Báo mất
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {unpaidFines.length > 0 && (
        <div className="desk-section">
          <div className="desk-section__bar">
            <h3>Phiếu phạt chưa tất toán ({unpaidFines.length})</h3>
            <label className="desk-inline-select">
              <span>Hình thức thu</span>
              <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                {PAYMENT_METHODS.map((m) => (
                  <option key={m.value} value={m.value}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <table className="cern-table">
            <thead>
              <tr>
                <th>Mã phiếu</th>
                <th>Loại phí</th>
                <th>Còn nợ</th>
                <th>Thu tiền</th>
              </tr>
            </thead>
            <tbody>
              {unpaidFines.map((fine) => (
                <tr key={fine.id}>
                  <td data-label="Mã phiếu" className="cern-table__mono tabular">
                    #{fine.id}
                  </td>
                  <td data-label="Loại phí">{fine.type}</td>
                  <td data-label="Còn nợ" className="tabular">
                    {formatVnd(fine.remaining_amount ?? fine.amount)}
                  </td>
                  <td data-label="Thu tiền">
                    <button
                      type="button"
                      className="btn btn--primary desk-sm-btn"
                      disabled={busyAction === `fine-${fine.id}`}
                      onClick={() => onCollectFine(fine.id, fine.remaining_amount ?? fine.amount, paymentMethod)}
                    >
                      Thu đủ
                    </button>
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
