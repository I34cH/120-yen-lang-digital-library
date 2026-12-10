import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import AdminSectionTables from "./AdminSectionTables.jsx";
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

export default function AdminManagementPage() {
  const { section: rawSection } = useParams();
  const section = ADMIN_SECTIONS.includes(rawSection) ? rawSection : "nhan-vien";
  const { user, token } = useAuth();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [entity, setEntity] = useState("authors");
  const [auditQuery, setAuditQuery] = useState("");
  const debouncedAudit = useDebouncedValue(auditQuery, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [staffErrors, setStaffErrors] = useState({});
  const [policyDrafts, setPolicyDrafts] = useState({});
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminSectionData(section, { entity, q: debouncedAudit }, token, { signal: controller.signal })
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
  }, [section, entity, debouncedAudit, token, attempt]);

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

  async function runToggleStaff(member) {
    if (busyKey || member.id === user?.id) return;
    setBusyKey(`staff:${member.id}`);
    try {
      await toggleStaffActive(member.id, !member.is_active, token);
      notify({ kind: "success", title: member.is_active ? "Đã khoá tài khoản nhân viên" : "Đã mở khoá tài khoản" });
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
      notify({ kind: "success", title: "Đã lưu chính sách bạn đọc", message: "Áp dụng cho các giao dịch mới." });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Lưu chính sách thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function runMerge(pair) {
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
          <h1>Quản trị hệ thống</h1>
          <p>Quản lý tài khoản nhân viên, chính sách mượn trả, gộp trùng danh mục và nhật ký thay đổi.</p>
        </div>
      </div>

      <nav className="bo-subtabs" aria-label="Phân mục quản trị">
        <NavLink to="/thu-thu/quan-tri/nhan-vien">Tài khoản nhân viên</NavLink>
        <NavLink to="/thu-thu/quan-tri/chinh-sach">Chính sách bạn đọc</NavLink>
        <NavLink to="/thu-thu/quan-tri/gop-trung">Gộp trùng danh mục</NavLink>
        <NavLink to="/thu-thu/quan-tri/nhat-ky">Nhật ký thay đổi</NavLink>
      </nav>

      {section === "nhan-vien" && (
        <form className="bo-form-panel" onSubmit={handleCreateStaff} noValidate>
          <h2>Tạo tài khoản nhân viên mới</h2>
          <div className="bo-form-grid">
            <label className="report-field">
              Họ và tên *
              <input type="text" value={staffForm.full_name} onChange={(e) => setStaffForm((f) => ({ ...f, full_name: e.target.value }))} />
              {staffErrors.full_name && <small className="auth-field__err">{staffErrors.full_name}</small>}
            </label>
            <label className="report-field">
              Email đăng nhập *
              <input type="email" value={staffForm.email} onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))} />
              {staffErrors.email && <small className="auth-field__err">{staffErrors.email}</small>}
            </label>
            <label className="report-field">
              Vai trò
              <select value={staffForm.role} onChange={(e) => setStaffForm((f) => ({ ...f, role: e.target.value }))}>
                <option value="librarian">Thủ thư</option>
                <option value="admin">Quản trị viên</option>
              </select>
            </label>
            <label className="report-field">
              Mật khẩu khởi tạo *
              <input type="password" value={staffForm.password} onChange={(e) => setStaffForm((f) => ({ ...f, password: e.target.value }))} />
              {staffErrors.password && <small className="auth-field__err">{staffErrors.password}</small>}
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "create-staff"}>
              Tạo tài khoản
            </button>
          </div>
        </form>
      )}

      {section === "gop-trung" && (
        <div className="report-filters">
          <label className="report-field">
            Loại danh mục gộp trùng
            <select value={entity} onChange={(e) => setEntity(e.target.value)}>
              <option value="authors">Tác giả / GVHD</option>
              <option value="publishers">Nhà xuất bản</option>
              <option value="categories">Chủ đề</option>
            </select>
          </label>
        </div>
      )}

      {section === "nhat-ky" && (
        <div className="report-filters">
          <label className="report-field">
            Lọc người thực hiện / nội dung
            <input type="search" placeholder="Tên thủ thư, mã bản sao..." value={auditQuery} onChange={(e) => setAuditQuery(e.target.value)} />
          </label>
        </div>
      )}

      {state.status === "loading" && <Loading label="Đang tải dữ liệu quản trị..." />}
      {state.status === "error" && (
        <ErrorState title="Không tải được dữ liệu quản trị" message={state.message} retryLabel="Thử lại" onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Chưa có dữ liệu" message="Chưa có bản ghi nào trong phân mục này." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <AdminSectionTables
          section={section}
          items={state.items}
          currentUserId={user?.id}
          busyKey={busyKey}
          policyDrafts={policyDrafts}
          onChangePolicy={(id, k, v) => setPolicyDrafts((p) => ({ ...p, [id]: { ...(p[id] || {}), [k]: Number(v) } }))}
          onSavePolicy={handleSavePolicy}
          onAskToggleStaff={(m) =>
            askConfirm({
              title: m.is_active ? `Khoá tài khoản ${m.full_name}?` : `Mở khoá tài khoản ${m.full_name}?`,
              message: m.is_active
                ? "Nhân viên này sẽ không thể đăng nhập khu vực Thủ thư sau khi bị khoá."
                : "Khôi phục quyền đăng nhập khu vực Thủ thư cho nhân viên này.",
              confirmLabel: m.is_active ? "Khoá tài khoản" : "Mở khoá",
              tone: m.is_active ? "danger" : "default",
              run: () => runToggleStaff(m),
            })
          }
          onAskMerge={(pair) =>
            askConfirm({
              title: `Gộp "${pair.source_name}" vào "${pair.target_name}"?`,
              message: "Toàn bộ liên kết tài liệu của bản ghi trùng sẽ chuyển sang bản ghi chuẩn.",
              confirmLabel: "Xác nhận gộp trùng",
              tone: "danger",
              run: () => runMerge(pair),
            })
          }
        />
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
