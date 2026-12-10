import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  READER_STATUS_META,
  READER_STATUS_OPTIONS,
  approveReader,
  createDeskReader,
  fetchReaders,
  performCardAction,
  validateCreateReaderForm,
} from "./readersAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

const EMPTY_FORM = {
  student_code: "",
  full_name: "",
  email: "",
  reader_type: "student",
  faculty: "",
  card_expiry: "",
};

// M2: Reader & card lifecycle management (approve, create at desk, renew, lock/unlock, reissue, clearance).
export default function ReadersManagementPage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [filters, setFilters] = useState({ q: "", status: "", faculty: "" });
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReaders(filters, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh sách bạn đọc không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [filters, token, attempt]);

  async function handleCreate(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateCreateReaderForm(form);
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setBusyKey("create");
    try {
      const created = await createDeskReader(form, token);
      notify({
        kind: "success",
        title: "Đã tạo thẻ bạn đọc tại quầy",
        message: created?.temp_password
          ? `Mật khẩu tạm (buộc đổi khi đăng nhập): ${created.temp_password}`
          : `Mã thẻ: ${created?.card_no || form.student_code}`,
      });
      setForm(EMPTY_FORM);
      setShowCreate(false);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Không thể tạo bạn đọc", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function runAction(reader, action, label, body = {}) {
    const key = `${action}:${reader.id}`;
    if (busyKey) return;
    setBusyKey(key);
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
          <h1>Quản lý bạn đọc &amp; thẻ (M2)</h1>
          <p>Duyệt đăng ký chờ kích hoạt, tạo thẻ tại quầy, gia hạn, khoá/mở, cấp lại thẻ và xác nhận hoàn tất nghĩa vụ.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? "Đóng biểu mẫu" : "+ Tạo bạn đọc tại quầy"}
        </button>
      </div>

      {showCreate && (
        <form className="bo-form-panel" onSubmit={handleCreate} noValidate>
          <h2>Tạo hồ sơ bạn đọc &amp; cấp mật khẩu tạm tại quầy</h2>
          <div className="bo-form-grid">
            <label className="report-field">
              Mã SV / Cán bộ *
              <input
                type="text"
                value={form.student_code}
                onChange={(e) => setForm((f) => ({ ...f, student_code: e.target.value }))}
              />
              {formErrors.student_code && <small className="auth-field__err">{formErrors.student_code}</small>}
            </label>
            <label className="report-field">
              Họ và tên *
              <input
                type="text"
                value={form.full_name}
                onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))}
              />
              {formErrors.full_name && <small className="auth-field__err">{formErrors.full_name}</small>}
            </label>
            <label className="report-field">
              Email *
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              />
              {formErrors.email && <small className="auth-field__err">{formErrors.email}</small>}
            </label>
            <label className="report-field">
              Loại bạn đọc
              <select
                value={form.reader_type}
                onChange={(e) => setForm((f) => ({ ...f, reader_type: e.target.value }))}
              >
                <option value="student">Sinh viên</option>
                <option value="lecturer">Giảng viên / Cán bộ</option>
                <option value="postgrad">Học viên cao học / NCS</option>
              </select>
            </label>
            <label className="report-field">
              Khoa / Đơn vị
              <input
                type="text"
                value={form.faculty}
                onChange={(e) => setForm((f) => ({ ...f, faculty: e.target.value }))}
              />
            </label>
            <label className="report-field">
              Hạn thẻ *
              <input
                type="date"
                value={form.card_expiry}
                onChange={(e) => setForm((f) => ({ ...f, card_expiry: e.target.value }))}
              />
              {formErrors.card_expiry && <small className="auth-field__err">{formErrors.card_expiry}</small>}
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "create"}>
              {busyKey === "create" ? "Đang tạo..." : "Lưu & cấp mật khẩu tạm"}
            </button>
          </div>
        </form>
      )}

      <div className="report-filters">
        <label className="report-field">
          Tìm mã thẻ / mã SV / họ tên
          <input
            type="search"
            placeholder="VD: 23001522 hoặc Nguyễn..."
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </label>
        <label className="report-field">
          Trạng thái thẻ
          <select
            value={filters.status}
            onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
          >
            {READER_STATUS_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </label>
        <label className="report-field">
          Khoa / Đơn vị
          <input
            type="text"
            placeholder="Lọc theo khoa..."
            value={filters.faculty}
            onChange={(e) => setFilters((f) => ({ ...f, faculty: e.target.value }))}
          />
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải danh sách bạn đọc..." />}
      {state.status === "error" && (
        <ErrorState
          title="Không tải được danh sách bạn đọc"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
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
                    <td className="num">
                      <strong>{r.card_no || "—"}</strong>
                      <div>{r.student_code}</div>
                    </td>
                    <td>
                      <strong>{r.full_name}</strong>
                      <div>{r.faculty_name || r.email}</div>
                    </td>
                    <td>
                      <span className={`bo-pill${meta.tone ? ` bo-pill--${meta.tone}` : ""}`}>{meta.label}</span>
                    </td>
                    <td className="num">{formatShortDate(r.card_expiry) || "—"}</td>
                    <td className="num">{r.active_loans_count ?? 0}</td>
                    <td className="num">{formatVnd(r.total_debt ?? 0)}</td>
                    <td className="bo-actions-cell">
                      {r.status === "pending" && (
                        <button
                          type="button"
                          className="desk-sm-btn"
                          disabled={Boolean(busyKey)}
                          onClick={() => runAction(r, "approve", "Đã duyệt thẻ bạn đọc")}
                        >
                          Duyệt thẻ
                        </button>
                      )}
                      {r.status === "active" && (
                        <>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() => runAction(r, "renew-card", "Đã gia hạn thẻ thêm 1 năm", { extend_months: 12 })}
                          >
                            Gia hạn +1 năm
                          </button>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() => runAction(r, "lock", "Đã khoá thẻ", { reason: "Khoá bởi thủ thư tại quầy" })}
                          >
                            Khoá thẻ
                          </button>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() => runAction(r, "reissue-card", "Đã cấp lại mã thẻ mới", { charge_fee: true })}
                          >
                            Cấp lại thẻ
                          </button>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() => runAction(r, "close", "Đã xác nhận hoàn tất nghĩa vụ & đóng thẻ")}
                          >
                            Hoàn tất nghĩa vụ
                          </button>
                        </>
                      )}
                      {r.status === "locked" && (
                        <button
                          type="button"
                          className="desk-sm-btn"
                          disabled={Boolean(busyKey)}
                          onClick={() => runAction(r, "unlock", "Đã mở khoá thẻ")}
                        >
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
    </section>
  );
}
