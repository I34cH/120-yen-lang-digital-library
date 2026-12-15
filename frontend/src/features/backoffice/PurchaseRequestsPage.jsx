import { useEffect, useState } from "react";
import { Link } from "react-router";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useDebouncedValue } from "../../shared/hooks/useDebouncedValue.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  getAllowedPurchaseTransitions,
  isMergeablePurchaseStatus,
  toFriendlyErrorMessage,
} from "./lifecycleRules.js";
import {
  PURCHASE_STATUS_LIST,
  createStaffPurchaseRequest,
  fetchPurchaseRequests,
  mergePurchaseRequests,
  updatePurchaseRequestStatus,
  validatePurchaseMerge,
  validatePurchaseStatusAction,
  validateStaffPurchaseForm,
} from "./purchaseRequestsApi.js";
import {
  PurchaseCreatePanel,
  PurchaseMergeBar,
  PurchaseReceivePanel,
  PurchaseRejectPanel,
} from "./purchase/PurchaseRequestPanels.jsx";
import "./backofficePages.css";

const EMPTY_CREATE = {
  source_type: "report_b2",
  requested_title: "",
  requested_author: "",
  reason: "",
};

const STATUS_TONE = {
  new: "warn",
  approved: "info",
  rejected: "danger",
  ordered: "info",
  received: "ok",
};

