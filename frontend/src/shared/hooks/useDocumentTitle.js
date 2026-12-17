import { useEffect } from "react";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import {
  formatDocumentTitle,
  resolveBackofficeRouteTitle,
  resolvePublicRouteTitle,
} from "../utils/documentTitle.js";

export { formatDocumentTitle, resolveBackofficeRouteTitle, resolvePublicRouteTitle };

export function useDocumentTitle(pageTitle) {
  const { t } = useLanguage();
  const brand = t("brand");

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.title = formatDocumentTitle(pageTitle, brand);
  }, [pageTitle, brand]);
}
