import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { DOC_TYPES } from "../catalog/docTypes.js";
import { buildS2Path, computeMaxLoanCount } from "./reportsApi.js";

const DOC_TYPE_LABELS = {
  book: "Sách & Giáo trình",
  dissertation: "Luận án tiến sĩ",
  thesis: "Luận văn thạc sĩ",
  graduation_thesis: "Khoá luận tốt nghiệp",
  proceedings: "Kỷ yếu hội thảo",
  research_report: "Báo cáo khoa học",
};

// Report S2: Monthly loans by material type x faculty (JOIN 5 tables + GROUP BY).
export default function S2LoanSummaryTab({ state, onUpdate }) {
  const { token } = useAuth();
  const requestPath = buildS2Path(state);
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(requestPath, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi báo cáo S2 không đúng định dạng.");
        setResult({
          status: "ready",
          items: data.items,
          totalLoans: Number(data.total_loans) || data.items.reduce((sum, r) => sum + (Number(r.loan_count) || 0), 0),
          faculties: Array.isArray(data.faculties) ? data.faculties : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [requestPath, token, attempt]);

  const maxLoans = result.status === "ready" ? computeMaxLoanCount(result.items) : 1;
  const hasFilters = Boolean(state.year || state.doc_type || state.faculty_id);

  return (
    <div className="report-pane">
      <div className="report-filters">
        <label className="report-field">
          <span>Năm thống kê</span>
          <input
            type="number"
            min="2000"
            max="2100"
            className="tabular"
            placeholder="VD: 2026"
            value={state.year}
            onChange={(e) => onUpdate({ year: e.target.value })}
          />
        </label>

        <label className="report-field">
          <span>Loại hình tư liệu</span>
          <select value={state.doc_type} onChange={(e) => onUpdate({ doc_type: e.target.value })}>
            <option value="">Tất cả loại hình</option>
            {DOC_TYPES.map((code) => (
              <option key={code} value={code}>
                {DOC_TYPE_LABELS[code] || code}
              </option>
            ))}
          </select>
        </label>

        {result.status === "ready" && result.faculties.length > 0 && (
          <label className="report-field">
            <span>Khoa</span>
            <select value={state.faculty_id} onChange={(e) => onUpdate({ faculty_id: e.target.value })}>
              <option value="">Tất cả các khoa</option>
              {result.faculties.map((f) => (
                <option key={f.id} value={String(f.id)}>
                  {f.name}
                </option>
              ))}
            </select>
          </label>
        )}

        {hasFilters && (
          <button type="button" className="btn" onClick={() => onUpdate({ year: "", doc_type: "", faculty_id: "" })}>
            Xoá bộ lọc
          </button>
        )}
      </div>

      {result.status === "loading" && <Loading rows={4} />}
      {result.status === "error" && (
        <ErrorState title="Chưa tải được báo cáo S2" message={result.message} onRetry={() => setAttempt(attempt + 1)} />
      )}
      {result.status === "ready" && result.items.length === 0 && (
        <EmptyState title="Chưa có dữ liệu lượt mượn khớp bộ lọc" hint="Thử chọn năm khác hoặc xoá bộ lọc đang áp dụng.">
          {hasFilters && (
            <button type="button" className="btn btn--primary" onClick={() => onUpdate({ year: "", doc_type: "", faculty_id: "" })}>
              Xoá bộ lọc
            </button>
          )}
        </EmptyState>
      )}

      {result.status === "ready" && result.items.length > 0 && (
        <>
          <div className="report-summary">
            <span>
              Tổng lượt mượn: <strong className="tabular">{result.totalLoans.toLocaleString("vi-VN")}</strong>
            </span>
            <span>
              Số dòng tổng hợp: <strong className="tabular">{result.items.length}</strong>
            </span>
          </div>

          <div className="report-table-wrap">
            <table className="cern-table report-table">
              <thead>
                <tr>
                  <th>Tháng</th>
                  <th>Loại tài liệu</th>
                  <th>Khoa</th>
                  <th>Lượt mượn</th>
                  <th>Tỷ trọng</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row, idx) => {
                  const count = Number(row.loan_count) || 0;
                  const pct = Math.round((count / maxLoans) * 100);
                  return (
                    <tr key={`${row.month}-${row.doc_type}-${row.faculty_name}-${idx}`}>
                      <td data-label="Tháng" className="cern-table__mono tabular">
                        {row.month}
                      </td>
                      <td data-label="Loại tài liệu">{DOC_TYPE_LABELS[row.doc_type] || row.doc_type}</td>
                      <td data-label="Khoa">{row.faculty_name || "—"}</td>
                      <td data-label="Lượt mượn" className="tabular">
                        <strong>{count.toLocaleString("vi-VN")}</strong>
                      </td>
                      <td data-label="Tỷ trọng">
                        <div className="report-bar" aria-hidden="true">
                          <span className="report-bar__fill" style={{ width: `${pct}%` }} />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
