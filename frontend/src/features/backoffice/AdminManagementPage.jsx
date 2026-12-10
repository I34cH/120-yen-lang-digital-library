import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  ADMIN_SECTIONS,
  createStaffUser,
  fetchAdminSectionData,
  mergeDuplicatePair,
  toggleStaffActive,
  updateReaderPolicy,
  validatePolicyRow,
  validateStaffForm,
} from "./systemAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

const EMPTY_STAFF = { full_name: "", email: "", role: "librarian", password: "" };

// M11 & M4c Admin Console: Staff accounts, Reader policies, Duplicate merge, Audit logs.
export default function AdminManagementPage() {
  const { section: rawSection } = useParams();
  const section = ADMIN_SECTIONS.includes(rawSection) ? rawSection : "nhan-vien";
  const { user, token } = useAuth();
  const { notify } = useToast();

  const [entity, setEntity] = useState("authors");
  const [auditQuery, setAuditQuery] = useState("");
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [staffErrors, setStaffErrors] = useState({});
  const [policyDrafts, setPolicyDrafts] = useState({});
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminSectionData(section, { entity, q: auditQuery }, token, { signal: controller.signal })
      .then((data) => {
        const items = Array.isArray(data?.items) ? data.items : [];
        setState({ status: "ready", items });
        if (section === "chinh-sach") {
          const map = {};
          items.forEach((row) => {
            map[row.id] = { ...row };
          });
          setPolicyDrafts(map);
        }
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [section, entity, auditQuery, token, attempt]);

  async function handleCreateStaff(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateStaffForm(staffForm);
    setStaffErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setBusyKey("create-staff");
    try {
      await createStaffUser(staffForm, token);
      notify({ kind: "success", title: "Đã tạo tài khoản nhân viên", message: staffForm.email });
      setStaffForm(EMPTY_STAFF);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Tạo tài khoản thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleToggleStaff(member) {
    if (busyKey || member.id === user?.id) return;
    setBusyKey(`staff:${member.id}`);
    try {
      await toggleStaffActive(member.id, !member.is_active, token);
      notify({ kind: "success", title: member.is_active ? "Đã khoá nhân viên" : "Đã kích hoạt lại nhân viên" });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Cập nhật trạng thái thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleSavePolicy(typeId) {
    const draft = policyDrafts[typeId];
    if (!draft || busyKey) return;
    const err = validatePolicyRow(draft);
    if (err) {
      notify({ kind: "error", title: "Giá trị chính sách không hợp lệ", message: err });
      return;
    }
    setBusyKey(`policy:${typeId}`);
    try {
      await updateReaderPolicy(typeId, draft, token);
      notify({ kind: "success", title: "Đã lưu chính sách bạn đọc", message: "Áp dụng cho giao dịch mới." });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Lưu chính sách thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleMerge(pair) {
    if (busyKey) return;
    setBusyKey(`merge:${pair.source_id}:${pair.target_id}`);
    try {
      await mergeDuplicatePair({ entity, source_id: pair.source_id, target_id: pair.target_id }, token);
      notify({ kind: "success", title: "Đã gộp trùng danh mục", message: `${pair.source_name} → ${pair.target_name}` });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Gộp trùng thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Quản trị hệ thống (Admin · M11 &amp; M4c)</h1>
          <p>Quản lý tài khoản nhân viên, chính sách mượn theo loại bạn đọc, gộp trùng danh mục và nhật ký thay đổi.</p>
        </div>
      </div>

      <nav className="bo-subtabs" aria-label="Phân mục quản trị Admin">
        <NavLink to="/thu-thu/quan-tri/nhan-vien">Tài khoản nhân viên</NavLink>
        <NavLink to="/thu-thu/quan-tri/chinh-sach">Chính sách bạn đọc</NavLink>
        <NavLink to="/thu-thu/quan-tri/gop-trung">Gộp trùng danh mục</NavLink>
        <NavLink to="/thu-thu/quan-tri/nhat-ky">Nhật ký thay đổi</NavLink>
      </nav>

      {section === "nhan-vien" && (
        <form className="bo-form-panel" onSubmit={handleCreateStaff} noValidate>
          <h2>Tạo tài khoản Thủ thư / Admin mới</h2>
          <div className="bo-form-grid">
            <label className="report-field">
              Họ và tên *
              <input
                type="text"
                value={staffForm.full_name}
                onChange={(e) => setStaffForm((f) => ({ ...f, full_name: e.target.value }))}
              />
              {staffErrors.full_name && <small className="auth-field__err">{staffErrors.full_name}</small>}
            </label>
            <label className="report-field">
              Email đăng nhập *
              <input
                type="email"
                value={staffForm.email}
                onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
              />
              {staffErrors.email && <small className="auth-field__err">{staffErrors.email}</small>}
            </label>
            <label className="report-field">
              Vai trò
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="librarian">Thủ thư (librarian)</option>
                <option value="admin">Quản trị viên (admin)</option>
              </select>
            </label>
            <label className="report-field">
              Mật khẩu khởi tạo *
              <input
                type="password"
                value={staffForm.password}
                onChange={(e) => setStaffForm((f) => ({ ...f, password: e.target.value }))}
              />
              {staffErrors.password && <small className="auth-field__err">{staffErrors.password}</small>}
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "create-staff"}>
              Tạo tài khoản nhân viên
            </button>
          </div>
        </form>
      )}

      {section === "gop-trung" && (
        <div className="report-filters">
          <label className="report-field">
            Loại danh mục gộp trùng
            <select value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="authors">Tác giả / GVHD (authors)</option>
              <option value="publishers">Nhà xuất bản (publishers)</option>
              <option value="categories">Chủ đề (categories)</option>
            </select>
          </label>
        </div>
      )}

      {section === "nhat-ky" && (
        <div className="report-filters">
          <label className="report-field">
            Lọc người thực hiện / nội dung thay đổi
            <input
              type="search"
              placeholder="Tên thủ thư, mã bản sao, trường biên mục..."
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
            />
          </label>
        </div>
      )}

      {state.status === "loading" && <Loading label="Đang tải dữ liệu quản trị..." />}
      {state.status === "error" && (
        <ErrorState
          title="Không tải được dữ liệu quản trị"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Chưa có dữ liệu" message="Chưa có bản ghi nào trong phân mục này." />
      )}

      {state.status === "ready" && state.items.length > 0 && section === "nhan-vien" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Nhân viên</th>
                <th>Vai trò</th>
                <th>Trạng thái</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.full_name}</strong><div>{m.email}</div></td>
                  <td><span className="bo-pill">{m.role}</span></td>
                  <td><span className={`bo-pill ${m.is_active ? "bo-pill--ok" : "bo-pill--danger"}`}>{m.is_active ? "Hoạt động" : "Đã khoá"}</span></td>
                  <td>
                    <button
                      type="button"
                      className="desk-sm-btn"
                      disabled={Boolean(busyKey) || m.id === user?.id}
                      onClick={() => handleToggleStaff(m)}
                    >
                      {m.id === user?.id ? "Tài khoản hiện tại" : m.is_active ? "Khoá" : "Mở khoá"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.status === "ready" && state.items.length > 0 && section === "chinh-sach" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Loại bạn đọc</th>
                <th className="num">Tối đa (cuốn)</th>
                <th className="num">Hạn mượn (ngày)</th>
                <th className="num">Gia hạn (lần/ngày)</th>
                <th className="num">Phạt/ngày (VNĐ)</th>
                <th className="num">Trần nợ (VNĐ)</th>
                <th>Lưu</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((row) => {
                const draft = policyDrafts[row.id] || row;
                const setField = (k, v) => setPolicyDrafts((p) => ({ ...p, [row.id]: { ...draft, [k]: Number(v) } }));
                return (
                  <tr key={row.id}>
                    <td><strong>{row.name}</strong></td>
                    <td className="num"><input className="bo-inline-input" type="number" min="1" value={draft.max_items ?? 0} onChange={(e) => setField("max_items", e.target.value)} /></td>
                    <td className="num"><input className="bo-inline-input" type="number" min="1" value={draft.loan_days ?? 0} onChange={(e) => setField("loan_days", e.target.value)} /></td>
                    <td className="num">
                      <input className="bo-inline-input" type="number" min="1" value={draft.max_renewals ?? 0} onChange={(e) => setField("max_renewals", e.target.value)} />
                    </td>
                    <td className="num"><input className="bo-inline-input" type="number" min="0" value={draft.fine_per_day ?? 0} onChange={(e) => setField("fine_per_day", e.target.value)} /></td>
                    <td className="num"><input className="bo-inline-input" type="number" min="0" value={draft.max_debt ?? 0} onChange={(e) => setField("max_debt", e.target.value)} /></td>
                    <td>
                      <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => handleSavePolicy(row.id)}>
                        Lưu
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {state.status === "ready" && state.items.length > 0 && section === "gop-trung" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Bản ghi trùng (sẽ gộp)</th>
                <th>Bản ghi chuẩn (giữ lại)</th>
                <th className="num">Độ tương đồng</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((pair) => (
                <tr key={`${pair.source_id}-${pair.target_id}`}>
                  <td>{pair.source_name} <small>({pair.source_count ?? 0} tài liệu)</small></td>
                  <td><strong>{pair.target_name}</strong> <small>({pair.target_count ?? 0} tài liệu)</small></td>
                  <td className="num">{Math.round((pair.similarity ?? 0) * 100)}%</td>
                  <td>
                    <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => handleMerge(pair)}>
                      Gộp vào bản chuẩn
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {state.status === "ready" && state.items.length > 0 && section === "nhat-ky" && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Thời điểm</th>
                <th>Người thực hiện</th>
                <th>Nguồn bảng</th>
                <th>Chi tiết thay đổi</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((log, idx) => (
                <tr key={log.id || idx}>
                  <td className="num">{formatShortDate(log.created_at) || "—"}</td>
                  <td><strong>{log.actor_name}</strong></td>
                  <td><span className="bo-pill">{log.source_table}</span></td>
                  <td>{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
