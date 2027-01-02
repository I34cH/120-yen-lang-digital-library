import { Suspense, lazy } from "react";
import { Route, Routes } from "react-router";
import PublicLayout from "./shared/layouts/PublicLayout.jsx";
import ErrorBoundary from "./shared/components/ErrorBoundary.jsx";
import { Loading } from "./shared/components/States.jsx";
import { useLanguage } from "./core/i18n/LanguageContext.jsx";
import ProtectedRoute from "./features/auth/ProtectedRoute.jsx";
import { READER_ROLES, STAFF_ROLES } from "./features/auth/authApi.js";
import HomePage from "./features/site/HomePage.jsx";

// Route-level code splitting: keeps public catalog initial bundle lightweight
// while loading Auth, Reader Portal, and Backoffice chunks on demand.
const AboutPage = lazy(() => import("./features/site/AboutPage.jsx"));
const ServicesPage = lazy(() => import("./features/site/ServicesPage.jsx"));
const ContactPage = lazy(() => import("./features/site/ContactPage.jsx"));
const NotFoundPage = lazy(() => import("./features/site/NotFoundPage.jsx"));
const SearchPage = lazy(() => import("./features/catalog/SearchPage.jsx"));
const DocumentDetailPage = lazy(() => import("./features/catalog/DocumentDetailPage.jsx"));
const LoginPage = lazy(() => import("./features/auth/LoginPage.jsx"));
const RegisterPage = lazy(() => import("./features/auth/RegisterPage.jsx"));
const ChangePasswordPage = lazy(() => import("./features/auth/ChangePasswordPage.jsx"));
const ReaderPortalPage = lazy(() => import("./features/reader/ReaderPortalPage.jsx"));

const BackofficeLayout = lazy(() => import("./shared/layouts/BackofficeLayout.jsx"));
const BackofficeHomePage = lazy(() => import("./features/backoffice/BackofficeHomePage.jsx"));
const CirculationDeskPage = lazy(() => import("./features/borrowing/CirculationDeskPage.jsx"));
const ReadersManagementPage = lazy(() => import("./features/backoffice/ReadersManagementPage.jsx"));
const ReservationsPage = lazy(() => import("./features/backoffice/ReservationsPage.jsx"));
const FinesManagementPage = lazy(() => import("./features/backoffice/FinesManagementPage.jsx"));
const CatalogManagementPage = lazy(() => import("./features/backoffice/CatalogManagementPage.jsx"));
const DataQualityQueuePage = lazy(() => import("./features/backoffice/DataQualityQueuePage.jsx"));
const ExcelImportPage = lazy(() => import("./features/backoffice/ExcelImportPage.jsx"));
// pha2-thu-thu
const ReferenceDataPage = lazy(() => import("./features/backoffice/ReferenceDataPage.jsx"));
const PurchaseRequestsPage = lazy(() => import("./features/backoffice/PurchaseRequestsPage.jsx"));
const ReportsPage = lazy(() => import("./features/reports/ReportsPage.jsx"));
const AdminManagementPage = lazy(() => import("./features/backoffice/AdminManagementPage.jsx"));

function RouteLoadingFallback() {
  const { t } = useLanguage();
  return <Loading label={t("state.loadingPage")} />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <Suspense fallback={<RouteLoadingFallback />}>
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
            {/* pha2-ban-doc */}
            <Route
              path="tai-khoan"
              element={
                <ProtectedRoute allowedRoles={READER_ROLES}>
                  <ReaderPortalPage />
                </ProtectedRoute>
              }
            />
            <Route path="*" element={<NotFoundPage />} />
          </Route>

          <Route
            path="thu-thu"
            element={
              <ProtectedRoute allowedRoles={STAFF_ROLES} standalone>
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
            {/* pha2-thu-thu */}
            <Route path="danh-muc" element={<ReferenceDataPage />} />
            <Route path="de-xuat-mua" element={<PurchaseRequestsPage />} />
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
      </Suspense>
    </ErrorBoundary>
  );
}
