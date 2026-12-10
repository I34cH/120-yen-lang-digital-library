import { useEffect, useState } from "react";
import { Link } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { formatVnd } from "../borrowing/borrowingApi.js";
import "./backofficePages.css";

const WORKSPACE_MODULES = [
  {
    to: "/thu-thu/luu-thong",
    title: "Quầy lưu thông",
    desc: "Quét mã thẻ và mã vạch để mượn, trả, gia hạn, báo mất và thu phạt trực tiếp tại quầy.",
  },
  {
    to: "/thu-thu/ban-doc",
    title: "Bạn đọc & Thẻ",
    desc: "Duyệt tài khoản chờ kích hoạt, tạo thẻ tại quầy, gia hạn, khoá/mở và xác nhận ra trường.",
  },
  {
    to: "/thu-thu/tai-lieu",
    title: "Biên mục Tài liệu & Bản sao",
    desc: "Thêm đầu tài liệu, sinh mã vạch bản sao hàng loạt, tải tệp số hoá và hoàn tác chỉnh sửa.",
  },
  {
    to: "/thu-thu/giu-cho",
    title: "Giữ chỗ chờ lấy",
    desc: "Theo dõi bản sao đang giữ trên kệ, giao sách hoặc chuyển cho người kế tiếp khi quá hạn.",
  },
  {
    to: "/thu-thu/phieu-phat",
    title: "Phiếu phạt & Thu tiền",
    desc: "Thu tiền nhiều đợt, hoàn tiền khi tìm thấy sách mất và miễn phạt có lý do.",
  },
  {
    to: "/thu-thu/chuan-hoa",
    title: "Chuẩn hoá & Nhập Excel",
    desc: "Rà soát bản ghi thiếu thông tin, cập nhật hàng loạt và nhập danh mục từ tệp Excel/CSV.",
  },
];

// S1 Backoffice Overview Dashboard: live KPIs from GET /api/v1/reports/dashboard (no fake numbers).
export default function BackofficeHomePage() {
  const { user, token } = useAuth();
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    apiRequest("/api/v1/reports/dashboard", { token, signal: controller.signal })
      .then((data) => setState({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [token, attempt]);

  const kpis = state.status === "ready" ? state.data : null;

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>Tổng quan nghiệp vụ</h1>
          <p>Xin chào {user?.full_name || "thủ thư"}. Chỉ số vận hành trong ngày và lối tắt tới các phân hệ thư viện.</p>
        </div>
        <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
          Làm mới số liệu
        </button>
      </div>

      {state.status === "loading" && <Loading label="Đang tải số liệu tổng quan..." />}
      {state.status === "error" && (
        <ErrorState
          title="Chưa kết nối được dịch vụ tổng quan"
          message={state.message}
          retryLabel="Thử lại"
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}

      {kpis && (
        <div className="bo-kpi-grid" aria-label="Chỉ số vận hành trong ngày">
          <div className="bo-kpi">
            <span className="bo-kpi__label">Đang cho mượn</span>
            <span className="bo-kpi__value">{kpis.active_loans ?? 0}</span>
            <span className="bo-kpi__sub">Hôm nay: +{kpis.loans_today ?? 0} lượt</span>
          </div>
          <div className="bo-kpi bo-kpi--warn">
            <span className="bo-kpi__label">Đang quá hạn</span>
            <span className="bo-kpi__value">{kpis.overdue_items ?? 0}</span>
            <span className="bo-kpi__sub">Tổng nợ mở: {formatVnd(kpis.unpaid_fines_total ?? 0)}</span>
          </div>
          <div className="bo-kpi">
            <span className="bo-kpi__label">Giữ chỗ chờ lấy</span>
            <span className="bo-kpi__value">{kpis.ready_holds ?? 0}</span>
            <span className="bo-kpi__sub">Hàng chờ: {kpis.waiting_holds ?? 0}</span>
          </div>
          <div className="bo-kpi">
            <span className="bo-kpi__label">Thẻ chờ duyệt</span>
            <span className="bo-kpi__value">{kpis.pending_readers ?? 0}</span>
            <span className="bo-kpi__sub">Đề xuất mua mới: {kpis.new_purchase_requests ?? 0}</span>
          </div>
          <div className="bo-kpi">
            <span className="bo-kpi__label">Độ đầy đủ danh mục</span>
            <span className="bo-kpi__value">{kpis.avg_quality_score ?? 0}%</span>
            <span className="bo-kpi__sub">Cần chuẩn hoá: {kpis.incomplete_titles ?? 0} đầu</span>
          </div>
        </div>
      )}

      <div className="bo-cards">
        {WORKSPACE_MODULES.map((item) => (
          <article key={item.to} className="bo-card">
            <h2>{item.title}</h2>
            <p>{item.desc}</p>
            <Link className="btn" to={item.to}>
              Mở phân hệ
            </Link>
          </article>
        ))}
      </div>
    </section>
  );
}
