import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { RETURN_CONDITIONS, classifyMutationError, formatVnd, returnCopy } from "./borrowingApi.js";

// Flow L2: Return copy at desk, compute late/damage fine, and assign hold queue if waiting.
export default function ReturnDeskPanel() {
  const { token } = useAuth();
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
        title: "Đã ghi nhận trả sách (L2)",
        message: data?.title ? `${data.barcode} — ${data.title}` : barcode.trim(),
      });
    } catch (error) {
      const parsed = classifyMutationError(error);
      setErrorBox(parsed);
      notify({ kind: "error", title: parsed.title, message: parsed.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="desk-panel">
      <div className="desk-card">
        <h2>Quét mã vạch trả tài liệu (Luồng L2)</h2>
        <p className="desk-card__lead">
          Hệ thống tự kiểm tra phiếu mượn đang mở, tính phạt quá hạn/hư hỏng và chuyển bản sao sang trạng thái chờ lấy nếu có hàng chờ giữ chỗ.
        </p>

        {errorBox && (
          <div className="form-alert form-alert--error" role="alert">
            <strong>{errorBox.title}</strong>
            <p>{errorBox.message}</p>
          </div>
        )}

        <form className="desk-return-form" onSubmit={handleReturn}>
          <div className="form-field">
            <label htmlFor="return-barcode">Mã vạch bản sao (Barcode)</label>
            <input
              id="return-barcode"
              type="text"
              className="tabular"
              value={barcode}
              onChange={(e) => setBarcode(e.target.value)}
              placeholder="Quét hoặc nhập mã vạch (VD: BC-000101)"
              required
            />
          </div>

          <div className="form-field">
            <label htmlFor="return-condition">Tình trạng thực tế khi nhận</label>
            <select id="return-condition" value={condition} onChange={(e) => setCondition(e.target.value)}>
              {RETURN_CONDITIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <button type="submit" className="btn btn--primary" disabled={submitting || !barcode.trim()}>
            {submitting ? "Đang ghi nhận trả…" : "Xác nhận trả sách"}
          </button>
        </form>
      </div>

      {receipt && (
        <div className="desk-card desk-card--receipt" role="status">
          <h2>Kết quả ghi nhận trả sách</h2>
          <dl className="metadata-table">
            <div className="metadata-table__row">
              <dt>Bản sao</dt>
              <dd className="cern-table__mono tabular">{receipt.barcode}</dd>
            </div>
            {receipt.title && (
              <div className="metadata-table__row">
                <dt>Nhan đề</dt>
                <dd>{receipt.title}</dd>
              </div>
            )}
            <div className="metadata-table__row">
              <dt>Thời điểm trả</dt>
              <dd className="tabular">{formatShortDate(receipt.returned_at) || "Vừa xong"}</dd>
            </div>
            <div className="metadata-table__row">
              <dt>Số ngày trễ / Phạt phát sinh</dt>
              <dd className="tabular">
                {receipt.days_late ?? 0} ngày · <strong>{formatVnd(receipt.fine_amount)}</strong>
              </dd>
            </div>
            <div className="metadata-table__row">
              <dt>Trạng thái bản sao mới</dt>
              <dd>
                <span className="badge badge--available">{receipt.next_copy_status || "available"}</span>
                {receipt.hold_assigned && " — Đã gán giữ chỗ cho người đầu hàng chờ"}
              </dd>
            </div>
          </dl>
        </div>
      )}
    </div>
  );
}
