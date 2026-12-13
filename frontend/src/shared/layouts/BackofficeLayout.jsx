import { Link, NavLink, Outlet, useNavigate } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import Logo from "../components/Logo.jsx";
import ThemeSwitch from "../components/ThemeSwitch.jsx";
import { useSearchShortcut } from "../hooks/useSearchShortcut.js";
import "./backoffice.css";

const STAFF_GROUPS = [
  {
    heading: "Lưu thông",
    items: [
      { to: "/thu-thu", label: "Tổng quan", end: true },
      { to: "/thu-thu/luu-thong", label: "Quầy lưu thông" },
      { to: "/thu-thu/ban-doc", label: "Bạn đọc & Thẻ" },
      { to: "/thu-thu/giu-cho", label: "Giữ chỗ chờ lấy" },
      { to: "/thu-thu/phieu-phat", label: "Phiếu phạt & Thu tiền" },
    ],
  },
  {
    heading: "Biên mục & Dữ liệu",
    items: [
      { to: "/thu-thu/tai-lieu", label: "Tài liệu & Bản sao" },
      { to: "/thu-thu/chuan-hoa", label: "Hàng đợi chuẩn hoá" },
      { to: "/thu-thu/nhap-excel", label: "Nhập Excel" },
    ],
  },
  {
    heading: "Thống kê",
    items: [{ to: "/thu-thu/bao-cao", label: "Báo cáo & Thống kê" }],
  },
];

const ADMIN_GROUP = {
  heading: "Quản trị (Admin)",
  items: [
    { to: "/thu-thu/quan-tri/nhan-vien", label: "Tài khoản nhân viên" },
    { to: "/thu-thu/quan-tri/chinh-sach", label: "Chính sách bạn đọc" },
    { to: "/thu-thu/quan-tri/gop-trung", label: "Gộp trùng danh mục" },
    { to: "/thu-thu/quan-tri/nhat-ky", label: "Nhật ký thay đổi" },
  ],
};

// Modern academic Backoffice shell: Vietnamese-only staff workspace,
// deep-navy topbar, structured left sidebar, fluid workspace container.
export default function BackofficeLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const isAdmin = user?.role === "admin";
  useSearchShortcut();
  const groups = isAdmin ? [...STAFF_GROUPS, ADMIN_GROUP] : STAFF_GROUPS;

  function handleLogout() {
    logout();
    navigate("/dang-nhap", { replace: true });
  }

  return (
    <div className="bo-shell">
      <header className="bo-topbar">
        <div className="bo-topbar__left">
          <Link to="/thu-thu" className="bo-topbar__brand">
            <Logo />
          </Link>
          <span className="bo-topbar__env">Nghiệp vụ Thủ thư</span>
        </div>

        <div className="bo-topbar__right">
          <Link to="/tra-cuu" className="bo-topbar__link">
            Về cổng Tra cứu
          </Link>
          <ThemeSwitch />
          {user && (
            <span className="bo-topbar__user">
              <strong>{user.full_name || user.email}</strong>
              <span className="bo-topbar__role">{isAdmin ? "Admin" : "Thủ thư"}</span>
            </span>
          )}
          <button type="button" className="bo-topbar__logout" onClick={handleLogout}>
            Đăng xuất
          </button>
        </div>
      </header>

      <div className="backoffice">
        <aside className="bo-sidebar" aria-label="Menu nghiệp vụ thư viện">
          {groups.map((group) => (
            <div key={group.heading} className="bo-menu-group">
              <p className="bo-menu-group__heading">{group.heading}</p>
              <ul className="bo-menu">
                {group.items.map((item) => (
                  <li key={item.to}>
                    <NavLink to={item.to} end={item.end}>
                      {item.label}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </aside>

        <main id="main" className="bo-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
