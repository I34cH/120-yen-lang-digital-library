import { useEffect, useState } from "react";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import PageControls from "../catalog/PageControls.jsx";
import { REPORT_PAGE_SIZE, buildS3Path } from "./reportsApi.js";

// Report S3: Overdue items paired with live reader debt (v_reader_debt, paginated).
export default function S3OverdueDebtTab({ state, onUpdate }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const requestPath = buildS3Path(state);
  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(requestPath, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error("Phản hồi báo cáo S3 không đúng định dạng.");
        setResult({
          status: "ready",
          items: data.items,
          total: Number(data.total) || 0,
          faculties: Array.isArray(data.faculties) ? data.faculties : [],
        });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [requestPath, token, attempt]);

  const pages = result.status === "ready" ? Math.max(1, Math.ceil(result.total / REPORT_PAGE_SIZE)) : 1;
  const hasFilters = Boolean(state.faculty_id || state.min_days_late);

  return (
    <div className="report-pane">
      <div className="report-filters">
        <label className="report-field">
          <span>Số ngày trễ tối thiểu</span>
          <input
            type="number"
            min="1"
            className="tabular"
            placeholder="VD: 7"
            value={state.min_days_late}
            onChange={(e) => onUpdate({ min_days_late: e.target.value, page: 1 })}
          />
        </label>

        {result.status === "ready" && result.faculties.length > 0 && (
          <label className="report-field">
            <span>Khoa</span>
            <select value={state.faculty_id} onChange={(e) => onUpdate({ faculty_id: e.target.value, page: 1 })}>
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
          <button type="button" className="btn" onClick={() => onUpdate({ faculty_id: "", min_days_late: "", page: 1 })}>
            Xoá bộ lọc
          </button>
        )}
      </div>

      {result.status === "loading" && <Loading rows={4} />}
      {result.status === "error" && (
        <ErrorState title="Chưa tải được báo cáo S3" message={result.message} onRetry={() => setAttempt(attempt + 1)} />
      )}
      {result.status === "ready" && result.items.length === 0 && (
        <EmptyState title="Không có lượt mượn quá hạn nào" hint="Tất cả bản sao thuộc phạm vi lọc hiện đang trong hạn trả.">
          {hasFilters && (
            <button type="button" className="btn btn--primary" onClick={() => onUpdate({ faculty_id: "", min_days_late: "", page: 1 })}>
              Xoá bộ lọc
            </button>
          )}
        </EmptyState>
      )}

      {result.status === "ready" && result.items.length > 0 && (
        <>
          <div className="report-summary">
            <span>
              Tổng lượt quá hạn: <strong className="tabular">{result.total.toLocaleString("vi-VN")}</strong>
            </span>
          </div>

          <div className="report-table-wrap">
            <table className="cern-table report-table">
              <thead>
                <tr>
                  <th>Mã thẻ</th>
                  <th>Bạn đọc</th>
                  <th>Khoa</th>
                  <th>Tài liệu &amp; Mã vạch</th>
                  <th>Hạn trả</th>
                  <th>Trễ hạn</th>
                  <th>Tổng nợ bạn đọc</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((row) => (
                  <tr key={row.loan_item_id || `${row.card_no}-${row.barcode}`}>
                    <td data-label="Mã thẻ" className="cern-table__mono tabular">
                      {row.card_no}
                    </td>
                    <td data-label="Bạn đọc">{row.reader_name}</td>
                    <td data-label="Khoa">{row.faculty_name || "—"}</td>
                    <td data-label="Tài liệu" className="cern-table__break">
                      <strong>{row.title}</strong>
                      <div className="cern-table__mono tabular">{row.barcode}</div>
                    </td>
                    <td data-label="Hạn trả" className="tabular">
                      {formatShortDate(row.due_at) || "—"}
                    </td>
                    <td data-label="Trễ hạn">
                      <span className="badge badge--unavailable tabular">{row.days_overdue} ngày</span>
                    </td>
                    <td data-label="Tổng nợ" className="tabular">
                      <strong>{formatVnd(row.reader_debt)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="results__footer">
            <span className="results__page-label tabular">
              Trang {state.page} / {pages}
            </span>
            <PageControls page={state.page} pages={pages} onChange={(nextPage) => onUpdate({ page: nextPage })} t={t} />
          </div>
        </>
      )}
    </div>
  );
}
