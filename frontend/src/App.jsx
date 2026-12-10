import { Route, Routes } from "react-router";
import BackofficeLayout from "./shared/layouts/BackofficeLayout.jsx";
import PublicLayout from "./shared/layouts/PublicLayout.jsx";
import ChangePasswordPage from "./features/auth/ChangePasswordPage.jsx";
import LoginPage from "./features/auth/LoginPage.jsx";
import ProtectedRoute from "./features/auth/ProtectedRoute.jsx";
import RegisterPage from "./features/auth/RegisterPage.jsx";
import { STAFF_ROLES } from "./features/auth/authApi.js";
import AdminManagementPage from "./features/backoffice/AdminManagementPage.jsx";
import BackofficeHomePage from "./features/backoffice/BackofficeHomePage.jsx";
import CatalogManagementPage from "./features/backoffice/CatalogManagementPage.jsx";
import DataQualityQueuePage from "./features/backoffice/DataQualityQueuePage.jsx";
import ExcelImportPage from "./features/backoffice/ExcelImportPage.jsx";
import FinesManagementPage from "./features/backoffice/FinesManagementPage.jsx";
import ReadersManagementPage from "./features/backoffice/ReadersManagementPage.jsx";
import ReservationsPage from "./features/backoffice/ReservationsPage.jsx";
import CirculationDeskPage from "./features/borrowing/CirculationDeskPage.jsx";
import DocumentDetailPage from "./features/catalog/DocumentDetailPage.jsx";
import SearchPage from "./features/catalog/SearchPage.jsx";
import ReaderPortalPage from "./features/reader/ReaderPortalPage.jsx";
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
        <Route
          path="doi-mat-khau"
          element={
            <ProtectedRoute>
              <ChangePasswordPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="tai-khoan"
          element={
            <ProtectedRoute>
              <ReaderPortalPage />
            </ProtectedRoute>
          }
        />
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
        <Route path="ban-doc" element={<ReadersManagementPage />} />
        <Route path="giu-cho" element={<ReservationsPage />} />
        <Route path="phieu-phat" element={<FinesManagementPage />} />
        <Route path="tai-lieu" element={<CatalogManagementPage />} />
        <Route path="chuan-hoa" element={<DataQualityQueuePage />} />
        <Route path="nhap-excel" element={<ExcelImportPage />} />
        <Route path="bao-cao" element={<ReportsPage />} />
        <Route
          path="quan-tri"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminManagementPage />
            </ProtectedRoute>
          }
        />
        <Route
          path="quan-tri/:section"
          element={
            <ProtectedRoute allowedRoles={["admin"]}>
              <AdminManagementPage />
            </ProtectedRoute>
          }
        />
      </Route>
    </Routes>
  );
}
