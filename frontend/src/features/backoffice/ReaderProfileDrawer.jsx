import { useEffect, useState } from "react";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import ConfirmDialog from "../../shared/components/ConfirmDialog.jsx";
import { ErrorState, Loading } from "../../shared/components/States.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { useConfirmAction } from "../../shared/hooks/useConfirmAction.js";
import { formatVnd } from "../borrowing/borrowingApi.js";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { isCardExpired, toFriendlyErrorMessage } from "./lifecycleRules.js";
import { fetchReaderProfile, resetReaderPassword } from "./readersAdminApi.js";

// M2 + B5 Reader profile drawer: card lifecycle history, loan history, behaviour stats, and desk password reset.
export default function ReaderProfileDrawer({ reader, onClose }) {
  const { token } = useAuth();
  const { t } = useLanguage();
  const { notify } = useToast();
  const { pending, askConfirm, closeConfirm, acceptConfirm } = useConfirmAction();

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: "loading" });
    fetchReaderProfile(reader.id, token, { signal: controller.signal })
      .then((data) => setState({ status: "ready", profile: data || reader }))
      .catch((error) => {
        if (error.name !== "AbortError") {
          setState({
            status: "error",
            message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
          });
        }
      });
    return () => controller.abort();
  }, [reader, token, attempt, t]);

  async function handleResetPassword() {
    if (resetting) return;
    setResetting(true);
    try {
      const res = await resetReaderPassword(reader.id, token);
      notify({
        kind: "success",
        title: t("ops.readers.resetPwdSuccess"),
        message: res?.temp_password
          ? t("ops.readers.tempPasswordMsg", { password: res.temp_password })
          : reader.full_name,
      });
    } catch (error) {
      notify({
        kind: "error",
        title: t("ops.readers.resetPwdBtn"),
        message: toFriendlyErrorMessage(error, t("ops.common.friendlyError")),
      });
    } finally {
      setResetting(false);
    }
  }

  const profile = state.status === "ready" ? state.profile : reader;
  const expired = isCardExpired(profile.card_expiry);
  const behavior = profile.behavior || {};
  const loanHistory = Array.isArray(profile.loan_history) ? profile.loan_history : [];
  const statusHistory = Array.isArray(profile.status_history) ? profile.status_history : [];

  return (
    <div className="bo-form-panel" role="region" aria-label={t("ops.readers.profileTitle", { name: reader.full_name })}>
      <div className="bo-form-panel__head">
        <div>
          <h2>{t("ops.readers.profileTitle", { name: profile.full_name })}</h2>
          <p className="bo-form-panel__meta tabular">
            <span className="bo-mono">{profile.card_no || profile.student_code}</span>
            {profile.faculty_name && ` · ${profile.faculty_name}`}
            {profile.card_expiry && ` · ${t("ops.readers.colExpiry")}: ${formatShortDate(profile.card_expiry)}`}
            {expired && ` · ${t("ops.readers.expiredBadge")}`}
          </p>
        </div>
        <div className="bo-actions-cell">
          {profile.status !== "closed" && (
            <button
              type="button"
              className="bo-btn-sm"
              disabled={resetting}
              onClick={() =>
                askConfirm({
                  title: t("ops.readers.resetPwdTitle", { name: profile.full_name }),
                  message: t("ops.readers.resetPwdMsg"),
                  confirmLabel: t("ops.readers.resetPwdBtn"),
                  tone: "default",
                  run: handleResetPassword,
                })
              }
            >
              {t("ops.readers.resetPwdBtn")}
            </button>
          )}
          <button type="button" className="bo-btn-sm" onClick={onClose}>
            {t("ops.common.close")}
          </button>
        </div>
      </div>

      {state.status === "loading" && <Loading rows={2} />}
      {state.status === "error" && (
        <ErrorState
          title={t("ops.readers.profileLoadErr")}
          message={state.message}
          onRetry={() => setAttempt((n) => n + 1)}
        />
      )}

      {state.status === "ready" && (
        <>
          <div>
            <h3>{t("ops.readers.b5Title")}</h3>
            <div className="bo-kpi-grid">
              <div className="bo-kpi">
                <span className="bo-kpi__label">{t("ops.readers.b5LateCount")}</span>
                <span className="bo-kpi__value">{behavior.late_count ?? 0}</span>
              </div>
              <div className="bo-kpi">
                <span className="bo-kpi__label">{t("ops.readers.b5AvgLate")}</span>
                <span className="bo-kpi__value">{behavior.avg_late_days ?? 0}</span>
              </div>
              <div className="bo-kpi">
                <span className="bo-kpi__label">{t("ops.readers.b5TotalFines")}</span>
                <span className="bo-kpi__value">{formatVnd(behavior.total_fines ?? profile.total_debt ?? 0)}</span>
              </div>
            </div>
            {Array.isArray(behavior.top_categories) && behavior.top_categories.length > 0 && (
              <div className="bo-subblock">
                <span className="bo-muted-note">{t("ops.readers.b5TopCategories")}: </span>
                <div className="bo-chip-list">
                  {behavior.top_categories.map((cat) => (
                    <span key={cat.name || cat} className="bo-chip">
                      {cat.name || cat}
                      {cat.count ? ` (${cat.count})` : ""}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="bo-form-grid--2">
            <div>
              <h3>{t("ops.readers.historyLoans", { count: loanHistory.length })}</h3>
              {loanHistory.length === 0 ? (
                <p className="bo-muted-note">{t("ops.readers.noHistory")}</p>
              ) : (
                <div className="bo-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("ops.desk.colTitle")}</th>
                        <th className="num">{t("ops.desk.colDueAt")}</th>
                        <th>{t("ops.common.status")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loanHistory.slice(0, 10).map((item) => (
                        <tr key={item.id}>
                          <td data-label={t("ops.desk.colTitle")}>{item.title}</td>
                          <td data-label={t("ops.desk.colDueAt")} className="num">
                            {formatShortDate(item.due_at) || t("ops.common.emptyDash")}
                          </td>
                          <td data-label={t("ops.common.status")}>
                            <span className="bo-pill">{item.status}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <div>
              <h3>{t("ops.readers.historyCard", { count: statusHistory.length })}</h3>
              {statusHistory.length === 0 ? (
                <p className="bo-muted-note">{t("ops.readers.noHistory")}</p>
              ) : (
                <div className="bo-table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>{t("ops.common.actions")}</th>
                        <th>{t("ops.common.status")}</th>
                        <th className="num">{t("ops.readers.colExpiry")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {statusHistory.slice(0, 10).map((ev) => (
                        <tr key={ev.id}>
                          <td data-label={t("ops.common.actions")}>
                            <strong>{ev.action}</strong>
                            {ev.reason && <div className="bo-cell-sub">{ev.reason}</div>}
                          </td>
                          <td data-label={t("ops.common.status")}>
                            {ev.from_status || "—"} → {ev.to_status}
                          </td>
                          <td data-label={t("ops.readers.colExpiry")} className="num">
                            {formatShortDate(ev.changed_at) || t("ops.common.emptyDash")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <ConfirmDialog
        open={Boolean(pending)}
        title={pending?.title || ""}
        message={pending?.message || ""}
        confirmLabel={pending?.confirmLabel || t("ops.common.confirm")}
        cancelLabel={t("ops.common.cancel")}
        tone={pending?.tone}
        busy={resetting}
        onCancel={closeConfirm}
        onConfirm={acceptConfirm}
      />
    </div>
  );
}
