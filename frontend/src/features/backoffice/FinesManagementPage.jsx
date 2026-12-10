import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  FINE_STATUS_OPTIONS,
  collectFinePayment,
  fetchFinesList,
  refundFine,
  validateFinePayment,
  validateWaiveReason,
  waiveFine,
} from "./opsAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

// M7: Fines & payments management (partial/full payments, refund, Admin-only waive with reason).
export default function FinesManagementPage() {
  const { user, token } = useAuth();
  const { notify } = useToast();
  const isAdmin = user?.role === "admin";

  const [filters, setFilters] = useState({ status: "unpaid", q: "" });
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selectedFine, setSelectedFine] = useState(null);
  const [payForm, setPayForm] = useState({ amount: "", method: "cash", receipt_no: "" });
  const [waiveReason, setWaiveReason] = useState("");
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchFinesList(filters, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh sách phiếu phạt không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [filters, token, attempt]);

  function openPayPanel(fine) {
    const remaining = fine.remaining_amount ?? Math.max(0, (fine.amount || 0) - (fine.paid_amount || 0));
    setSelectedFine({ ...fine, remaining });
    setPayForm({ amount: String(remaining), method: "cash", receipt_no: "" });
    setWaiveReason("");
  }

  async function handleCollect(event) {
    event.preventDefault();
    if (!selectedFine || busyKey) return;
    const err = validateFinePayment({ amount: payForm.amount, remaining: selectedFine.remaining });
    if (err) {
      notify({ kind: "error", title: "Số tiền không hợp lệ", message: err });
      return;
    }
    setBusyKey("pay");
    try {
      await collectFinePayment(selectedFine.id, payForm, token);
      notify({ kind: "success", title: "Đã ghi nhận thu tiền phạt", message: formatVnd(Number(payForm.amount)) });
      setSelectedFine(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Thu tiền thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleWaive() {
    if (!selectedFine || !isAdmin || busyKey) return;
    const err = validateWaiveReason(waiveReason);
    if (err) {
      notify({ kind: "error", title: "Thiếu lý do miễn phạt", message: err });
      return;
    }
    setBusyKey("waive");
    try {
      await waiveFine(selectedFine.id, waiveReason, token);
      notify({ kind: "success", title: "Đã miễn phiếu phạt", message: waiveReason });
      setSelectedFine(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Miễn phạt thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleRefund(fine) {
    if (busyKey) return;
    setBusyKey(`refund:${fine.id}`);
    try {
      await refundFine(fine.id, token);
      notify({ kind: "success", title: "Đã hoàn tiền phiếu phạt", message: `${fine.reader_name} · ${formatVnd(fine.amount)}` });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Hoàn tiền thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Phiếu phạt &amp; thu tiền (M7)</h1>
          <p>Hỗ trợ thu nhiều đợt (unpaid → partial → paid), hoàn tiền khi tìm thấy sách mất và miễn phạt (Admin).</p>
        </div>
      </div>

      {selectedFine && (
        <div className="bo-form-panel">
          <div className="bo-page-head">
            <div>
              <h2>Thu tiền phiếu #{selectedFine.id} — {selectedFine.reader_name}</h2>
              <p>Còn nợ: <strong>{formatVnd(selectedFine.remaining)}</strong> · Loại: {selectedFine.type}</p>
            </div>
            <button type="button" className="desk-sm-btn" onClick={() => setSelectedFine(null)}>
              Đóng
            </button>
          </div>

          <form className="bo-form-grid" onSubmit={handleCollect}>
            <label className="report-field">
              Số tiền thu (VNĐ)
              <input
                type="number"
                min="1"
                max={selectedFine.remaining}
                value={payForm.amount}
                onChange={(e) => setPayForm((f) => ({ ...f, amount: e.target.value }))}
              />
            </label>
            <label className="report-field">
              Hình thức
              <select
                value={payForm.method}
                onChange={(e) => setPayForm((f) => ({ ...f, method: e.target.value }))}
              >
                <option value="cash">Tiền mặt</option>
                <option value="transfer">Chuyển khoản</option>
              </select>
            </label>
            <label className="report-field">
              Số biên lai (tuỳ chọn)
              <input
                type="text"
                value={payForm.receipt_no}
                onChange={(e) => setPayForm((f) => ({ ...f, receipt_no: e.target.value }))}
              />
            </label>
            <div className="bo-form-actions">
              <button type="submit" className="btn btn--primary" disabled={busyKey === "pay"}>
                {busyKey === "pay" ? "Đang thu..." : "Xác nhận thu tiền"}
              </button>
            </div>
          </form>

          {isAdmin && (
            <div className="bo-form-actions bo-subblock">
              <input
                type="text"
                placeholder="Lý do miễn phạt (bắt buộc với Admin)..."
                value={waiveReason}
                onChange={(e) => setWaiveReason(e.target.value)}
              />
              <button type="button" className="desk-sm-btn" disabled={busyKey === "waive"} onClick={handleWaive}>
                Miễn phạt (Admin)
              </button>
            </div>
          )}
        </div>
      )}

      <div className="report-filters">
        <label className="report-field">
          Trạng thái phiếu
          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            {FINE_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="report-field">
          Tìm bạn đọc / mã thẻ
          <input
            type="search"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải danh sách phiếu phạt..." />}
      {state.status === "error" && (
        <ErrorState
          title="Không tải được danh sách phiếu phạt"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Không có phiếu phạt nào" message="Không có phiếu phạt khớp trạng thái đang lọc." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Bạn đọc</th>
                <th>Loại phí / Ngày lập</th>
                <th className="num">Tổng phạt</th>
                <th className="num">Còn nợ</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((f) => {
                const rem = f.remaining_amount ?? Math.max(0, (f.amount || 0) - (f.paid_amount || 0));
                return (
                  <tr key={f.id}>
                    <td>
                      <strong>{f.reader_name}</strong>
                      <div className="num">{f.card_no || f.student_code}</div>
                    </td>
                    <td>
                      {f.type} · <span className="num">{formatShortDate(f.created_at) || "—"}</span>
                    </td>
                    <td className="num">{formatVnd(f.amount)}</td>
                    <td className="num"><strong>{formatVnd(rem)}</strong></td>
                    <td><span className="bo-pill">{f.status}</span></td>
                    <td className="bo-actions-cell">
                      {(f.status === "unpaid" || f.status === "partial") && (
                        <button type="button" className="desk-sm-btn" onClick={() => openPayPanel(f)}>
                          Thu tiền{isAdmin ? " / Miễn" : ""}
                        </button>
                      )}
                      {f.status === "paid" && f.type === "lost" && (
                        <button
                          type="button"
                          className="desk-sm-btn"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleRefund(f)}
                        >
                          Hoàn tiền (tìm thấy sách)
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
