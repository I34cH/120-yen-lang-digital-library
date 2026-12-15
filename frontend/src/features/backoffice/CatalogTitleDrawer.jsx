import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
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
import { defaultCirculationTypeForDocType, toFriendlyErrorMessage } from "./lifecycleRules.js";
import TitleCopiesTab from "./catalog/TitleCopiesTab.jsx";
import TitleFilesTab from "./catalog/TitleFilesTab.jsx";
import TitleEditsTab from "./catalog/TitleEditsTab.jsx";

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
        <TitleCopiesTab
          copies={copies}
          loadingDetail={loadingDetail}
          showAddCopies={showAddCopies}
          setShowAddCopies={setShowAddCopies}
          copiesForm={copiesForm}
          setCopiesForm={setCopiesForm}
          busyKey={busyKey}
          onAddCopies={handleAddCopies}
          onCopyTransition={handleCopyTransition}
          askConfirm={askConfirm}
          t={t}
        />
      )}

      {activeTab === "files" && (
        <TitleFilesTab
          titleId={title.id}
          files={files}
          loadingDetail={loadingDetail}
          showUploadFile={showUploadFile}
          setShowUploadFile={setShowUploadFile}
          fileForm={fileForm}
          setFileForm={setFileForm}
          onFileKindChange={handleFileKindChange}
          onUploadFile={handleUploadFile}
          onDeleteFile={handleDeleteFile}
          busyKey={busyKey}
          token={token}
          notify={notify}
          t={t}
        />
      )}

      {activeTab === "edits" && (
        <TitleEditsTab
          edits={edits}
          loadingEdits={loadingEdits}
          busyKey={busyKey}
          onUndo={handleUndo}
          t={t}
        />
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
