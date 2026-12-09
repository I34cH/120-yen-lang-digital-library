import { Route, Routes } from "react-router";
import PublicLayout from "./shared/layouts/PublicLayout.jsx";
import HomePage from "./features/site/HomePage.jsx";
import AboutPage from "./features/site/AboutPage.jsx";
import ServicesPage from "./features/site/ServicesPage.jsx";
import ContactPage from "./features/site/ContactPage.jsx";
import NotFoundPage from "./features/site/NotFoundPage.jsx";
import DocumentDetailPage from "./features/catalog/DocumentDetailPage.jsx";
import SearchPage from "./features/catalog/SearchPage.jsx";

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
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
