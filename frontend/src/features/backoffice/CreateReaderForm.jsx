import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { createDeskReader, validateCreateReaderForm } from "./readersAdminApi.js";

const EMPTY_FORM = {
  student_code: "",
  full_name: "",
  email: "",
  reader_type: "student",
  faculty: "",
  card_expiry: "",
};

// Desk form for registering a reader and issuing a temporary password.
export default function CreateReaderForm({ onCreated }) {
  const { token } = useAuth();
  const { notify } = useToast();
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    const nextErrors = validateCreateReaderForm(form);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setSubmitting(true);
    try {
      const created = await createDeskReader(form, token);
      notify({
        kind: "success",
        title: "Đã tạo thẻ bạn đọc tại quầy",
        message: created?.temp_password
          ? `Mật khẩu tạm (đổi ở lần đăng nhập đầu): ${created.temp_password}`
          : `Mã thẻ: ${created?.card_no || form.student_code}`,
      });
      setForm(EMPTY_FORM);
      onCreated();
    } catch (error) {
      notify({ kind: "error", title: "Không thể tạo bạn đọc", message: error.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form className="bo-form-panel" onSubmit={handleSubmit} noValidate>
      <h2>Tạo hồ sơ bạn đọc &amp; cấp mật khẩu tạm tại quầy</h2>
      <div className="bo-form-grid">
        <label className="report-field">
          Mã SV / Cán bộ *
          <input type="text" value={form.student_code} onChange={(e) => setForm((f) => ({ ...f, student_code: e.target.value }))} />
          {errors.student_code && <small className="auth-field__err">{errors.student_code}</small>}
        </label>
        <label className="report-field">
          Họ và tên *
          <input type="text" value={form.full_name} onChange={(e) => setForm((f) => ({ ...f, full_name: e.target.value }))} />
          {errors.full_name && <small className="auth-field__err">{errors.full_name}</small>}
        </label>
        <label className="report-field">
          Email *
          <input type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} />
          {errors.email && <small className="auth-field__err">{errors.email}</small>}
        </label>
        <label className="report-field">
          Loại bạn đọc
          <select value={form.reader_type} onChange={(e) => setForm((f) => ({ ...f, reader_type: e.target.value }))}>
            <option value="student">Sinh viên</option>
            <option value="lecturer">Giảng viên / Cán bộ</option>
            <option value="postgrad">Học viên cao học / NCS</option>
          </select>
        </label>
        <label className="report-field">
          Khoa / Đơn vị
          <input type="text" value={form.faculty} onChange={(e) => setForm((f) => ({ ...f, faculty: e.target.value }))} />
        </label>
        <label className="report-field">
          Hạn thẻ *
          <input type="date" value={form.card_expiry} onChange={(e) => setForm((f) => ({ ...f, card_expiry: e.target.value }))} />
          {errors.card_expiry && <small className="auth-field__err">{errors.card_expiry}</small>}
        </label>
      </div>
      <div className="bo-form-actions">
        <button type="submit" className="btn btn--primary" disabled={submitting}>
          {submitting ? "Đang tạo..." : "Lưu & cấp mật khẩu tạm"}
        </button>
      </div>
    </form>
  );
}
