import { apiDownloadFile } from "../../../core/apiClient.js";
import { Loading } from "../../../shared/components/States.jsx";
import { formatFileSize, resolveFileDownloadPath } from "../../catalog/documentDetailApi.js";
import { toFriendlyErrorMessage } from "../lifecycleRules.js";

const FILE_KIND_KEY = {
  full_text: "ops.catalog.kindFullText",
  cover: "ops.catalog.kindCover",
  toc: "ops.catalog.kindToc",
  abstract: "ops.catalog.kindAbstract",
};

export default function TitleFilesTab({
  titleId,
  files,
  loadingDetail,
  showUploadFile,
  setShowUploadFile,
  fileForm,
  setFileForm,
  onFileKindChange,
  onUploadFile,
  onDeleteFile,
  busyKey,
  token,
  notify,
  t,
}) {
  return (
    <div className="bo-section">
      <div className="bo-form-panel__head">
        <h3>{t("ops.catalog.fileListHeading", { count: files.length })}</h3>
        <button
          type="button"
          className="bo-btn-sm bo-btn-sm--primary"
          onClick={() => setShowUploadFile((v) => !v)}
        >
          {showUploadFile ? t("ops.common.close") : t("ops.catalog.uploadFileBtn")}
        </button>
      </div>

      {showUploadFile && (
        <form className="bo-fieldset" onSubmit={onUploadFile}>
          <legend>{t("ops.catalog.uploadHeading")}</legend>
          <div className="bo-form-grid">
            <label className="bo-field">
              <span>{t("ops.catalog.fileKind")}</span>
              <select value={fileForm.kind} onChange={(e) => onFileKindChange(e.target.value)}>
                <option value="full_text">{t("ops.catalog.kindFullText")}</option>
                <option value="cover">{t("ops.catalog.kindCover")}</option>
                <option value="toc">{t("ops.catalog.kindToc")}</option>
                <option value="abstract">{t("ops.catalog.kindAbstract")}</option>
              </select>
            </label>
            <label className="bo-field">
              <span>{t("ops.catalog.fileAccess")}</span>
              <select
                value={fileForm.access_level}
                onChange={(e) => setFileForm((f) => ({ ...f, access_level: e.target.value }))}
              >
                <option value="member">{t("ops.catalog.accessMember")}</option>
                <option value="public">{t("ops.catalog.accessPublic")}</option>
              </select>
            </label>
            <label className="bo-field bo-field--wide">
              <span>{t("ops.catalog.filePick")}</span>
              <input
                type="file"
                accept={fileForm.kind === "cover" ? ".jpg,.jpeg,.png,image/jpeg,image/png" : ".pdf,application/pdf"}
                onChange={(e) => setFileForm((f) => ({ ...f, file: e.target.files?.[0] || null }))}
              />
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "file"}>
              {t("ops.catalog.fileUploadBtn")}
            </button>
          </div>
        </form>
      )}

      <div>
        {loadingDetail ? (
          <Loading rows={2} />
        ) : files.length === 0 ? (
          <p className="bo-muted-note">{t("ops.catalog.noFiles")}</p>
        ) : (
          <div className="bo-table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("ops.import.colFile")}</th>
                  <th>{t("ops.catalog.fileKind")}</th>
                  <th>{t("ops.catalog.fileAccess")}</th>
                  <th>{t("ops.common.actions")}</th>
                </tr>
              </thead>
              <tbody>
                {files.map((file) => (
                  <tr key={file.id}>
                    <td data-label={t("ops.import.colFile")} className="data-table__break">
                      <strong>{file.original_name}</strong>
                      <div className="bo-cell-sub tabular">{formatFileSize(file.file_size ?? file.size)}</div>
                    </td>
                    <td data-label={t("ops.catalog.fileKind")}>
                      {FILE_KIND_KEY[file.kind] ? t(FILE_KIND_KEY[file.kind]) : file.kind}
                    </td>
                    <td data-label={t("ops.catalog.fileAccess")}>
                      <span className={`bo-pill ${file.access_level === "public" ? "bo-pill--ok" : "bo-pill--info"}`}>
                        {file.access_level === "public"
                          ? t("ops.catalog.accessPublic")
                          : t("ops.catalog.accessMember")}
                      </span>
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        <button
                          type="button"
                          className="bo-btn-sm"
                          onClick={() =>
                            apiDownloadFile(resolveFileDownloadPath(file, titleId), {
                              token,
                              filename: file.original_name,
                            }).catch((err) =>
                              notify({
                                kind: "error",
                                title: t("ops.catalog.fileDownload"),
                                message: toFriendlyErrorMessage(err, t("ops.common.friendlyError")),
                              })
                            )
                          }
                        >
                          {t("ops.catalog.fileDownload")}
                        </button>
                        <button
                          type="button"
                          className="bo-btn-sm bo-btn-sm--danger"
                          disabled={Boolean(busyKey)}
                          onClick={() => onDeleteFile(file)}
                        >
                          {t("ops.catalog.fileSoftDelete")}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
