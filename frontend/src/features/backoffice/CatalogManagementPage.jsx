import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  FILE_KIND_OPTIONS,
  addBookCopies,
  createTitle,
  fetchAdminTitles,
  fetchTitleEdits,
  undoCatalogEdit,
  uploadTitleFile,
  validateCopiesBatchForm,
  validateDigitalFile,
  validateTitleForm,
} from "./catalogAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

const EMPTY_TITLE = { call_number: "", doc_type: "book", title: "", authors: "", publisher: "", pub_year: "", isbn: "" };
const EMPTY_COPIES = { count: 1, shelf_code: "", circulation_type: "lend", source: "purchase", price: "" };

// M3: Cataloging workspace (titles, batch book copies, digital files <= 20MB, edit history & undo).
export default function CatalogManagementPage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [filters, setFilters] = useState({ q: "", doc_type: "" });
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const [showCreate, setShowCreate] = useState(false);
  const [titleForm, setTitleForm] = useState(EMPTY_TITLE);
  const [titleErrors, setTitleErrors] = useState({});

  const [selectedTitle, setSelectedTitle] = useState(null);
  const [copiesForm, setCopiesForm] = useState(EMPTY_COPIES);
  const [fileForm, setFileForm] = useState({ file: null, kind: "full_text", access_level: "member" });
  const [edits, setEdits] = useState([]);
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminTitles(filters, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh mục tài liệu không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [filters, token, attempt]);

  useEffect(() => {
    if (!selectedTitle) {
      setEdits([]);
      return;
    }
    const controller = new AbortController();
    fetchTitleEdits(selectedTitle.id, token, { signal: controller.signal })
      .then((data) => setEdits(Array.isArray(data?.items) ? data.items : []))
      .catch(() => setEdits([]));
    return () => controller.abort();
  }, [selectedTitle, token, attempt]);

  async function handleCreateTitle(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateTitleForm(titleForm);
    setTitleErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setBusyKey("create-title");
    try {
      const created = await createTitle(titleForm, token);
      notify({ kind: "success", title: "Đã biên mục đầu tài liệu mới", message: created?.title || titleForm.title });
      setTitleForm(EMPTY_TITLE);
      setShowCreate(false);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Không thể tạo tài liệu", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleAddCopies(event) {
    event.preventDefault();
    if (!selectedTitle || busyKey) return;
    const errors = validateCopiesBatchForm(copiesForm);
    if (Object.keys(errors).length > 0) {
      notify({ kind: "error", title: "Thiếu thông tin bản sao", message: Object.values(errors)[0] });
      return;
    }
    setBusyKey("add-copies");
    try {
      await addBookCopies(selectedTitle.id, copiesForm, token);
      notify({ kind: "success", title: `Đã thêm ${copiesForm.count} bản sao`, message: selectedTitle.title });
      setCopiesForm(EMPTY_COPIES);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Thêm bản sao thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function handleUploadFile(event) {
    event.preventDefault();
    if (!selectedTitle || busyKey) return;
    const err = validateDigitalFile(fileForm.file, fileForm.kind);
    if (err) {
      notify({ kind: "error", title: "Tệp số không hợp lệ", message: err });
      return;
    }
    setBusyKey("upload-file");
    try {
      await uploadTitleFile(selectedTitle.id, fileForm, token);
      notify({ kind: "success", title: "Đã tải tệp số hoá lên VM3", message: fileForm.file.name });
      setFileForm((f) => ({ ...f, file: null }));
      setAttempt((n) => n + 1);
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
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Hoàn tác thất bại", message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Biên mục tài liệu, bản sao &amp; tệp số (M3)</h1>
          <p>Thêm đầu tài liệu mới, sinh mã vạch bản sao hàng loạt, tải tệp số ≤ 20 MB và hoàn tác lịch sử sửa.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? "Đóng biểu mẫu" : "+ Thêm đầu tài liệu"}
        </button>
      </div>

      {showCreate && (
        <form className="bo-form-panel" onSubmit={handleCreateTitle} noValidate>
          <h2>Biên mục đầu tài liệu mới</h2>
          <div className="bo-form-grid">
            <label className="report-field">
              Ký hiệu kho *
              <input
                type="text"
                placeholder="VD: LV.01"
                value={titleForm.call_number}
                onChange={(e) => setTitleForm((f) => ({ ...f, call_number: e.target.value }))}
              />
              {titleErrors.call_number && <small className="auth-field__err">{titleErrors.call_number}</small>}
            </label>
            <label className="report-field">
              Loại tài liệu *
              <select
                value={titleForm.doc_type}
                onChange={(e) => setTitleForm((f) => ({ ...f, doc_type: e.target.value }))}
              >
                {DOC_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>{dt.value}</option>
                ))}
              </select>
            </label>
            <label className="report-field">
              Nhan đề *
              <input
                type="text"
                value={titleForm.title}
                onChange={(e) => setTitleForm((f) => ({ ...f, title: e.target.value }))}
              />
              {titleErrors.title && <small className="auth-field__err">{titleErrors.title}</small>}
            </label>
            <label className="report-field">
              Tác giả / GVHD (ngăn cách ;)
              <input
                type="text"
                placeholder="VD: Nguyễn Văn A; Trần Thị B"
                value={titleForm.authors}
                onChange={(e) => setTitleForm((f) => ({ ...f, authors: e.target.value }))}
              />
            </label>
            <label className="report-field">
              Nhà xuất bản
              <input
                type="text"
                value={titleForm.publisher}
                onChange={(e) => setTitleForm((f) => ({ ...f, publisher: e.target.value }))}
              />
            </label>
            <label className="report-field">
              Năm xuất bản
              <input
                type="number"
                value={titleForm.pub_year}
                onChange={(e) => setTitleForm((f) => ({ ...f, pub_year: e.target.value }))}
              />
              {titleErrors.pub_year && <small className="auth-field__err">{titleErrors.pub_year}</small>}
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "create-title"}>
              {busyKey === "create-title" ? "Đang lưu..." : "Lưu đầu tài liệu"}
            </button>
          </div>
        </form>
      )}

      {selectedTitle && (
        <div className="bo-form-panel">
          <div className="bo-page-head">
            <div>
              <h2>Đang xử lý: {selectedTitle.title}</h2>
              <p>Ký hiệu: {selectedTitle.call_number || "—"} · ID #{selectedTitle.id}</p>
            </div>
            <button type="button" className="desk-sm-btn" onClick={() => setSelectedTitle(null)}>
              Đóng khung xử lý
            </button>
          </div>

          <div className="bo-form-grid">
            <form onSubmit={handleAddCopies}>
              <h3>Thêm bản sao hàng loạt (M3b)</h3>
              <label className="report-field">
                Số lượng bản
                <input
                  type="number"
                  min="1"
                  max="100"
                  value={copiesForm.count}
                  onChange={(e) => setCopiesForm((f) => ({ ...f, count: e.target.value }))}
                />
              </label>
              <label className="report-field">
                Mã kệ lưu trữ
                <input
                  type="text"
                  placeholder="VD: B2-04"
                  value={copiesForm.shelf_code}
                  onChange={(e) => setCopiesForm((f) => ({ ...f, shelf_code: e.target.value }))}
                />
              </label>
              <label className="report-field">
                Loại lưu thông
                <select
                  value={copiesForm.circulation_type}
                  onChange={(e) => setCopiesForm((f) => ({ ...f, circulation_type: e.target.value }))}
                >
                  <option value="lend">Cho mượn về (lend)</option>
                  <option value="reference">Chỉ đọc tại chỗ (reference)</option>
                </select>
              </label>
              <label className="report-field">
                Giá bìa (VNĐ)
                <input
                  type="number"
                  min="0"
                  value={copiesForm.price}
                  onChange={(e) => setCopiesForm((f) => ({ ...f, price: e.target.value }))}
                />
              </label>
              <div className="bo-form-actions">
                <button type="submit" className="btn btn--primary" disabled={busyKey === "add-copies"}>
                  Sinh mã vạch &amp; thêm bản
                </button>
              </div>
            </form>

            <form onSubmit={handleUploadFile}>
              <h3>Tải tệp số hoá (M3c · tối đa 20 MB)</h3>
              <label className="report-field">
                Loại tệp
                <select
                  value={fileForm.kind}
                  onChange={(e) => setFileForm((f) => ({ ...f, kind: e.target.value }))}
                >
                  {FILE_KIND_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </label>
              <label className="report-field">
                Mức truy cập
                <select
                  value={fileForm.access_level}
                  onChange={(e) => setFileForm((f) => ({ ...f, access_level: e.target.value }))}
                >
                  <option value="member">Thành viên đăng nhập (member)</option>
                  <option value="public">Công khai (public)</option>
                </select>
              </label>
              <label className="report-field">
                Chọn tệp
                <input
                  type="file"
                  onChange={(e) => setFileForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
                />
              </label>
              <div className="bo-form-actions">
                <button type="submit" className="btn btn--primary" disabled={busyKey === "upload-file"}>
                  Tải tệp lên
                </button>
              </div>
            </form>
          </div>

          {edits.length > 0 && (
            <div className="bo-subblock">
              <h3>Lịch sử sửa biên mục ({edits.length})</h3>
              <div className="report-table-wrap">
                <table className="report-table">
                  <thead>
                    <tr>
                      <th>Trường</th>
                      <th>Giá trị cũ → mới</th>
                      <th>Người sửa / Ngày</th>
                      <th>Hoàn tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {edits.map((ed) => (
                      <tr key={ed.id}>
                        <td>{ed.field_name}</td>
                        <td>{ed.old_value || "∅"} → {ed.new_value || "∅"}</td>
                        <td className="num">{ed.editor_name} · {formatShortDate(ed.created_at)}</td>
                        <td>
                          <button
                            type="button"
                            className="desk-sm-btn"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleUndo(ed.id)}
                          >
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
      )}

      <div className="report-filters">
        <label className="report-field">
          Tìm tên / ký hiệu / tác giả
          <input
            type="search"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
        </label>
        <label className="report-field">
          Loại tài liệu
          <select
            value={filters.doc_type}
            onChange={(e) => setFilters((f) => ({ ...f, doc_type: e.target.value }))}
          >
            <option value="">Tất cả loại</option>
            {DOC_TYPES.map((dt) => (
              <option key={dt.value} value={dt.value}>{dt.value}</option>
            ))}
          </select>
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải danh mục biên mục..." />}
      {state.status === "error" && (
        <ErrorState
          title="Không tải được danh mục tài liệu"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Chưa có tài liệu khớp bộ lọc" message="Thử đổi từ khoá hoặc thêm đầu tài liệu mới." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="report-table-wrap">
          <table className="report-table">
            <thead>
              <tr>
                <th>Ký hiệu</th>
                <th>Nhan đề &amp; Tác giả</th>
                <th>Loại / Năm</th>
                <th className="num">Bản sao</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((item) => (
                <tr key={item.id}>
                  <td className="num">{item.call_number || "—"}</td>
                  <td>
                    <Link to={`/tai-lieu/${item.id}`}><strong>{item.title}</strong></Link>
                    <div>{Array.isArray(item.authors) ? item.authors.join(", ") : item.authors || "—"}</div>
                  </td>
                  <td className="num">{item.doc_type} · {item.pub_year || "—"}</td>
                  <td className="num">{item.available_copies ?? 0}/{item.total_copies ?? 0}</td>
                  <td>
                    <button
                      type="button"
                      className="desk-sm-btn"
                      onClick={() => setSelectedTitle(item)}
                    >
                      Bản sao / Tệp / Lịch sử
                    </button>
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
