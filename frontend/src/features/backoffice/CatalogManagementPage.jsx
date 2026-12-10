import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { DOC_TYPES } from "../catalog/docTypes.js";
import CatalogTitleDrawer from "./CatalogTitleDrawer.jsx";
import { DOC_TYPE_LABELS_VI, createTitle, fetchAdminTitles, validateTitleForm } from "./catalogAdminApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";
import "./backofficePages.css";

const EMPTY_TITLE = { call_number: "", doc_type: "book", title: "", authors: "", publisher: "", pub_year: "", isbn: "" };

export default function CatalogManagementPage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [query, setQuery] = useState("");
  const [docType, setDocType] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [titleForm, setTitleForm] = useState(EMPTY_TITLE);
  const [titleErrors, setTitleErrors] = useState({});
  const [selectedTitle, setSelectedTitle] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminTitles({ q: debouncedQuery, doc_type: docType }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi danh mục tài liệu không hợp lệ.");
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [debouncedQuery, docType, token, attempt]);

  async function handleCreateTitle(event) {
    event.preventDefault();
    if (submitting) return;
    const errors = validateTitleForm(titleForm);
    setTitleErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      const created = await createTitle(titleForm, token);
      notify({ kind: "success", title: "Đã biên mục đầu tài liệu mới", message: created?.title || titleForm.title });
      setTitleForm(EMPTY_TITLE);
      setShowCreate(false);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Không thể tạo tài liệu", message: error.message });
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Biên mục tài liệu, bản sao &amp; tệp số</h1>
          <p>Thêm đầu tài liệu mới, sinh mã vạch bản sao hàng loạt, tải tệp số hoá và hoàn tác chỉnh sửa.</p>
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
              <input type="text" placeholder="VD: LV.01" value={titleForm.call_number} onChange={(e) => setTitleForm((f) => ({ ...f, call_number: e.target.value }))} />
              {titleErrors.call_number && <small className="auth-field__err">{titleErrors.call_number}</small>}
            </label>
            <label className="report-field">
              Loại tài liệu *
              <select value={titleForm.doc_type} onChange={(e) => setTitleForm((f) => ({ ...f, doc_type: e.target.value }))}>
                {DOC_TYPES.map((dt) => (
                  <option key={dt.value} value={dt.value}>{DOC_TYPE_LABELS_VI[dt.value] || dt.value}</option>
                ))}
              </select>
            </label>
            <label className="report-field">
              Nhan đề *
              <input type="text" value={titleForm.title} onChange={(e) => setTitleForm((f) => ({ ...f, title: e.target.value }))} />
              {titleErrors.title && <small className="auth-field__err">{titleErrors.title}</small>}
            </label>
            <label className="report-field">
              Tác giả / GVHD (ngăn cách ;)
              <input type="text" placeholder="VD: Nguyễn Văn A; Trần Thị B" value={titleForm.authors} onChange={(e) => setTitleForm((f) => ({ ...f, authors: e.target.value }))} />
            </label>
            <label className="report-field">
              Nhà xuất bản
              <input type="text" value={titleForm.publisher} onChange={(e) => setTitleForm((f) => ({ ...f, publisher: e.target.value }))} />
            </label>
            <label className="report-field">
              Năm xuất bản
              <input type="number" value={titleForm.pub_year} onChange={(e) => setTitleForm((f) => ({ ...f, pub_year: e.target.value }))} />
              {titleErrors.pub_year && <small className="auth-field__err">{titleErrors.pub_year}</small>}
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={submitting}>
              {submitting ? "Đang lưu..." : "Lưu đầu tài liệu"}
            </button>
          </div>
        </form>
      )}

      {selectedTitle && (
        <CatalogTitleDrawer
          title={selectedTitle}
          onClose={() => setSelectedTitle(null)}
          onUpdated={() => setAttempt((n) => n + 1)}
        />
      )}

      <div className="report-filters">
        <label className="report-field">
          Tìm tên / ký hiệu / tác giả
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className="report-field">
          Loại tài liệu
          <select value={docType} onChange={(e) => setDocType(e.target.value)}>
            <option value="">Tất cả loại</option>
            {DOC_TYPES.map((dt) => (
              <option key={dt.value} value={dt.value}>{DOC_TYPE_LABELS_VI[dt.value] || dt.value}</option>
            ))}
          </select>
        </label>
      </div>

      {state.status === "loading" && <Loading label="Đang tải danh mục biên mục..." />}
      {state.status === "error" && (
        <ErrorState title="Không tải được danh mục tài liệu" message={state.message} retryLabel="Thử lại" onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Chưa có tài liệu phù hợp" message="Thử đổi từ khoá hoặc thêm đầu tài liệu mới." />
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
                  <td className="num">{DOC_TYPE_LABELS_VI[item.doc_type] || item.doc_type} · {item.pub_year || "—"}</td>
                  <td className="num">{item.available_copies ?? 0}/{item.total_copies ?? 0}</td>
                  <td>
                    <button type="button" className="desk-sm-btn" onClick={() => setSelectedTitle(item)}>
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
