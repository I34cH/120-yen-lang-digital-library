import { useState } from "react";
import { Link } from "react-router";
import { apiDownloadFile, buildApiUrl } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import {
  localizeAcademicMeta,
  localizeCategory,
  localizeContributorName,
  localizeLanguage,
  localizePublisher,
} from "../../core/i18n/localizeTaxonomy.js";
import { useToast } from "../../shared/components/ToastContext.jsx";
import {
  COPY_STATUSES,
  DETAIL_TABS,
  THESIS_DOC_TYPES,
  canDownloadFile,
  filterDownloadableFiles,
  formatFileSize,
  formatShortDate,
  groupCopiesByShelf,
  resolveFileDownloadPath,
} from "./documentDetailApi.js";
import { DOC_TYPES } from "./docTypes.js";

function renderCopyStatus(status, t) {
  const safe = COPY_STATUSES.includes(status) ? status : "lost";
  const badgeVariant =
    safe === "available"
      ? "available"
      : safe === "on_loan" || safe === "on_hold"
        ? "out"
        : "unavailable";
  return <span className={`badge badge--${badgeVariant}`}>{t(`copyStatus.${safe}`)}</span>;
}

// URL-synced underlined tabs (Holdings / Bibliographic details / Digital files).
export default function DocumentDetailTabs({ doc, activeTab, onSelectTab, lang, t }) {
  const { isAuthenticated, token } = useAuth();
  const { notify } = useToast();
  const [downloadingId, setDownloadingId] = useState(null);

  const shelfGroups = groupCopiesByShelf(doc.copies);
  const activeCopyCount = shelfGroups.reduce((sum, group) => sum + group.items.length, 0);
  const files = filterDownloadableFiles(doc.files);
  const isThesis = THESIS_DOC_TYPES.includes(doc.doc_type);
  const typeLabel = DOC_TYPES.includes(doc.doc_type) ? t(`docType.${doc.doc_type}`) : doc.doc_type;

  async function handleMemberDownload(file, downloadPath) {
    setDownloadingId(file.id);
    try {
      await apiDownloadFile(downloadPath, { token, filename: file.original_name });
    } catch (error) {
      notify({
        kind: "error",
        title: t("detail.files.downloadError"),
        message: error.message,
      });
    } finally {
      setDownloadingId(null);
    }
  }

  const contributorsByRole = (role) =>
    (doc.contributors || [])
      .filter((person) => person.role === role)
      .map((person) => localizeContributorName(person.name, lang))
      .join(", ");

  const metadataRows = [
    { label: t("detail.meta.docType"), value: typeLabel },
    { label: t("detail.meta.callNumber"), value: doc.call_number, mono: true },
    { label: t("detail.meta.authors"), value: contributorsByRole("author") },
    { label: t("detail.meta.supervisors"), value: contributorsByRole("supervisor") },
    { label: t("detail.meta.editors"), value: contributorsByRole("editor") },
    { label: t("detail.meta.publisher"), value: localizePublisher(doc.publisher, lang) },
    { label: t("detail.meta.year"), value: doc.pub_year || doc.pub_year_raw, tabular: true },
    { label: t("detail.meta.isbn"), value: doc.isbn, mono: true },
    { label: t("detail.meta.language"), value: localizeLanguage(doc.language, lang) },
    { label: t("detail.meta.categories"), value: (doc.categories || []).map((c) => localizeCategory(c, lang)).join(" · ") },
    ...(isThesis
      ? [
          { label: t("detail.meta.degreeLevel"), value: localizeAcademicMeta(doc.degree_level, lang) },
          {
            label: t("detail.meta.programType"),
            value: localizeAcademicMeta(doc.education_system || doc.program_type, lang),
          },
          { label: t("detail.meta.cohort"), value: doc.cohort, tabular: true },
          { label: t("detail.meta.surveyOrg"), value: doc.survey_org },
        ]
      : []),
  ].filter((row) => Boolean(row.value));

  const tabCounts = { copies: activeCopyCount, details: null, files: files.length };

  return (
    <section className="detail-tabs" aria-label={t("detail.tabs.label")}>
      <div className="detail-tabs__nav" role="tablist">
        {DETAIL_TABS.map((tab) => {
          const isActive = activeTab === tab;
          const count = tabCounts[tab];
          return (
            <button
              key={tab}
              type="button"
              role="tab"
              id={`tab-${tab}`}
              aria-selected={isActive}
              aria-controls={`panel-${tab}`}
              className={isActive ? "detail-tabs__btn is-active" : "detail-tabs__btn"}
              onClick={() => onSelectTab(tab)}
            >
              <span>{t(`detail.tabs.${tab}`)}</span>
              {count !== null && <span className="detail-tabs__count tabular">{count}</span>}
            </button>
          );
        })}
      </div>

      {activeTab === "copies" && (
        <div role="tabpanel" id="panel-copies" aria-labelledby="tab-copies" className="detail-tabs__panel">
          {shelfGroups.length === 0 ? (
            <p className="detail-empty">{t("detail.copies.empty")}</p>
          ) : (
            <div className="holdings-groups">
              {shelfGroups.map((group) => (
                <div key={group.shelf || "unassigned"} className="holdings-group">
                  <h3 className="holdings-group__title tabular">
                    {group.shelf ? t("search.shelf", { value: group.shelf }) : t("detail.copies.unassignedShelf")}
                  </h3>
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("detail.copies.barcode")}</th>
                        <th>{t("detail.copies.circulation")}</th>
                        <th>{t("detail.copies.status")}</th>
                        <th>{t("detail.copies.dueAt")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {group.items.map((copy) => (
                        <tr key={copy.id || copy.barcode}>
                          <td data-label={t("detail.copies.barcode")} className="data-table__mono tabular">
                            {copy.barcode}
                          </td>
                          <td data-label={t("detail.copies.circulation")}>
                            {t(copy.circulation_type === "reference" ? "detail.copies.ref" : "detail.copies.lend")}
                          </td>
                          <td data-label={t("detail.copies.status")}>{renderCopyStatus(copy.status, t)}</td>
                          <td data-label={t("detail.copies.dueAt")} className="tabular">
                            {formatShortDate(copy.due_at) || "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "details" && (
        <div role="tabpanel" id="panel-details" aria-labelledby="tab-details" className="detail-tabs__panel">
          {metadataRows.length === 0 ? (
            <p className="detail-empty">{t("detail.meta.empty")}</p>
          ) : (
            <dl className="metadata-table">
              {metadataRows.map((row) => (
                <div key={row.label} className="metadata-table__row">
                  <dt>{row.label}</dt>
                  <dd className={[row.mono && "data-table__mono", row.tabular && "tabular"].filter(Boolean).join(" ") || undefined}>
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}

      {activeTab === "files" && (
        <div role="tabpanel" id="panel-files" aria-labelledby="tab-files" className="detail-tabs__panel">
          {files.length === 0 ? (
            <p className="detail-empty">{t("detail.files.empty")}</p>
          ) : (
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("detail.files.kind")}</th>
                  <th>{t("detail.files.name")}</th>
                  <th>{t("detail.files.size")}</th>
                  <th>{t("detail.files.access")}</th>
                  <th>{t("detail.files.action")}</th>
                </tr>
              </thead>
              <tbody>
                {files.map((file) => {
                  const isPublic = file.access_level === "public";
                  const downloadPath = resolveFileDownloadPath(file, doc.id);
                  const allowed = canDownloadFile(file, isAuthenticated);

                  return (
                    <tr key={file.id}>
                      <td data-label={t("detail.files.kind")}>{t(`fileKind.${file.kind}`)}</td>
                      <td data-label={t("detail.files.name")} className="data-table__break">
                        {file.original_name}
                      </td>
                      <td data-label={t("detail.files.size")} className="tabular">
                        {formatFileSize(file.file_size ?? file.size, lang) || "—"}
                      </td>
                      <td data-label={t("detail.files.access")}>
                        <span className={`badge badge--${isPublic ? "available" : "reference"}`}>
                          {t(`accessLevel.${isPublic ? "public" : "member"}`)}
                        </span>
                      </td>
                      <td data-label={t("detail.files.action")}>
                        {isPublic && downloadPath ? (
                          <a
                            className="btn detail-file-btn"
                            href={buildApiUrl(downloadPath)}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            {t("detail.files.download")}
                          </a>
                        ) : allowed ? (
                          <button
                            type="button"
                            className="btn detail-file-btn"
                            disabled={downloadingId === file.id}
                            onClick={() => handleMemberDownload(file, downloadPath)}
                          >
                            {downloadingId === file.id ? t("detail.files.downloading") : t("detail.files.download")}
                          </button>
                        ) : (
                          <Link className="circulation-files__signin" to="/dang-nhap">
                            {t("detail.files.signInToDownload")}
                          </Link>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      )}
    </section>
  );
}
