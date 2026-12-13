import { useEffect, useState } from "react";
import { NavLink, useParams } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import AdminSectionTables from "./AdminSectionTables.jsx";
import {
  ADMIN_SECTIONS,
  canToggleStaffActive,
  createMergePreview,
  createStaffUser,
  fetchAdminSectionData,
  mergeDuplicatePair,
  swapMergePreview,
  toggleStaffActive,
  updateReaderPolicy,
  validatePolicyRow,
  validateStaffForm,
} from "./systemAdminApi.js";
import "./adminWorkspace.css";

const EMPTY_STAFF = { full_name: "", email: "", role: "librarian", password: "" };

export default function AdminManagementPage() {
  const { section: rawSection } = useParams();
  const section = ADMIN_SECTIONS.includes(rawSection) ? rawSection : "nhan-vien";
  const { user, token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [entity, setEntity] = useState("authors");
  const [mergePreview, setMergePreview] = useState(null);
  const [auditQuery, setAuditQuery] = useState("");
  const [auditSource, setAuditSource] = useState("");
  const [auditFrom, setAuditFrom] = useState("");
  const [auditTo, setAuditTo] = useState("");
  const debouncedAudit = useDebouncedValue(auditQuery, 300);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [staffForm, setStaffForm] = useState(EMPTY_STAFF);
  const [staffErrors, setStaffErrors] = useState({});
  const [policyDrafts, setPolicyDrafts] = useState({});
  const [busyKey, setBusyKey] = useState("");

  const isAdmin = user?.role === "admin";
  const locale = lang === "en" ? "en-US" : "vi-VN";

  useEffect(() => {
    setMergePreview(null);
  }, [section, entity]);

  useEffect(() => {
    if (!isAdmin) return undefined;
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchAdminSectionData(
      section,
      { entity, q: debouncedAudit, source_table: auditSource, date_from: auditFrom, date_to: auditTo },
      token,
      { signal: controller.signal }
    )
      .then((data) => {
        const items = Array.isArray(data?.items) ? data.items : [];
        setState({ status: "ready", items });
        if (section === "chinh-sach") {
          const map = {};
          items.forEach((row) => {
            map[row.id] = { ...row };
          });
          setPolicyDrafts(map);
        }
      })
      .catch((error) => {
        if (error.name !== "AbortError") setState({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [isAdmin, section, entity, debouncedAudit, auditSource, auditFrom, auditTo, token, attempt]);

  if (!isAdmin) {
    return (
      <section className="adm-section">
        <ErrorState title={t("auth.forbidden.title")} message={t("auth.forbidden.body")} />
      </section>
    );
  }

  async function handleCreateStaff(event) {
    event.preventDefault();
    if (busyKey) return;
    const errors = validateStaffForm(staffForm);
    setStaffErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setBusyKey("create-staff");
    try {
      await createStaffUser(staffForm, token);
      notify({ kind: "success", title: t("admin.staff.createdTitle"), message: staffForm.email });
      setStaffForm(EMPTY_STAFF);
      setStaffErrors({});
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: t("admin.staff.createErr"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function runToggleStaff(member) {
    if (busyKey) return;
    const guard = canToggleStaffActive(member, state.items, user?.id);
    if (!guard.allowed) return;
    setBusyKey(`staff:${member.id}`);
    try {
      await toggleStaffActive(member.id, !member.is_active, token);
      notify({
        kind: "success",
        title: member.is_active ? t("admin.staff.lockedOk") : t("admin.staff.unlockedOk"),
        message: member.full_name,
      });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: t("admin.staff.toggleErr"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  async function runSavePolicy(row) {
    const draft = policyDrafts[row.id];
    if (!draft || busyKey) return;
    setBusyKey(`policy:${row.id}`);
    try {
      await updateReaderPolicy(row.id, draft, token);
      notify({ kind: "success", title: t("admin.policy.savedTitle"), message: t("admin.policy.savedBody") });
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: t("admin.policy.saveErr"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  function handleAskSavePolicy(row) {
    const draft = policyDrafts[row.id];
    if (!draft || busyKey) return;
    const err = validatePolicyRow(draft);
    if (err) {
      notify({ kind: "error", title: t("admin.policy.invalidTitle"), message: err });
      return;
    }
    askConfirm({
      title: t("admin.policy.confirmTitle", { name: row.name }),
      message: t("admin.policy.confirmBody"),
      confirmLabel: t("admin.policy.confirmBtn"),
      tone: "default",
      run: () => runSavePolicy(row),
    });
  }

  async function runMerge(preview) {
    if (!preview || busyKey) return;
    setBusyKey(`merge:${preview.source_id}:${preview.target_id}`);
    try {
      await mergeDuplicatePair(
        { entity: preview.entity, source_id: preview.source_id, target_id: preview.target_id },
        token
      );
      notify({
        kind: "success",
        title: t("admin.dup.mergedTitle"),
        message: `${preview.source_name} → ${preview.target_name}`,
      });
      setMergePreview(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({ kind: "error", title: t("admin.dup.mergeErr"), message: error.message });
    } finally {
      setBusyKey("");
    }
  }

  const hasAuditFilters = Boolean(auditQuery || auditSource || auditFrom || auditTo);

  return (
    <section className="adm-section">
      <div className="adm-head">
        <div className="adm-head__text">
          <h1>{t("admin.title")}</h1>
          <p>{t("admin.lead")}</p>
        </div>
        <div className="adm-head__actions">
          <button type="button" className="btn" onClick={() => setAttempt((n) => n + 1)}>
            {t("admin.refresh")}
          </button>
        </div>
      </div>

      <div className="adm-notice" role="note">
        <svg className="adm-notice__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="8" stroke="currentColor" strokeWidth="1.6" />
          <path d="M10 9v4.5M10 6.5h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
        <div className="adm-notice__body">
          <p>{t("admin.roleNote")}</p>
        </div>
      </div>

      <nav className="adm-subtabs" aria-label={t("admin.tabsLabel")}>
        <NavLink to="/thu-thu/quan-tri/nhan-vien">{t("admin.tab.staff")}</NavLink>
        <NavLink to="/thu-thu/quan-tri/chinh-sach">{t("admin.tab.policies")}</NavLink>
        <NavLink to="/thu-thu/quan-tri/gop-trung">{t("admin.tab.duplicates")}</NavLink>
        <NavLink to="/thu-thu/quan-tri/nhat-ky">{t("admin.tab.audit")}</NavLink>
      </nav>

      {section === "nhan-vien" && (
        <form className="adm-panel" onSubmit={handleCreateStaff} noValidate>
          <div className="adm-panel__head">
            <h2>{t("admin.staff.createTitle")}</h2>
            <p>{t("admin.staff.createHint")}</p>
          </div>
          <div className="adm-form-grid">
            <label className="adm-field">
              <span>{t("admin.staff.fullName")}</span>
              <input
                type="text"
                value={staffForm.full_name}
                onChange={(e) => setStaffForm((f) => ({ ...f, full_name: e.target.value }))}
              />
              {staffErrors.full_name && <small className="adm-field__err">{staffErrors.full_name}</small>}
            </label>
            <label className="adm-field">
              <span>{t("admin.staff.email")}</span>
              <input
                type="email"
                value={staffForm.email}
                onChange={(e) => setStaffForm((f) => ({ ...f, email: e.target.value }))}
              />
              {staffErrors.email && <small className="adm-field__err">{staffErrors.email}</small>}
            </label>
            <label className="adm-field">
              <span>{t("admin.staff.role")}</span>
              <select
                value={staffForm.role}
                onChange={(e) => setStaffForm((f) => ({ ...f, role: e.target.value }))}
              >
                <option value="librarian">{t("admin.staff.roleLibrarian")}</option>
                <option value="admin">{t("admin.staff.roleAdmin")}</option>
              </select>
            </label>
            <label className="adm-field">
              <span>{t("admin.staff.password")}</span>
              <input
                type="password"
                placeholder={t("admin.staff.passwordPlaceholder")}
                value={staffForm.password}
                onChange={(e) => setStaffForm((f) => ({ ...f, password: e.target.value }))}
              />
              {staffErrors.password && <small className="adm-field__err">{staffErrors.password}</small>}
            </label>
          </div>
          <div className="adm-form-actions">
            <button type="submit" className="btn btn--primary" disabled={busyKey === "create-staff"}>
              {busyKey === "create-staff" ? t("admin.staff.submitting") : t("admin.staff.submit")}
            </button>
          </div>
        </form>
      )}

      {section === "chinh-sach" && (
        <div className="adm-notice adm-notice--warn" role="status">
          <svg className="adm-notice__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M10 3.2 17.5 16.5H2.5L10 3.2Z" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
            <path d="M10 8v3.8M10 14.2h.01" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <div className="adm-notice__body">
            <strong className="adm-notice__title">{t("admin.policy.warningTitle")}</strong>
            <p>{t("admin.policy.warningBody")}</p>
          </div>
        </div>
      )}

      {section === "gop-trung" && (
        <>
          <div className="adm-filters">
            <label className="adm-field">
              <span>{t("admin.dup.entityLabel")}</span>
              <select value={entity} onChange={(e) => setEntity(e.target.value)}>
                <option value="authors">{t("admin.dup.authors")}</option>
                <option value="publishers">{t("admin.dup.publishers")}</option>
                <option value="categories">{t("admin.dup.categories")}</option>
              </select>
            </label>
          </div>

          {mergePreview && (
            <div className="merge-preview" role="region" aria-label={t("admin.dup.previewTitle")}>
              <div className="merge-preview__head">
                <div>
                  <h2>{t("admin.dup.previewTitle")}</h2>
                  <p>{t("admin.dup.previewLead")}</p>
                </div>
                <button
                  type="button"
                  className="adm-sm-btn"
                  onClick={() => setMergePreview((prev) => swapMergePreview(prev))}
                >
                  ⇄ {t("admin.dup.swapBtn")}
                </button>
              </div>

              <div className="merge-preview__compare">
                <div className="merge-preview__box merge-preview__box--remove">
                  <span className="merge-preview__tag">{t("admin.dup.willRemove")}</span>
                  <span className="merge-preview__name">{mergePreview.source_name}</span>
                  <span className="adm-submeta tabular">
                    {t("admin.dup.titlesCount", { count: mergePreview.source_count.toLocaleString(locale) })}
                  </span>
                </div>

                <div className="merge-preview__arrow" aria-hidden="true">
                  <span>→</span>
                  <span className="adm-submeta tabular">{Math.round(mergePreview.similarity * 100)}%</span>
                </div>

                <div className="merge-preview__box merge-preview__box--keep">
                  <span className="merge-preview__tag">{t("admin.dup.willKeep")}</span>
                  <span className="merge-preview__name">{mergePreview.target_name}</span>
                  <span className="adm-submeta tabular">
                    {t("admin.dup.titlesCount", { count: mergePreview.target_count.toLocaleString(locale) })}
                  </span>
                </div>
              </div>

              <p className="merge-preview__note">
                {t("admin.dup.dedupNote")}
                {mergePreview.overlap_count > 0 && (
                  <> {" "}<strong>{t("admin.dup.overlapCount", { count: mergePreview.overlap_count })}</strong></>
                )}
              </p>

              {mergePreview.sample_titles.length > 0 && (
                <div>
                  <span className="merge-preview__tag">{t("admin.dup.sampleTitles")}</span>
                  <ul className="merge-preview__samples">
                    {mergePreview.sample_titles.map((title, idx) => (
                      <li key={idx}>{title}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="merge-preview__actions">
                <button
                  type="button"
                  className="btn btn--primary"
                  disabled={Boolean(busyKey)}
                  onClick={() =>
                    askConfirm({
                      title: t("admin.dup.confirmTitle", {
                        source: mergePreview.source_name,
                        target: mergePreview.target_name,
                      }),
                      message: t("admin.dup.confirmBody", {
                        source: mergePreview.source_name,
                        target: mergePreview.target_name,
                        count: mergePreview.source_count.toLocaleString(locale),
                      }),
                      confirmLabel: t("admin.dup.proceedBtn"),
                      tone: "danger",
                      run: () => runMerge(mergePreview),
                    })
                  }
                >
                  {t("admin.dup.proceedBtn")}
                </button>
                <button type="button" className="btn" onClick={() => setMergePreview(null)}>
                  {t("admin.dup.closePreview")}
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {section === "nhat-ky" && (
        <div className="adm-filters">
          <label className="adm-field">
            <span>{t("admin.audit.sourceLabel")}</span>
            <select value={auditSource} onChange={(e) => setAuditSource(e.target.value)}>
              <option value="">{t("admin.audit.sourceAll")}</option>
              <option value="catalog_edits">{t("admin.audit.sourceCatalog")}</option>
              <option value="copy_status_history">{t("admin.audit.sourceCopy")}</option>
              <option value="reader_status_history">{t("admin.audit.sourceReader")}</option>
            </select>
          </label>
          <label className="adm-field">
            <span>{t("admin.audit.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("admin.audit.searchPlaceholder")}
              value={auditQuery}
              onChange={(e) => setAuditQuery(e.target.value)}
            />
          </label>
          <label className="adm-field">
            <span>{t("admin.audit.dateFrom")}</span>
            <input type="date" value={auditFrom} onChange={(e) => setAuditFrom(e.target.value)} />
          </label>
          <label className="adm-field">
            <span>{t("admin.audit.dateTo")}</span>
            <input type="date" value={auditTo} onChange={(e) => setAuditTo(e.target.value)} />
          </label>
          {hasAuditFilters && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setAuditQuery("");
                setAuditSource("");
                setAuditFrom("");
                setAuditTo("");
              }}
            >
              {t("admin.audit.clear")}
            </button>
          )}
        </div>
      )}

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("admin.errorTitle")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("admin.emptyTitle")} hint={t("admin.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <AdminSectionTables
          section={section}
          items={state.items}
          currentUserId={user?.id}
          busyKey={busyKey}
          policyDrafts={policyDrafts}
          onChangePolicy={(id, k, v) =>
            setPolicyDrafts((p) => ({ ...p, [id]: { ...(p[id] || {}), [k]: v } }))
          }
          onAskSavePolicy={handleAskSavePolicy}
          onAskToggleStaff={(m) =>
            askConfirm({
              title: m.is_active
                ? t("admin.staff.confirmLockTitle", { name: m.full_name })
                : t("admin.staff.confirmUnlockTitle", { name: m.full_name }),
              message: m.is_active ? t("admin.staff.confirmLockBody") : t("admin.staff.confirmUnlockBody"),
              confirmLabel: m.is_active ? t("admin.staff.lock") : t("admin.staff.unlock"),
              tone: m.is_active ? "danger" : "default",
              run: () => runToggleStaff(m),
            })
          }
          onOpenMergePreview={(pair) => setMergePreview(createMergePreview(pair, entity))}
        />
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel}
        cancelLabel={t("admin.cancel")}
        tone={pending?.tone}
        busy={Boolean(busyKey)}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </section>
  );
}
