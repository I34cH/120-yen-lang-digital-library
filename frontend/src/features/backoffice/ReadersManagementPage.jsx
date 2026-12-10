import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import CreateReaderForm from "./CreateReaderForm.jsx";
import {
  READER_STATUS_META,
  READER_STATUS_OPTIONS,
  approveReader,
  fetchReaders,
  performCardAction,
} from "./readersAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

export default function ReadersManagementPage() {
  const { token } = useAuth();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [faculty, setFaculty] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const debouncedFaculty = useDebouncedValue(faculty, 300);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReaders({ q: debouncedQuery, status, faculty: debouncedFaculty }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh sách bạn đọc không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [debouncedQuery, status, debouncedFaculty, token, attempt]);

  async function runAction(reader, action, label, body = {}) {
    if (busyKey) return;
    setBusyKey(`${action}:${reader.id}`);
    try {
      if (action === "approve") {
        await approveReader(reader.id, { reader_type: reader.reader_type || "student" }, token);
      } else {
        await performCardAction(reader.id, action, body, token);
      }
      notify({ kind: "success", title: label, message: `${reader.full_name} (${reader.card_no || reader.student_code})` });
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
          <h1>Quản lý bạn đọc &amp; thẻ</h1>
          <p>Duyệt đăng ký chờ kích hoạt, tạo thẻ tại quầy, gia hạn, khoá/mở, cấp lại thẻ và xác nhận ra trường.</p>
        </div>
        <div className="bo-actions-cell">
          <button type="button" className="btn" onClick={() => window.print()}>
            In chứng từ
          </button>
          <button type="button" className="btn btn--primary" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? "Đóng biểu mẫu" : "+ Tạo bạn đọc tại quầy"}
          </button>
        </div>
      </div>

      {showCreate && (
        <CreateReaderForm
          onCreated={() => {
            setShowCreate(false);
            setAttempt((n) => n + 1);
          }}
        />
      )}

      <div className="report-filters">
        <label className="report-field">
          Tìm mã thẻ / mã SV / họ tên
          <input type="search" placeholder="VD: 23001522 hoặc Nguyễn..." value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="report-field">
          Trạng thái thẻ
          <select value={status} onChange={(e) => setStatus(e.target.value)}>
            {READER_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="report-field">
          Khoa / Đơn vị
          <input type="text" placeholder="Lọc theo khoa..." value={faculty} onChange={(e) => setFaculty(e.target.value)} />
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải danh sách bạn đọc..." />}
      {state.status === "error" && (
        <ErrorState title="Không tải được danh sách bạn đọc" message={state.message} retryLabel="Thử lại" onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Không có bạn đọc phù hợp" message="Thử điều chỉnh bộ lọc hoặc tạo thẻ mới tại quầy." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Mã thẻ / SV</th>
                <th>Họ tên &amp; Khoa</th>
                <th>Trạng thái</th>
                <th>Hạn thẻ</th>
                <th className="num">Đang mượn</th>
                <th className="num">Tổng nợ</th>
                <th>Thao tác thẻ</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((r) => {
                const meta = READER_STATUS_META[r.status] || { label: r.status, tone: "" };
                return (
                  <tr key={r.id}>
                    <td className="num"><strong>{r.card_no || "—"}</strong><div>{r.student_code}</div></td>
                    <td><strong>{r.full_name}</strong><div>{r.faculty_name || r.email}</div></td>
                    <td><span className={`bo-pill${meta.tone ? ` bo-pill--${meta.tone}` : ""}`}>{meta.label}</span></td>
                    <td className="num">{formatShortDate(r.card_expiry) || "—"}</td>
                    <td className="num">{r.active_loans_count ?? 0}</td>
                    <td className="num">{formatVnd(r.total_debt ?? 0)}</td>
                    <td className="bo-actions-cell">
                      {r.status === "pending" && (
                        <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => runAction(r, "approve", "Đã duyệt thẻ bạn đọc")}>
                          Duyệt thẻ
                        </button>
                      )}
                      {r.status === "active" && (
                        <>
                          <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => runAction(r, "renew-card", "Đã gia hạn thẻ thêm 1 năm", { extend_months: 12 })}>
                            Gia hạn +1 năm
                          </button>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: `Khoá thẻ bạn đọc ${r.full_name}?`,
                                message: "Các lượt giữ chỗ đang mở của bạn đọc sẽ bị huỷ khi thẻ bị khoá.",
                                confirmLabel: "Xác nhận khoá thẻ",
                                tone: "danger",
                                run: () => runAction(r, "lock", "Đã khoá thẻ", { reason: "Khoá bởi thủ thư tại quầy" }),
                              })
                            }
                          >
                            Khoá thẻ
                          </button>
                          <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => runAction(r, "reissue-card", "Đã cấp lại mã thẻ mới", { charge_fee: true })}>
                            Cấp lại thẻ
                          </button>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: `Xác nhận hoàn tất nghĩa vụ & đóng thẻ ${r.full_name}?`,
                                message: "Hệ thống chỉ đóng thẻ khi không còn sách đang mượn và không còn dư nợ phạt.",
                                confirmLabel: "Đóng thẻ ra trường",
                                tone: "danger",
                                run: () => runAction(r, "close", "Đã xác nhận hoàn tất nghĩa vụ & đóng thẻ"),
                              })
                            }
                          >
                            Hoàn tất nghĩa vụ
                          </button>
                        </>
                      )}
                      {r.status === "locked" && (
                        <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => runAction(r, "unlock", "Đã mở khoá thẻ")}>
                          Mở khoá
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

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel}
        tone={pending?.tone}
        busy={Boolean(busyKey)}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </section>
  );
}