// M10: Purchase requests workflow (new -> approved/rejected -> ordered -> received + merge duplicates).
export default function PurchaseRequestsPage() {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();

  const [status, setStatus] = useState("new");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  const [showCreate, setShowCreate] = useState(false);
  const [createForm, setCreateForm] = useState(EMPTY_CREATE);
  const [createErrors, setCreateErrors] = useState({});

  const [rejectTarget, setRejectTarget] = useState(null);
  const [rejectReason, setRejectReason] = useState("");
  const [receiveTarget, setReceiveTarget] = useState(null);
  const [linkedTitleId, setLinkedTitleId] = useState("");

  const [selectedIds, setSelectedIds] = useState([]);
  const [primaryId, setPrimaryId] = useState("");
  const [busyKey, setBusyKey] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchPurchaseRequests({ status, q: debouncedQuery }, token, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("ops.common.invalidResponse"));
        setState({ status: "ready", items: data.items });
        setSelectedIds([]);
        setPrimaryId("");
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
  }, [status, debouncedQuery, token, attempt, t]);

  const items = state.status === "ready" ? state.items : [];

  function toggleMergeSelect(id) {
    setSelectedIds((cur) => {
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      if (!next.includes(Number(primaryId)) && !next.includes(primaryId)) {
        setPrimaryId(next[0] ? String(next[0]) : "");
      }
      return next;
    });
  }

  async function handleCreate(event) {
    event.preventDefault();
    if (busyKey) return;
    const errs = validateStaffPurchaseForm(createForm);
    setCreateErrors(errs);
    if (Object.keys(errs).length > 0) return;

    setBusyKey("create");
    try {
      await createStaffPurchaseRequest(createForm, token);
      notify({ kind: "success", title: t("ops.purchase.created"), message: createForm.requested_title });
      setCreateForm(EMPTY_CREATE);
      setShowCreate(false);
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.purchase.createSubmit"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function runStatusChange(item, nextStatus, extra = {}) {
    if (busyKey) return;
    const err = validatePurchaseStatusAction({ nextStatus, ...extra });
    if (err === "reject_reason_required") {
      notify({ kind: "error", title: t("ops.purchase.actionReject"), message: t("ops.purchase.rejectReasonRequired") });
      return;
    }
    if (err === "linked_title_required") {
      notify({ kind: "error", title: t("ops.purchase.actionReceive"), message: t("ops.purchase.linkedTitleRequired") });
      return;
    }

    setBusyKey(`${nextStatus}:${item.id}`);
    try {
      await updatePurchaseRequestStatus(item.id, { status: nextStatus, ...extra }, token);
      notify({ kind: "success", title: t("ops.purchase.statusUpdated"), message: item.requested_title });
      setRejectTarget(null);
      setRejectReason("");
      setReceiveTarget(null);
      setLinkedTitleId("");
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.purchase.statusUpdated"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  async function handleMerge(event) {
    event.preventDefault();
    if (busyKey) return;
    const resolvedPrimary = primaryId || String(selectedIds[0] || "");
    const duplicateIds = selectedIds.filter((id) => String(id) !== String(resolvedPrimary));
    const err = validatePurchaseMerge({ primaryId: resolvedPrimary, duplicateIds, items });
    if (err) {
      notify({ kind: "error", title: t("ops.purchase.mergeBtn"), message: t("ops.purchase.mergeBar", { count: selectedIds.length }) });
      return;
    }
    setBusyKey("merge");
    try {
      await mergePurchaseRequests({ primary_id: resolvedPrimary, duplicate_ids: duplicateIds }, token);
      notify({ kind: "success", title: t("ops.purchase.mergeSuccess") });
      setSelectedIds([]);
      setPrimaryId("");
      setAttempt((n) => n + 1);
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.purchase.mergeBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setBusyKey("");
    }
  }

  const selectedItems = items.filter((item) => selectedIds.includes(item.id));

  return (
    <section className="bo-section">
      <div className="bo-page-head">
        <div>
          <h1>{t("ops.purchase.title")}</h1>
          <p>{t("ops.purchase.subtitle")}</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setShowCreate((v) => !v)}>
          {showCreate ? t("ops.purchase.closeForm") : t("ops.purchase.newBtn")}
        </button>
      </div>

      {showCreate && (
        <PurchaseCreatePanel
          createForm={createForm}
          setCreateForm={setCreateForm}
          createErrors={createErrors}
          busyKey={busyKey}
          onSubmit={handleCreate}
          onClose={() => setShowCreate(false)}
          t={t}
        />
      )}

      {rejectTarget && (
        <PurchaseRejectPanel
          target={rejectTarget}
          reason={rejectReason}
          setReason={setRejectReason}
          busyKey={busyKey}
          onSubmit={() => runStatusChange(rejectTarget, "rejected", { reject_reason: rejectReason })}
          onClose={() => setRejectTarget(null)}
          t={t}
        />
      )}

      {receiveTarget && (
        <PurchaseReceivePanel
          target={receiveTarget}
          linkedTitleId={linkedTitleId}
          setLinkedTitleId={setLinkedTitleId}
          busyKey={busyKey}
          onSubmit={() => runStatusChange(receiveTarget, "received", { linked_title_id: linkedTitleId })}
          onClose={() => setReceiveTarget(null)}
          t={t}
        />
      )}

      {selectedItems.length >= 2 && (
        <PurchaseMergeBar
          selectedItems={selectedItems}
          primaryId={primaryId}
          setPrimaryId={setPrimaryId}
          busyKey={busyKey}
          onMerge={handleMerge}
          t={t}
        />
      )}

      <search>
        <div className="bo-filter-bar">
          <label className="bo-field">
            <span>{t("ops.purchase.statusLabel")}</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}>
              {PURCHASE_STATUS_LIST.map((st) => (
                <option key={st} value={st}>
                  {t(`ops.purchase.status.${st}`)}
                </option>
              ))}
              <option value="">{t("ops.purchase.statusAll")}</option>
            </select>
          </label>
          <label className="bo-field bo-field--wide">
            <span>{t("ops.purchase.searchLabel")}</span>
            <input
              type="search"
              placeholder={t("ops.purchase.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
        </div>
      </search>

      {state.status === "loading" && <Loading rows={4} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.purchase.loadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}
      {state.status === "ready" && items.length === 0 && (
        <EmptyState title={t("ops.purchase.emptyTitle")} hint={t("ops.purchase.emptyHint")} />
      )}
      {state.status === "ready" && items.length > 0 && (
        <div className="bo-table-wrap" tabIndex={0} role="region" aria-label={t("ops.purchase.title")}>
          <table className="data-table">
            <thead>
              <tr>
                <th>{t("ops.quality.colSelect")}</th>
                <th>{t("ops.purchase.colTitle")}</th>
                <th>{t("ops.purchase.colSource")}</th>
                <th className="num">{t("ops.purchase.colSupporters")}</th>
                <th>{t("ops.common.status")}</th>
                <th>{t("ops.purchase.colNote")}</th>
                <th>{t("ops.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => {
                const allowed = getAllowedPurchaseTransitions(item.status);
                const mergeable = isMergeablePurchaseStatus(item.status);
                const tone = STATUS_TONE[item.status] || "";
                return (
                  <tr key={item.id}>
                    <td data-label={t("ops.quality.colSelect")}>
                      {mergeable ? (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleMergeSelect(item.id)}
                          aria-label={`${t("ops.quality.colSelect")} #${item.id}`}
                        />
                      ) : (
                        <span className="bo-muted-note">{t("ops.common.emptyDash")}</span>
                      )}
                    </td>
                    <td data-label={t("ops.purchase.colTitle")} className="data-table__break">
                      <strong>{item.requested_title}</strong>
                      <div className="bo-cell-sub">{item.requested_author || t("ops.common.emptyDash")}</div>
                    </td>
                    <td data-label={t("ops.purchase.colSource")}>
                      <div>{t(`ops.purchase.source.${item.source_type || "reader"}`)}</div>
                      <div className="bo-cell-sub tabular">
                        {item.reader_name ? `${item.reader_name} · ` : ""}
                        {formatShortDate(item.created_at) || t("ops.common.emptyDash")}
                      </div>
                    </td>
                    <td data-label={t("ops.purchase.colSupporters")} className="num">
                      <strong>{item.supporter_count ?? 1}</strong>
                    </td>
                    <td data-label={t("ops.common.status")}>
                      <span className={`bo-pill${tone ? ` bo-pill--${tone}` : ""}`}>
                        {t(`ops.purchase.status.${item.status}`)}
                      </span>
                    </td>
                    <td data-label={t("ops.purchase.colNote")} className="data-table__break">
                      <div>{item.reason || t("ops.common.emptyDash")}</div>
                      {item.reject_reason && (
                        <div className="bo-cell-sub">{item.reject_reason}</div>
                      )}
                      {item.linked_title_id && (
                        <div className="bo-cell-sub">
                          <Link to={`/tai-lieu/${item.linked_title_id}`}>
                            {t("ops.purchase.linkedTitleTag", { id: item.linked_title_id })}
                          </Link>
                        </div>
                      )}
                    </td>
                    <td data-label={t("ops.common.actions")}>
                      <div className="bo-actions-cell">
                        {allowed.includes("approved") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => runStatusChange(item, "approved")}
                          >
                            {t("ops.purchase.actionApprove")}
                          </button>
                        )}
                        {allowed.includes("ordered") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => runStatusChange(item, "ordered")}
                          >
                            {t("ops.purchase.actionOrder")}
                          </button>
                        )}
                        {allowed.includes("received") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--primary"
                            disabled={Boolean(busyKey)}
                            onClick={() => {
                              setRejectTarget(null);
                              setReceiveTarget(item);
                              setLinkedTitleId(item.linked_title_id ? String(item.linked_title_id) : "");
                            }}
                          >
                            {t("ops.purchase.actionReceive")}
                          </button>
                        )}
                        {allowed.includes("rejected") && (
                          <button
                            type="button"
                            className="bo-btn-sm bo-btn-sm--danger"
                            disabled={Boolean(busyKey)}
                            onClick={() => {
                              setReceiveTarget(null);
                              setRejectTarget(item);
                              setRejectReason("");
                            }}
                          >
                            {t("ops.purchase.actionReject")}
                          </button>
                        )}
                        {allowed.length === 0 && (
                          <span className="bo-muted-note">{t("ops.common.emptyDash")}</span>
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
    </section>
  );
}
