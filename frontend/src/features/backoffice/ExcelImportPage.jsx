import { useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { uploadExcelImport, validateImportFile } from "./curationApi.js";
import "../borrowing/borrowing.css";
import "../reports/reports.css";

// Flow L3 (M4a): Upload Excel/CSV (<= 5MB) and review per-row import statuses.
export default function ExcelImportPage() {
  const { token } = useAuth();
  const { notify } = useToast();

  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [batch, setBatch] = useState(null);
  const [statusFilter, setStatusFilter] = useState("all");

  function handlePickFile(event) {
    const picked = event.target.files?.[0] || null;
    setFile(picked);
    setFileError(picked ? validateImportFile(picked) : "");
  }

  async function handleUpload(event) {
    event.preventDefault();
    if (submitting) return;
    const err = validateImportFile(file);
    setFileError(err);
    if (err) return;

    setSubmitting(true);
    try {
      const data = await uploadExcelImport(file, token);
      setBatch(data);
      notify({
        kind: "success",
        title: "Đã hoàn tất nhập lô Excel",
        message: `Nhập mới: ${data?.summary?.imported ?? 0} · Cảnh báo: ${data?.summary?.warning ?? 0}`,
      });
    } catch (error) {
      setFileError(error.message);
      notify({ kind: "error", title: "Nhập Excel không thành công", message: error.message });
    } finally {
      setSubmitting(false);
    }
  }

  const rows = Array.isArray(batch?.rows) ? batch.rows : [];
  const filteredRows = statusFilter === "all" ? rows : rows.filter((r) => r.status === statusFilter);

  return (
    <section className="report-pane">
      <div className="bo-page-head">
        <div>
          <h1>Nhập danh mục từ Excel / CSV (Luồng L3)</h1>
          <p>Hỗ trợ tệp .xlsx hoặc .csv tối đa 5 MB. Hệ thống chuẩn hoá trường và báo chi tiết từng dòng lỗi mà không làm hỏng cả lô.</p>
        </div>
      </div>

      <form className="desk-card" onSubmit={handleUpload}>
        <h2>Tải tệp danh mục lên hệ thống</h2>
        {fileError && (
          <div className="form-alert form-alert--error" role="alert">
            {fileError}
          </div>
        )}
        <div className="form-field">
          <label htmlFor="excel-file">Chọn tệp (.xlsx hoặc .csv, tối đa 5 MB)</label>
          <input id="excel-file" type="file" accept=".xlsx,.csv" onChange={handlePickFile} />
        </div>
        <button type="submit" className="btn btn--primary" disabled={submitting || !file || Boolean(fileError)}>
          {submitting ? "Đang phân tích và nhập dữ liệu…" : "Tải lên & Nhập danh mục"}
        </button>
      </form>

      {batch && (
        <div className="report-pane">
          <dl className="desk-kpis">
            <div>
              <dt>Đã nhập (imported)</dt>
              <dd className="tabular">{batch.summary?.imported ?? 0}</dd>
            </div>
            <div>
              <dt>Cảnh báo thiếu trường (warning)</dt>
              <dd className="tabular">{batch.summary?.warning ?? 0}</dd>
            </div>
            <div>
              <dt>Bỏ qua / Từ chối (skipped / rejected)</dt>
              <dd className="tabular">
                {(batch.summary?.skipped ?? 0) + (batch.summary?.rejected ?? 0)}
              </dd>
            </div>
          </dl>

          <div className="report-filters">
            <label className="report-field">
              <span>Lọc kết quả từng dòng</span>
              <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">Tất cả ({rows.length})</option>
                <option value="imported">imported</option>
                <option value="warning">warning</option>
                <option value="skipped">skipped</option>
                <option value="rejected">rejected</option>
              </select>
            </label>
          </div>

          <div className="report-table-wrap">
            <table className="cern-table report-table">
              <thead>
                <tr>
                  <th>Dòng</th>
                  <th>Sheet</th>
                  <th>Kết quả</th>
                  <th>Lý do / Ghi chú</th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr key={`${row.row_no}-${idx}`}>
                    <td data-label="Dòng" className="tabular">
                      #{row.row_no}
                    </td>
                    <td data-label="Sheet">{row.sheet_name || "—"}</td>
                    <td data-label="Kết quả">
                      <span
                        className={`badge badge--${
                          row.status === "imported" ? "available" : row.status === "warning" ? "out" : "unavailable"
                        }`}
                      >
                        {row.status}
                      </span>
                    </td>
                    <td data-label="Lý do">{row.reason || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}
