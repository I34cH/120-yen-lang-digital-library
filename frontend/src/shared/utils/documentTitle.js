const PUBLIC_TITLE_KEYS = {
  "/": "nav.home",
  "/gioi-thieu": "nav.about",
  "/dich-vu": "nav.services",
  "/tra-cuu": "nav.search",
  "/lien-he": "nav.contact",
  "/dang-nhap": "nav.login",
  "/dang-ky": "nav.register",
  "/doi-mat-khau": "auth.changePw.title",
  "/tai-khoan": "nav.account",
};

const BACKOFFICE_TITLE_KEYS = {
  "/thu-thu": "bo.nav.overview",
  "/thu-thu/luu-thong": "bo.nav.desk",
  "/thu-thu/ban-doc": "bo.nav.readers",
  "/thu-thu/giu-cho": "bo.nav.reservations",
  "/thu-thu/phieu-phat": "bo.nav.fines",
  "/thu-thu/tai-lieu": "bo.nav.catalog",
  "/thu-thu/danh-muc": "bo.nav.referenceData",
  "/thu-thu/chuan-hoa": "bo.nav.quality",
  "/thu-thu/nhap-excel": "bo.nav.import",
  "/thu-thu/de-xuat-mua": "bo.nav.purchaseRequests",
  "/thu-thu/bao-cao": "bo.nav.reports",
  "/thu-thu/quan-tri": "bo.group.admin",
  "/thu-thu/quan-tri/nhan-vien": "bo.nav.adminStaff",
  "/thu-thu/quan-tri/chinh-sach": "bo.nav.adminPolicy",
  "/thu-thu/quan-tri/gop-trung": "bo.nav.adminDuplicates",
  "/thu-thu/quan-tri/nhat-ky": "bo.nav.adminAudit",
};

export function formatDocumentTitle(pageTitle, brand) {
  const cleanBrand = String(brand || "").trim();
  const cleanPage = String(pageTitle || "").trim();
  if (!cleanPage) return cleanBrand;
  if (!cleanBrand || cleanPage.toLowerCase() === cleanBrand.toLowerCase()) return cleanPage;
  return `${cleanPage} | ${cleanBrand}`;
}

export function resolvePublicRouteTitle(pathname, search, t) {
  const normalized = pathname !== "/" ? pathname.replace(/\/+$/, "") : "/";
  if (normalized === "/tra-cuu") {
    const keyword = new URLSearchParams(search || "").get("q")?.trim();
    if (keyword) return `${t("nav.search")}: ${keyword}`;
  }
  const key = PUBLIC_TITLE_KEYS[normalized];
  if (key) return t(key);
  if (normalized.startsWith("/tai-lieu/")) return t("detail.current");
  return t("notFound.title");
}

export function resolveBackofficeRouteTitle(pathname, t) {
  const normalized = pathname.replace(/\/+$/, "") || "/thu-thu";
  const key = BACKOFFICE_TITLE_KEYS[normalized];
  return key ? t(key) : t("bo.env");
}
