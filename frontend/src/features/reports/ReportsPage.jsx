import { useSearchParams } from "react-router";
import S2LoanSummaryTab from "./S2LoanSummaryTab.jsx";
import S3OverdueDebtTab from "./S3OverdueDebtTab.jsx";
import { readReportState, toReportSearchParams } from "./reportsApi.js";
import "./reports.css";

// Mandatory Course Reports screen (/thu-thu/bao-cao):
// URL-synced tabs for S2 (Loans by month x type x faculty) & S3 (Overdue items + reader debt).
export default function ReportsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const state = readReportState(searchParams);

  function update(changes) {
    const next = { ...state, ...changes };
    setSearchParams(toReportSearchParams(next), { replace: true });
  }

  return (
    <section className="reports-page">
      <div className="bo-page-head">
        <div>
          <h1>Báo cáo thống kê từ CSDL (S2 · S3)</h1>
          <p>Dữ liệu tổng hợp trực tiếp từ truy vấn SQL nhiều bảng và view nợ bạn đọc (v_reader_debt).</p>
        </div>
      </div>

      <div className="detail-tabs__nav" role="tablist" aria-label="Danh sách báo cáo thống kê">
        <button
          type="button"
          role="tab"
          aria-selected={state.report === "s2"}
          className={state.report === "s2" ? "detail-tabs__btn is-active" : "detail-tabs__btn"}
          onClick={() => update({ report: "s2", page: 1 })}
        >
          S2 · Lượt mượn theo tháng × loại × khoa
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={state.report === "s3"}
          className={state.report === "s3" ? "detail-tabs__btn is-active" : "detail-tabs__btn"}
          onClick={() => update({ report: "s3", page: 1 })}
        >
          S3 · Quá hạn kèm tổng nợ bạn đọc
        </button>
      </div>

      <div className="detail-tabs__panel">
        {state.report === "s2" ? (
          <S2LoanSummaryTab state={state} onUpdate={update} />
        ) : (
          <S3OverdueDebtTab state={state} onUpdate={update} />
        )}
      </div>
    </section>
  );
}
