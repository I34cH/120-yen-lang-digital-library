import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";

const WORKSPACE_MODULES = [
  {
    to: "/thu-thu/luu-thong",
    title: "Quầy lưu thông (L1 / L2)",
    desc: "Quét mã thẻ bạn đọc và mã vạch bản sao để mượn, trả, gia hạn, thu phạt và xử lý tranh chấp 409.",
  },
  {
    to: "/thu-thu/chuan-hoa",
    title: "Hàng đợi chuẩn hoá (L3)",
    desc: "Rà soát bản ghi thiếu trường từ v_title_quality, sửa hàng loạt và đối chiếu nguồn nhập Excel.",
  },
  {
    to: "/thu-thu/bao-cao",
    title: "Báo cáo thống kê (S2 · S3 · Q1)",
    desc: "Theo dõi lượt mượn theo tháng × loại × khoa, danh sách quá hạn kèm nợ và tiến độ làm sạch dữ liệu.",
  },
];

// Initial Backoffice overview shell (no fake KPI numbers until S1 API is available).
export default function BackofficeHomePage({ title = "Tổng quan nghiệp vụ (S1)", subtitle }) {
  const { user } = useAuth();
  const lead =
    subtitle ||
    `Xin chào ${user?.full_name || "thủ thư"}. Các mô-đun nghiệp vụ sẽ hiển thị dữ liệu trực tiếp khi kết nối API Backend tương ứng.`;

  return (
    <section>
      <div className="bo-page-head">
        <div>
          <h1>{title}</h1>
          <p>{lead}</p>
        </div>
      </div>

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
