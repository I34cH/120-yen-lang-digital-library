import { Route, Routes } from "react-router";
import BackofficeLayout from "./shared/layouts/BackofficeLayout.jsx";
import PublicLayout from "./shared/layouts/PublicLayout.jsx";
import LoginPage from "./features/auth/LoginPage.jsx";
import ProtectedRoute from "./features/auth/ProtectedRoute.jsx";
import RegisterPage from "./features/auth/RegisterPage.jsx";
import { STAFF_ROLES } from "./features/auth/authApi.js";
import BackofficeHomePage from "./features/backoffice/BackofficeHomePage.jsx";
import CirculationDeskPage from "./features/borrowing/CirculationDeskPage.jsx";
import DocumentDetailPage from "./features/catalog/DocumentDetailPage.jsx";
import SearchPage from "./features/catalog/SearchPage.jsx";
import ReportsPage from "./features/reports/ReportsPage.jsx";
import AboutPage from "./features/site/AboutPage.jsx";
import ContactPage from "./features/site/ContactPage.jsx";
import HomePage from "./features/site/HomePage.jsx";
import NotFoundPage from "./features/site/NotFoundPage.jsx";
import ServicesPage from "./features/site/ServicesPage.jsx";

export default function App() {
  return (
    <Routes>
      <Route element={<PublicLayout />}>
        <Route index element={<HomePage />} />
        <Route path="gioi-thieu" element={<AboutPage />} />
        <Route path="dich-vu" element={<ServicesPage />} />
        <Route path="tra-cuu" element={<SearchPage />} />
        <Route path="tai-lieu/:id" element={<DocumentDetailPage />} />
        <Route path="lien-he" element={<ContactPage />} />
        <Route path="dang-nhap" element={<LoginPage />} />
        <Route path="dang-ky" element={<RegisterPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>

      <Route
        path="thu-thu"
        element={
          <ProtectedRoute allowedRoles={STAFF_ROLES}>
            <BackofficeLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<BackofficeHomePage />} />
        <Route path="luu-thong" element={<CirculationDeskPage />} />
        <Route path="ban-doc" element={<BackofficeHomePage title="Quản lý bạn đọc & thẻ" />} />
        <Route path="giu-cho" element={<BackofficeHomePage title="Giữ chỗ chờ lấy" />} />
        <Route path="phieu-phat" element={<BackofficeHomePage title="Phiếu phạt & thu tiền" />} />
        <Route path="tai-lieu" element={<BackofficeHomePage title="Quản lý tài liệu & bản sao" />} />
        <Route path="chuan-hoa" element={<BackofficeHomePage title="Hàng đợi chuẩn hoá dữ liệu (L3)" />} />
        <Route path="nhap-excel" element={<BackofficeHomePage title="Nhập danh mục từ Excel" />} />
        <Route path="bao-cao" element={<ReportsPage />} />
        <Route
          path="quan-tri/*"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <BackofficeHomePage title="Quản trị hệ thống (Admin)" />
            </ProtectedRoute>
          }
        />
      </Route>
    </Routes>
  );
}
