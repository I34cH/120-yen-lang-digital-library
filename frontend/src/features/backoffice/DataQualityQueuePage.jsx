import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import {
  MISSING_FIELD_OPTIONS,
  batchUpdateTitles,
  fetchQualityQueue,
  flagTitleField,
} from "./curationApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";

// Flow L3 (M4b): Data quality queue from v_title_quality + batch update + field flags.
export default function DataQualityQueuePage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [filters, setFilters] = useState({ doc_type: "", missing_field: "", max_score: "" });
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState([]);
  const [batchField, setBatchField] = useState("publisher");
  const [batchValue, setBatchValue] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchQualityQueue(filters, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi hàng đợi chuẩn hoá không hợp lệ.");
        setState({ status: "ready", items: data.items });
        setSelected([]);
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [filters, token, attempt]);

  function toggleSelect(id) {
    setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  }

  async function handleBatchApply(event) {
    event.preventDefault();
    if (submitting || selected.length === 0 || !batchValue.trim()) return;
    setSubmitting(true);
    try {
      await batchUpdateTitles({ title_ids: selected, updates: { [batchField]: batchValue.trim() } }, token);
      notify({ kind: "success", title: `Đã cập nhật hàng loạt ${selected.length} bản ghi` });
      setBatchValue("");
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Sửa hàng loạt không thành công", message: error.message });
    } finally {
      setSubmitting(false);
    }
  }

  async function handleFlagUnknown(titleId, field) {
    try {
      await flagTitleField(titleId, { field, flag: "unknown" }, token);
      notify({ kind: "success", title: "Đã đánh dấu trường không xác định" });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: "Không thể đánh dấu trường", message: error.message });
    }
  }

  return (
    <section className="report-pane">
      <div className="bo-page-head">
        <div>
          <h1>Hàng đợi chuẩn hoá dữ liệu (Luồng L3)</h1>
          <p>Lọc bản ghi thiếu trường từ view v_title_quality, gán giá trị hàng loạt hoặc đánh dấu trường không xác định.</p>
        </div>
      </div>

      <div className="report-filters">
        <label className="report-field">
          <span>Loại tài liệu</span>
          <select value={filters.doc_type} onChange={(e) => setFilters({ ...filters, doc_type: e.target.value })}>
            <option value="">Tất cả</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </label>

        <label className="report-field">
          <span>Trường bị thiếu</span>
          <select value={filters.missing_field} onChange={(e) => setFilters({ ...filters, missing_field: e.target.value })}>
            {MISSING_FIELD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </label>

        <label className="report-field">
          <span>Điểm đầy đủ tối đa (%)</span>
          <input
            type="number"
            min="0"
            max="100"
            className="tabular"
            placeholder="VD: 80"
            value={filters.max_score}
            onChange={(e) => setFilters({ ...filters, max_score: e.target.value })}
          />
        </label>
      </div>

      {selected.length > 0 && (
        <form className="report-filters" onSubmit={handleBatchApply}>
          <strong>Đang chọn {selected.length} bản ghi</strong>
          <select value={batchField} onChange={(e) => setBatchField(e.target.value)}>
            <option value="publisher">Gán Nhà xuất bản</option>
            <option value="pub_year">Gán Năm xuất bản</option>
            <option value="degree_level">Gán Bậc đào tạo</option>
          </select>
          <input
            type="text"
            value={batchValue}
            onChange={(e) => setBatchValue(e.target.value)}
            placeholder="Nhập giá trị cần gán…"
          />
          <button type="submit" className="btn btn--primary" disabled={submitting || !batchValue.trim()}>
            {submitting ? "Đang cập nhật…" : "Áp dụng hàng loạt"}
          </button>
        </form>
      )}

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState title="Chưa tải được hàng đợi chuẩn hoá" message={state.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title="Không có bản ghi thiếu dữ liệu" hint="Tất cả biểu ghi thuộc phạm vi lọc đã đạt chuẩn đầy đủ." />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="report-table-wrap">
          <table className="cern-table report-table">
            <thead>
              <tr>
                <th>Chọn</th>
                <th>Ký hiệu &amp; Nhan đề</th>
                <th>Độ đầy đủ</th>
                <th>Trường thiếu</th>
                <th>Thao tác nhanh</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((row) => (
                <tr key={row.id}>
                  <td data-label="Chọn">
                    <input
                      type="checkbox"
                      checked={selected.includes(row.id)}
                      onChange={() => toggleSelect(row.id)}
                      aria-label={`Chọn ${row.title}`}
                    />
                  </td>
                  <td data-label="Tài liệu" className="cern-table__break">
                    <Link to={`/tai-lieu/${row.id}`}>
                      <strong>{row.title}</strong>
                    </Link>
                    {row.call_number && <div className="cern-table__mono tabular">{row.call_number}</div>}
                  </td>
                  <td data-label="Độ đầy đủ" className="tabular">
                    <strong>{row.completeness_score ?? 0}%</strong>
                  </td>
                  <td data-label="Trường thiếu">
                    {(row.missing_fields || []).join(", ") || "—"}
                  </td>
                  <td data-label="Thao tác">
                    {row.missing_fields?.[0] && (
                      <button
                        type="button"
                        className="btn desk-sm-btn"
                        onClick={() => handleFlagUnknown(row.id, row.missing_fields[0])}
                      >
                        Đánh dấu “Không rõ”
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
