import { useEffect, useState } from "react";
import { apiDownloadFile } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import {
  formatFileSize,
  formatShortDate,
  resolveFileDownloadPath,
} from "../catalog/documentDetailApi.js";
import {
  addBookCopies,
  deleteTitleFile,
  fetchAdminTitleDetail,
  fetchTitleEdits,
  undoCatalogEdit,
  updateCopyStatus,
  uploadTitleFile,
  validateCopiesBatchForm,
  validateDigitalFile,
} from "./catalogAdminApi.js";
import {
  defaultCirculationTypeForDocType,
  getAllowedCopyTransitions,
  isSystemManagedCopyStatus,
  toFriendlyErrorMessage,
} from "./lifecycleRules.js";

const COPY_STATUS_TONE = {
  available: "ok",
  on_loan: "info",
  on_hold: "info",
  in_repair: "warn",
  lost: "danger",
  withdrawn: "",
};

const FILE_KIND_KEY = {
  full_text: "ops.catalog.kindFullText",
  cover: "ops.catalog.kindCover",
  toc: "ops.catalog.kindToc",
  abstract: "ops.catalog.kindAbstract",
};

// Structured 3-tab drawer for a selected title (spec Section 9):
// 1) Bản sao (lifecycle 5.1, no manual on_loan/on_hold), 2) File số (<= 20 MB), 3) Lịch sử sửa (catalog_edits + undo).
export default function CatalogTitleDrawer({ title, onClose, onUpdated }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [activeTab, setActiveTab] = useState("copies");
  const [showAddCopies, setShowAddCopies] = useState(false);
  const [showUploadFile, setShowUploadFile] = useState(false);
  const [copiesForm, setCopiesForm] = useState(() => ({
    count: 1,
    shelf_code: "",
    circulation_type: defaultCirculationTypeForDocType(title.doc_type),
    source: "purchase",
    price: "",
  }));
  const [fileForm, setFileForm] = useState({ file: null, kind: "full_text", access_level: "member" });
  const [detail, setDetail] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(true);
  const [edits, setEdits] = useState([]);
  const [loadingEdits, setLoadingEdits] = useState(true);
  const [busyKey, setBusyKey] = useState("");
  const [tick, setTick] = useState(0);

  useEffect(() => {
    setCopiesForm((prev) => ({
      ...prev,
      circulation_type: defaultCirculationTypeForDocType(title.doc_type),
    }));
  }, [title.id, title.doc_type]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingDetail(true);
    fetchAdminTitleDetail(title.id, token, { signal: controller.signal })
      .then((data) => {
        setDetail(data || null);
        setLoadingDetail(false);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setDetail(null);
          setLoadingDetail(false);
        }
      });
    return () => controller.abort();
  }, [title.id, token, tick]);

  useEffect(() => {
    const controller = new AbortController();
    setLoadingEdits(true);
    fetchTitleEdits(title.id, token, { signal: controller.signal })
      .then((data) => {
        setEdits(Array.isArray(data?.items) ? data.items : []);
        setLoadingEdits(false);
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setEdits([]);
          setLoadingEdits(false);
        }
      });
    return () => controller.abort();
  }, [title.id, token, tick]);

  function handleFileKindChange(nextKind) {
    setFileForm((f) => ({
      ...f,
      kind: nextKind,
      access_level: nextKind === "full_text" ? "member" : "public",
    }));
  }

  async function handleAddCopies(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateCopiesBatchForm(copiesForm);
    if (Object.keys(errors).length > 0) {
      notify({ kind: "error", title: t("ops.catalog.addCopiesHeading"), message: Object.values(errors)[0] });
      return;
    }
    setBusyKey("copies");
    try {
      await addBookCopies(title.id, copiesForm, token);
      notify({
        kind: "success",
        title: `${t("ops.catalog.addCopiesHeading")} (${copiesForm.count})`,
        message: title.title,
      });
      setCopiesForm({
        count: 1,
        shelf_code: "",
        circulation_type: defaultCirculationTypeForDocType(title.doc_type),
        source: "purchase",
        price: "",
      });
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.addCopiesHeading"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleCopyTransition(copy, nextStatus) {
    if (busyKey) return;
    setBusyKey(`copy:${copy.id}:${nextStatus}`);
    try {
      await updateCopyStatus(copy.id, { status: nextStatus }, token);
      notify({
        kind: "success",
        title: t("ops.catalog.copyStatusUpdated"),
        message: `${copy.barcode} → ${t(`ops.catalog.copyStatus.${nextStatus}`)}`,
      });
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.copyStatusUpdated"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleUploadFile(event) {
    event.preventDefault();
    if (busyKey) return;
    const err = validateDigitalFile(fileForm.file, fileForm.kind);
    if (err) {
      notify({ kind: "error", title: t("ops.catalog.uploadHeading"), message: err });
      return;
    }
    setBusyKey("file");
    try {
      await uploadTitleFile(title.id, fileForm, token);
      notify({ kind: "success", title: t("ops.catalog.fileUploadBtn"), message: fileForm.file.name });
      setFileForm((f) => ({ ...f, file: null }));
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.fileUploadBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleDeleteFile(file) {
    if (busyKey) return;
    setBusyKey(`del-file:${file.id}`);
    try {
      await deleteTitleFile(title.id, file.id, token);
      notify({ kind: "success", title: t("ops.catalog.fileDeleted"), message: file.original_name });
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.fileSoftDelete"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleUndo(editId) {
    if (busyKey) return;
    setBusyKey(`undo:${editId}`);
    try {
      await undoCatalogEdit(editId, token);
      notify({ kind: "success", title: t("ops.catalog.undoSuccess") });
      setTick((n) => n + 1);
      onUpdated();
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.catalog.undoBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  const copies = Array.isArray(detail?.copies) ? detail.copies : [];
  const files = Array.isArray(detail?.files) ? detail.files : [];

  return (
    <div className="bo-form-panel" role="region" aria-label={t("ops.catalog.drawerTitle", { title: title.title })}>
      <div className="bo-form-panel__head">
        <div>
          <h2>{t("ops.catalog.drawerTitle", { title: title.title })}</h2>
          <p className="bo-form-panel__meta">
            <span className="bo-mono">{title.call_number || t("ops.common.emptyDash")}</span>
            {title.doc_type && ` · ${t(`docType.${title.doc_type}`)}`}
          </p>
        </div>
        <button type="button" className="bo-btn-sm" onClick={onClose}>
          {t("ops.common.close")}
        </button>
      </div>

      <div className="bo-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "copies"}
          className={activeTab === "copies" ? "is-active" : ""}
          onClick={() => setActiveTab("copies")}
        >
          {t("ops.catalog.tabCopies")} ({copies.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "files"}
          className={activeTab === "files" ? "is-active" : ""}
          onClick={() => setActiveTab("files")}
        >
          {t("ops.catalog.tabFiles")} ({files.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "edits"}
          className={activeTab === "edits" ? "is-active" : ""}
          onClick={() => setActiveTab("edits")}
        >
          {t("ops.catalog.tabEdits")} ({edits.length})
        </button>
      </div>

      {activeTab === "copies" && (
        <div className="bo-section">
          <div className="bo-form-panel__head">
            <h3>{t("ops.catalog.copyListHeading", { count: copies.length })}</h3>
            <button
              type="button"
              className="bo-btn-sm bo-btn-sm--primary"
              onClick={() => setShowAddCopies((v) => !v)}
            >
              {showAddCopies ? t("ops.common.close") : t("ops.catalog.addCopiesBtn")}
            </button>
          </div>

          {showAddCopies && (
            <form className="bo-fieldset" onSubmit={handleAddCopies}>
              <legend>{t("ops.catalog.addCopiesHeading")}</legend>
              <div className="bo-form-grid">
                <label className="bo-field bo-field--compact">
                  <span>{t("ops.catalog.copyCount")}</span>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    className="tabular"
                    value={copiesForm.count}
                    onChange={(e) => setCopiesForm((f) => ({ ...f, count: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.copyShelf")}</span>
                  <input
                    type="text"
                    className="bo-mono"
                    placeholder="B2-04"
                    value={copiesForm.shelf_code}
                    onChange={(e) => setCopiesForm((f) => ({ ...f, shelf_code: e.target.value }))}
                  />
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.copyCircType")}</span>
                  <select
                    value={copiesForm.circulation_type}
                    onChange={(e) => setCopiesForm((f) => ({ ...f, circulation_type: e.target.value }))}
                  >
                    <option value="lend">{t("ops.catalog.circLend")}</option>
                    <option value="reference">{t("ops.catalog.circReference")}</option>
                  </select>
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.copySource")}</span>
                  <select
                    value={copiesForm.source}
                    onChange={(e) => setCopiesForm((f) => ({ ...f, source: e.target.value }))}
                  >
                    <option value="purchase">{t("ops.catalog.sourcePurchase")}</option>
                    <option value="gift">{t("ops.catalog.sourceGift")}</option>
                    <option value="compensation">{t("ops.catalog.sourceComp")}</option>
                  </select>
                </label>
                <label className="bo-field">
                  <span>{t("ops.catalog.copyPrice")}</span>
                  <input
                    type="number"
                    min="0"
                    className="tabular"
                    value={copiesForm.price}
                    onChange={(e) => setCopiesForm((f) => ({ ...f, price: e.target.value }))}
                  />
                </label>
              </div>
              <div className="bo-form-actions">
                <button type="submit" className="btn btn--primary" disabled={busyKey === "copies"}>
                  {t("ops.catalog.copySubmit")}
                </button>
              </div>
            </form>
          )}

          <div>
            {loadingDetail ? (
              <Loading rows={2} />
            ) : copies.length === 0 ? (
              <p className="bo-muted-note">{t("ops.catalog.noCopies")}</p>
            ) : (
              <div className="bo-table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>{t("ops.desk.colBarcode")}</th>
                      <th>{t("ops.catalog.colShelf")}</th>
                      <th>{t("ops.catalog.colCirc")}</th>
                      <th>{t("ops.common.status")}</th>
                      <th>{t("ops.catalog.colBorrowerDue")}</th>
                      <th>{t("ops.common.actions")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {copies.map((copy) => {
                      const transitions = getAllowedCopyTransitions(copy.status);
                      const sysLocked = isSystemManagedCopyStatus(copy.status);
                      const tone = COPY_STATUS_TONE[copy.status] || "";
                      return (
                        <tr key={copy.id}>
                          <td data-label={t("ops.desk.colBarcode")} className="bo-mono">
                            {copy.barcode}
                          </td>
                          <td data-label={t("ops.catalog.colShelf")} className="bo-mono">
                            {copy.shelf || copy.shelf_code || t("ops.common.emptyDash")}
                          </td>
                          <td data-label={t("ops.catalog.colCirc")}>
                            {copy.circulation_type === "reference"
                              ? t("ops.catalog.circReference")
                              : t("ops.catalog.circLend")}
                          </td>
                          <td data-label={t("ops.common.status")}>
                            <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                              {t(`ops.catalog.copyStatus.${copy.status}`)}
                            </span>
                          </td>
                          <td data-label={t("ops.catalog.colBorrowerDue")} className="tabular">
                            {copy.borrower_name ? `${copy.borrower_name} · ` : ""}
                            {formatShortDate(copy.due_at) || t("ops.common.emptyDash")}
                          </td>
                          <td data-label={t("ops.common.actions")}>
                            {sysLocked ? (
                              <span className="bo-muted-note">{t("ops.catalog.systemLocked")}</span>
                            ) : transitions.length === 0 ? (
                              <span className="bo-muted-note">{t("ops.catalog.terminalState")}</span>
                            ) : (
                              <div className="bo-actions-cell">
                                {transitions.map((nextStatus) => (
                                  <button
                                    key={nextStatus}
                                    type="button"
                                    className={`bo-btn-sm${nextStatus === "withdrawn" || nextStatus === "lost" ? " bo-btn-sm--danger" : ""}`}
                                    disabled={Boolean(busyKey)}
                                    onClick={() => {
                                      if (nextStatus === "withdrawn") {
                                        askConfirm({
                                          title: t("ops.catalog.copyWithdrawnConfirm", { barcode: copy.barcode }),
                                          message: t("ops.catalog.copyWithdrawnMsg"),
                                          confirmLabel: t("ops.catalog.copyAction.withdrawn"),
                                          tone: "danger",
                                          run: () => handleCopyTransition(copy, nextStatus),
                                        });
                                      } else {
                                        handleCopyTransition(copy, nextStatus);
                                      }
                                    }}
                                  >
                                    {t(`ops.catalog.copyAction.${nextStatus}`)}
                                  </button>
                                ))}
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {activeTab === "files" && (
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
            <form className="bo-fieldset" onSubmit={handleUploadFile}>
              <legend>{t("ops.catalog.uploadHeading")}</legend>
              <div className="bo-form-grid">
                <label className="bo-field">
                  <span>{t("ops.catalog.fileKind")}</span>
                  <select value={fileForm.kind} onChange={(e) => handleFileKindChange(e.target.value)}>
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
                          <div className="bo-cell-sub tabular">
                            {formatFileSize(file.file_size || file.size)}
                          </div>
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
                                apiDownloadFile(resolveFileDownloadPath(file, title.id), {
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
                              onClick={() => handleDeleteFile(file)}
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
      )}

      {activeTab === "edits" && (
        <div>
          <h3>{t("ops.catalog.editsHeading", { count: edits.length })}</h3>
          {loadingEdits ? (
            <Loading rows={2} />
          ) : edits.length === 0 ? (
            <EmptyState title={t("ops.catalog.tabEdits")} hint={t("ops.catalog.noEdits")} />
          ) : (
            <div className="bo-table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>{t("ops.catalog.colField")}</th>
                    <th>{t("ops.catalog.colDiff")}</th>
                    <th className="num">{t("ops.catalog.colEditor")}</th>
                    <th>{t("ops.common.actions")}</th>
                  </tr>
                </thead>
                <tbody>
                  {edits.map((ed) => (
                    <tr key={ed.id}>
                      <td data-label={t("ops.catalog.colField")} className="bo-mono">
                        {ed.field_name}
                      </td>
                      <td data-label={t("ops.catalog.colDiff")} className="data-table__break">
                        {ed.old_value || t("ops.catalog.emptyValue")} → {ed.new_value || t("ops.catalog.emptyValue")}
                      </td>
                      <td data-label={t("ops.catalog.colEditor")} className="num">
                        {ed.editor_name || t("ops.common.emptyDash")} ·{" "}
                        {formatShortDate(ed.edited_at || ed.created_at) || t("ops.common.emptyDash")}
                      </td>
                      <td data-label={t("ops.common.actions")}>
                        {ed.is_undone ? (
                          <span className="bo-pill">{t("ops.catalog.undoneTag")}</span>
                        ) : (
                          <button
                            type="button"
                            className="bo-btn-sm"
                            disabled={Boolean(busyKey)}
                            onClick={() => handleUndo(ed.id)}
                          >
                            {t("ops.catalog.undoBtn")}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel || t("ops.common.confirm")}
        cancelLabel={t("ops.common.cancel")}
        tone={pending?.tone}
        busy={Boolean(busyKey)}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </div>
  );
}
