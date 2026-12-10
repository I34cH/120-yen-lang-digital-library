import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  FILE_KIND_OPTIONS,
  addBookCopies,
  fetchTitleEdits,
  undoCatalogEdit,
  uploadTitleFile,
  validateCopiesBatchForm,
  validateDigitalFile,
} from "./catalogAdminApi.js";

const EMPTY_COPIES = { count: 1, shelf_code: "", circulation_type: "lend", source: "purchase", price: "" };

// Inline panel for managing copies, digital files (<= 20MB), and edit history of a selected title.
export default function CatalogTitleDrawer({ title, onClose, onUpdated }) {
  const { token } = useAuth();
  const { notify } = useToast();
  const [copiesForm, setCopiesForm] = useState(EMPTY_COPIES);
  const [fileForm, setFileForm] = useState({ file: null, kind: "full_text", access_level: "member" });
  const [edits, setEdits] = useState([]);
  const [busyKey, setBusyKey] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchTitleEdits(title.id, token, { signal: controller.signal })
      .then((data) => setEdits(Array.isArray(data?.items) ? data.items : []))
      .catch(() => setEdits([]));
    return () => controller.abort();
  }, [title.id, token, tick]);

  async function handleAddCopies(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateCopiesBatchForm(copiesForm);
    if (Object.keys(errors).length > 0) {
      notify({ kind: "error", title: "Thiếu thông tin bản sao", message: Object.values(errors)[0] });
      return;
    }
    setBusyKey("copies");
    try {
      await addBookCopies(title.id, copiesForm, token);
      notify({ kind: "success", title: `Đã thêm ${copiesForm.count} bản sao`, message: title.title });
      setCopiesForm(EMPTY_COPIES);
      onUpdated();
    } catch (error) {
      notify({ kind: "error", title: "Thêm bản sao thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleUploadFile(event) {
    event.preventDefault();
    if (busyKey) return;
    const err = validateDigitalFile(fileForm.file, fileForm.kind);
    if (err) {
      notify({ kind: "error", title: "Tệp số không hợp lệ", message: err });
      return;
    }
    setBusyKey("file");
    try {
      await uploadTitleFile(title.id, fileForm, token);
      notify({ kind: "success", title: "Đã tải tệp số hoá thành công", message: fileForm.file.name });
      setFileForm((f) => ({ ...f, file: null }));
      onUpdated();
    } catch (error) {
      notify({ kind: "error", title: "Tải tệp thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleUndo(editId) {
    if (busyKey) return;
    setBusyKey(`undo:${editId}`);
    try {
      await undoCatalogEdit(editId, token);
      notify({ kind: "success", title: "Đã hoàn tác chỉnh sửa biên mục" });
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({ kind: "error", title: "Hoàn tác thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <div className="bo-form-panel">
      <div className="bo-page-head">
        <div>
          <h2>Đang xử lý: {title.title}</h2>
          <p>Ký hiệu: {title.call_number || "—"}</p>
        </div>
        <button type="button" className="desk-sm-btn" onClick={onClose}>
          Đóng khung xử lý
        </button>
      </div>

      <div className="bo-form-grid">
        <form onSubmit={handleAddCopies}>
          <h3>Thêm bản sao hàng loạt</h3>
          <label className="report-field">
            Số lượng bản
            <input type="number" min="1" max="100" value={copiesForm.count} onChange={(e) => setCopiesForm((f) => ({ ...f, count: e.target.value }))} />
          </label>
          <label className="report-field">
            Mã kệ lưu trữ
            <input type="text" placeholder="VD: B2-04" value={copiesForm.shelf_code} onChange={(e) => setCopiesForm((f) => ({ ...f, shelf_code: e.target.value }))} />
          </label>
          <label className="report-field">
            Hình thức lưu thông
            <select value={copiesForm.circulation_type} onChange={(e) => setCopiesForm((f) => ({ ...f, circulation_type: e.target.value }))}>
              <option value="lend">Cho mượn về</option>
              <option value="reference">Chỉ đọc tại chỗ</option>
            </select>
          </label>
          <label className="report-field">
            Giá bìa (VNĐ)
            <input type="number" min="0" value={copiesForm.price} onChange={(e) => setCopiesForm((f) => ({ ...f, price: e.target.value }))} />
          </label>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "copies"}>
              Sinh mã vạch &amp; thêm bản
            </button>
          </div>
        </form>

        <form onSubmit={handleUploadFile}>
          <h3>Tải tệp số hoá (tối đa 20 MB)</h3>
          <label className="report-field">
            Loại tệp
            <select value={fileForm.kind} onChange={(e) => setFileForm((f) => ({ ...f, kind: e.target.value }))}>
              {FILE_KIND_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>{opt.label}</option>
              ))}
            </select>
          </label>
          <label className="report-field">
            Quyền truy cập
            <select value={fileForm.access_level} onChange={(e) => setFileForm((f) => ({ ...f, access_level: e.target.value }))}>
              <option value="member">Thành viên đăng nhập</option>
              <option value="public">Công khai</option>
            </select>
          </label>
          <label className="report-field">
            Chọn tệp
            <input type="file" onChange={(e) => setFileForm((f) => ({ ...f, file: e.target.files?.[0] || null }))} />
          </label>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "file"}>
              Tải tệp lên
            </button>
          </div>
        </form>
      </div>

      {edits.length > 0 && (
        <div className="bo-subblock">
          <h3>Lịch sử chỉnh sửa ({edits.length})</h3>
          <div className="report-table-wrap">
            <table className="report-table">
              <thead>
                <tr>
                  <th>Trường dữ liệu</th>
                  <th>Giá trị cũ → mới</th>
                  <th>Người sửa / Ngày</th>
                  <th>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {edits.map((ed) => (
                  <tr key={ed.id}>
                    <td>{ed.field_name}</td>
                    <td>{ed.old_value || "Trống"} → {ed.new_value || "Trống"}</td>
                    <td className="num">{ed.editor_name} · {formatShortDate(ed.created_at)}</td>
                    <td>
                      <button type="button" className="desk-sm-btn" disabled={Boolean(busyKey)} onClick={() => handleUndo(ed.id)}>
                        Hoàn tác
                      </button>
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
