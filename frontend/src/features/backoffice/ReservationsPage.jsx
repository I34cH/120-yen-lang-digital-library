import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  RESERVATION_STATUS_LABELS,
  RESERVATION_STATUS_OPTIONS,
  actOnReservation,
  fetchReservationsQueue,
} from "./opsAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

// M6: Reservation pickup queue (fulfill, expire -> next in queue, cancel).
export default function ReservationsPage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [status, setStatus] = useState("ready");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReservationsQueue({ status, q: debouncedQuery }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh sách giữ chỗ không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [status, debouncedQuery, token, attempt]);

  async function handleAction(item, action, label) {
    if (busyKey) return;
    setBusyKey(`${action}:${item.id}`);
    try {
      await actOnReservation(item.id, action, token);
      notify({ kind: "success", title: label, message: `${item.reader_name} · ${item.title}` });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: `${label} thất bại`, message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Giữ chỗ chờ lấy</h1>
          <p>Quản lý bản sao đang giữ trên kệ, xác nhận giao sách hoặc chuyển bản cho người kế tiếp khi quá hạn.</p>
        </div>
      </div>

      <div className="report-filters">
        <label className="report-field">
          Trạng thái giữ chỗ
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {RESERVATION_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="report-field">
          Tìm bạn đọc / tên tài liệu
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải hàng chờ giữ chỗ..." />}
      {state.status === "error" && (
        <ErrorState
          title="Không tải được danh sách giữ chỗ"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Không có lượt giữ chỗ nào" message="Hiện không có yêu cầu giữ chỗ khớp bộ lọc." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Bạn đọc</th>
                <th>Tài liệu &amp; Mã vạch giữ</th>
                <th>Trạng thái</th>
                <th>Ngày đặt / Hạn lấy</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => (
                <tr key={item.id}>
                  <td>
                    <strong>{item.reader_name}</strong>
                    <div className="num">{item.card_no || item.student_code}</div>
                  </td>
                  <td>
                    <Link to={`/tai-lieu/${item.title_id}`}><strong>{item.title}</strong></Link>
                    <div className="num">Mã vạch: {item.copy_barcode || "Chưa gán"}</div>
                  </td>
                  <td>
                    <span className={`bo-pill ${item.status === "ready" ? "bo-pill--ok" : item.status === "expired" ? "bo-pill--danger" : "bo-pill--warn"}`}>
                      {RESERVATION_STATUS_LABELS[item.status] || item.status}
                    </span>
                  </td>
                  <td className="num">
                    {formatShortDate(item.created_at) || "—"} / <strong>{formatShortDate(item.hold_expires_at) || "—"}</strong>
                  </td>
                  <td className="bo-actions-cell">
                    {item.status === "ready" && (
                      <>
                        <button
                          type="button"
                          className="desk-sm-btn"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleAction(item, "fulfill", "Đã xác nhận giao sách giữ chỗ")}
                        >
                          Giao sách
                        </button>
                        <button
                          type="button"
                          className="desk-sm-btn"
                          disabled={Boolean(busyKey)}
                          onClick={() => handleAction(item, "expire", "Đã đánh dấu hết hạn & chuyển người kế")}
                        >
                          Hết hạn lấy
                        </button>
                      </>
                    )}
                    {(item.status === "waiting" || item.status === "ready") && (
                      <button
                        type="button"
                        className="desk-sm-btn"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleAction(item, "cancel", "Đã huỷ lượt giữ chỗ")}
                      >
                        Huỷ
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
