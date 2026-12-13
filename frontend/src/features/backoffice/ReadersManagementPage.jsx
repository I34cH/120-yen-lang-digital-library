import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import CreateReaderForm from "./CreateReaderForm.jsx";
import ReaderProfileDrawer from "./ReaderProfileDrawer.jsx";
import {
  getAllowedReaderActions,
  isCardExpired,
  toFriendlyErrorMessage,
} from "./lifecycleRules.js";
import {
  approveReader,
  fetchReaders,
  performCardAction,
  validateApproveReaderForm,
  validateLockCardForm,
} from "./readersAdminApi.js";
import "./backofficePages.css";

function defaultNextYearIso() {
  const next = new Date();
  next.setFullYear(next.getFullYear() + 1);
  return next.toISOString().slice(0, 10);
}

const STATUS_TONE = {
  pending: "warn",
  active: "ok",
  locked: "danger",
  closed: "",
};

const STATUS_LABEL_KEY = {
  pending: "ops.readers.statusPending",
  active: "ops.readers.statusActive",
  locked: "ops.readers.statusLocked",
  closed: "ops.readers.statusClosed",
};

export default function ReadersManagementPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [faculty, setFaculty] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const debouncedFaculty = useDebouncedValue(faculty, 300);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [profileReader, setProfileReader] = useState(null);
  const [approveTarget, setApproveTarget] = useState(null);
  const [approveForm, setApproveForm] = useState({ reader_type: "student", faculty: "", card_expiry: defaultNextYearIso() });
  const [lockTarget, setLockTarget] = useState(null);
  const [lockForm, setLockForm] = useState({ reason: "", locked_until: "" });
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReaders({ q: debouncedQuery, status, faculty: debouncedFaculty }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("ops.common.invalidResponse"));
        setState({ status: "ready", items: data.items });
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({
            status: "error",
            message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
          });
        }
      });
    return () => controller.abort();
  }, [debouncedQuery, status, debouncedFaculty, token, attempt, t]);

  async function runAction(reader, action, label, body = {}) {
    if (busyKey) return;
    setBusyKey(`${action}:${reader.id}`);
    try {
      if (action === "approve") {
        await approveReader(reader.id, body, token);
      } else {
        await performCardAction(reader.id, action, body, token);
      }
      notify({
        kind: "success",
        title: label,
        message: `${reader.full_name} (${reader.card_no || reader.student_code})`,
      });
      setApproveTarget(null);
      setLockTarget(null);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: label,
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  function openApprovePanel(reader) {
    setLockTarget(null);
    setApproveTarget(reader);
    setApproveForm({
      reader_type: reader.reader_type || "student",
      faculty: reader.faculty_name || "",
      card_expiry: reader.card_expiry ? String(reader.card_expiry).slice(0, 10) : defaultNextYearIso(),
    });
  }

  function openLockPanel(reader) {
    setApproveTarget(null);
    setLockTarget(reader);
    setLockForm({ reason: "", locked_until: "" });
  }

  function handleApproveSubmit(event) {
    event.preventDefault();
    if (!approveTarget) return;
    const errs = validateApproveReaderForm(approveForm);
    if (Object.keys(errs).length > 0) {
      notify({ kind: "error", title: t("ops.readers.approveBtn"), message: Object.values(errs)[0] });
      return;
    }
    runAction(approveTarget, "approve", t("ops.readers.approveBtn"), {
      reader_type: approveForm.reader_type,
      faculty: approveForm.faculty.trim() || undefined,
      card_expiry: approveForm.card_expiry,
    });
  }

  function handleLockSubmit(event) {
    event.preventDefault();
    if (!lockTarget) return;
    const err = validateLockCardForm(lockForm);
    if (err) {
      notify({ kind: "error", title: t("ops.readers.lockCard"), message: t("ops.readers.lockReasonRequired") });
      return;
    }
    runAction(lockTarget, "lock", t("ops.readers.lockCard"), {
      reason: lockForm.reason.trim(),
      locked_until: lockForm.locked_until || undefined,
    });
  }

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.readers.title")}</h1>
          <p>{t("ops.readers.subtitle")}</p>
        </div>
        <div className="bo-actions-cell">
          <button type="button" className="btn" onClick={() => window.print()}>
            {t("ops.common.print")}
          </button>
          <button type="button" className="btn btn--primary" onClick={() => setShowCreate((v) => !v)}>
            {showCreate ? t("ops.readers.closeForm") : t("ops.readers.newBtn")}
          </button>
        </div>
      </div>

      {showCreate && (
        <CreateReaderForm
          onCreated={() => {
            setShowCreate(false);
            setAttempt((n) => n + 1);
          }}
        />
      )}

      {approveTarget && (
        <form className="bo-form-panel" onSubmit={handleApproveSubmit}>
          <div className="bo-form-panel__head">
            <h2>{t("ops.readers.approveHeading", { name: approveTarget.full_name })}</h2>
            <button type="button" className="bo-btn-sm" onClick={() => setApproveTarget(null)}>
              {t("ops.common.close")}
            </button>
          </div>
          <div className="bo-form-grid">
            <label className="bo-field">
              <span>{t("ops.readers.fieldType")}</span>
              <select
                value={approveForm.reader_type}
                onChange={(e) => setApproveForm((f) => ({ ...f, reader_type: e.target.value }))}
              >
                <option value="student">{t("ops.readers.typeStudent")}</option>
                <option value="lecturer">{t("ops.readers.typeLecturer")}</option>
                <option value="postgrad">{t("ops.readers.typePostgrad")}</option>
              </select>
            </label>
            <label className="bo-field">
              <span>{t("ops.readers.fieldFaculty")}</span>
              <input
                type="text"
                value={approveForm.faculty}
                onChange={(e) => setApproveForm((f) => ({ ...f, faculty: e.target.value }))}
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.readers.fieldExpiry")}</span>
              <input
                type="date"
                value={approveForm.card_expiry}
                onChange={(e) => setApproveForm((f) => ({ ...f, card_expiry: e.target.value }))}
                required
              />
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={Boolean(busyKey)}>
              {t("ops.readers.approveConfirm")}
            </button>
          </div>
        </form>
      )}

      {lockTarget && (
        <form className="bo-form-panel" onSubmit={handleLockSubmit}>
          <div className="bo-form-panel__head">
            <div>
              <h2>{t("ops.readers.lockHeading", { name: lockTarget.full_name })}</h2>
              <p className="bo-form-panel__meta">{t("ops.readers.lockWarn")}</p>
            </div>
            <button type="button" className="bo-btn-sm" onClick={() => setLockTarget(null)}>
              {t("ops.common.close")}
            </button>
          </div>
          <div className="bo-form-grid">
            <label className="bo-field bo-field--wide">
              <span>{t("ops.readers.lockReason")}</span>
              <input
                type="text"
                value={lockForm.reason}
                onChange={(e) => setLockForm((f) => ({ ...f, reason: e.target.value }))}
                required
              />
            </label>
            <label className="bo-field">
              <span>{t("ops.readers.lockUntil")}</span>
              <input
                type="date"
                value={lockForm.locked_until}
                onChange={(e) => setLockForm((f) => ({ ...f, locked_until: e.target.value }))}
              />
            </label>
          </div>
          <div className="bo-form-actions">
            <button type="submit" className="btn btn--primary" disabled={Boolean(busyKey)}>
              {t("ops.readers.lockCard")}
            </button>
          </div>
        </form>
      )}

      {profileReader && (
        <ReaderProfileDrawer reader={profileReader} onClose={() => setProfileReader(null)} />
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field bo-field--wide">
            <span>{t("ops.readers.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("ops.readers.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <label className="bo-field">
            <span>{t("ops.readers.statusLabel")}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              <option value="">{t("ops.readers.statusAll")}</option>
              <option value="pending">{t("ops.readers.statusPending")}</option>
              <option value="active">{t("ops.readers.statusActive")}</option>
              <option value="locked">{t("ops.readers.statusLocked")}</option>
              <option value="closed">{t("ops.readers.statusClosed")}</option>
            </select>
          </label>
          <label className="bo-field">
            <span>{t("ops.readers.facultyLabel")}</span>
            <input
              type="text"
              placeholder={t("ops.readers.facultyPlaceholder")}
              value={faculty}
              onChange={(e) => setFaculty(e.target.value)}
            />
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.readers.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && state.items.length === 0 && (
        <EmptyState title={t("ops.readers.emptyTitle")} hint={t("ops.readers.emptyHint")} />
      )}
      {state.status === "ready" && state.items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.readers.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.readers.colCard")}</th>
                <th>{t("ops.readers.colName")}</th>
                <th>{t("ops.common.status")}</th>
                <th className="num">{t("ops.readers.colExpiry")}</th>
                <th className="num">{t("ops.readers.colLoans")}</th>
                <th className="num">{t("ops.readers.colDebt")}</th>
                <th>{t("ops.readers.colActions")}</th>
              </tr>
            </thead>
            <tbody>
              {state.items.map((r) => {
                const allowed = getAllowedReaderActions(r.status);
                const expired = isCardExpired(r.card_expiry);
                const tone = STATUS_TONE[r.status] || "";
                return (
                  <tr key={r.id}>
                    <td data-label={t("ops.readers.colCard")}>
                      <div className="bo-mono">{r.card_no || t("ops.common.emptyDash")}</div>
                      <div className="bo-cell-sub tabular">{r.student_code}</div>
                    </td>
                    <td data-label={t("ops.readers.colName")}>
                      <strong>{r.full_name}</strong>
                      <div className="bo-cell-sub">{r.faculty_name || r.email}</div>
                    </td>
                    <td data-label={t("ops.common.status")}>
                      <div className="bo-actions-cell">
                        <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                          {STATUS_LABEL_KEY[r.status] ? t(STATUS_LABEL_KEY[r.status]) : r.status}
                        </span>
                        {expired && r.status === "active" && (
                          <span className="bo-pill bo-pill--warn">{t("ops.readers.expiredBadge")}</span>
                        )}
                      </div>
                    </td>
                    <td data-label={t("ops.readers.colExpiry")} className="num">
                      {formatShortDate(r.card_expiry) || t("ops.common.emptyDash")}
                    </td>
                    <td data-label={t("ops.readers.colLoans")} className="num">
                      {r.active_loans_count ?? 0}
                    </td>
                    <td data-label={t("ops.readers.colDebt")} className="num">
                      {formatVnd(r.total_debt ?? 0)}
                    </td>
                    <td data-label={t("ops.readers.colActions")}>
                      <div className="bo-actions-cell">
                        <button
                          type="button"
                          className="bo-btn-sm"
                          onClick={() => setProfileReader(r)}
                        >
                          {t("ops.readers.viewProfile")}
                        </button>
                        {allowed.includes("approve") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => openApprovePanel(r)}
                          >
                            {t("ops.readers.approveBtn")}
                          </button>
                        )}
                        {allowed.includes("renew-card") && (
                          <button
                            type="button"
                            className="bo-btn-sm"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              runAction(r, "renew-card", t("ops.readers.renewCard"), { extend_months: 12 })
                            }
                          >
                            {t("ops.readers.renewCard")}
                          </button>
                        )}
                        {allowed.includes("lock") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            disabled={Boolean(busyKey)}
                            onClick={() => openLockPanel(r)}
                          >
                            {t("ops.readers.lockCard")}
                          </button>
                        )}
                        {allowed.includes("reissue-card") && (
                          <button
                            type="button"
                            className="bo-btn-sm"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: t("ops.readers.reissueTitle", { name: r.full_name }),
                                message: t("ops.readers.reissueMsg"),
                                confirmLabel: t("ops.readers.reissueCard"),
                                tone: "default",
                                run: () =>
                                  runAction(r, "reissue-card", t("ops.readers.reissueCard"), { charge_fee: true }),
                              })
                            }
                          >
                            {t("ops.readers.reissueCard")}
                          </button>
                        )}
                        {allowed.includes("close") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            disabled={Boolean(busyKey)}
                            onClick={() =>
                              askConfirm({
                                title: t("ops.readers.closeTitle", { name: r.full_name }),
                                message: t("ops.readers.closeMsg"),
                                confirmLabel: t("ops.readers.closeConfirm"),
                                tone: "danger",
                                run: () => runAction(r, "close", t("ops.readers.closeCard")),
                              })
                            }
                          >
                            {t("ops.readers.closeCard")}
                          </button>
                        )}
                        {allowed.includes("unlock") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => runAction(r, "unlock", t("ops.readers.unlockCard"))}
                          >
                            {t("ops.readers.unlockCard")}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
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
    </section>
  );
}
