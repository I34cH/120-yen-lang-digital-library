import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import {
  POLICY_FIELDS,
  canToggleStaffActive,
  formatMoneyInput,
  isPolicyRowDirty,
  parseMoneyInput,
} from "./systemAdminApi.js";

const POLICY_COL_KEYS = {
  max_items: "admin.policy.colMaxItems",
  loan_days: "admin.policy.colLoanDays",
  max_renewals: "admin.policy.colMaxRenewals",
  renew_days: "admin.policy.colRenewDays",
  max_reservations: "admin.policy.colMaxRes",
  hold_days: "admin.policy.colHoldDays",
  fine_per_day: "admin.policy.colFineDay",
  lost_fee: "admin.policy.colLostFee",
  max_debt: "admin.policy.colMaxDebt",
};

const SOURCE_META = {
  catalog_edits: { tone: "adm-pill--info", labelKey: "admin.audit.sourceCatalog" },
  copy_status_history: { tone: "adm-pill--warn", labelKey: "admin.audit.sourceCopy" },
  reader_status_history: { tone: "adm-pill--ok", labelKey: "admin.audit.sourceReader" },
};

export default function AdminSectionTables({
  section,
  items,
  currentUserId,
  busyKey,
  policyDrafts,
  onChangePolicy,
  onAskSavePolicy,
  onAskToggleStaff,
  onOpenMergePreview,
}) {
  const { t, lang } = useLanguage();
  const locale = lang === "en" ? "en-US" : "vi-VN";

  if (section === "nhan-vien") {
    return (
      <div className="adm-table-wrap">
        <table className="adm-table adm-table--cards">
          <thead>
            <tr>
              <th>{t("admin.staff.colMember")}</th>
              <th>{t("admin.staff.colRole")}</th>
              <th>{t("admin.staff.colStatus")}</th>
              <th>{t("admin.staff.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((member) => {
              const guard = canToggleStaffActive(member, items, currentUserId);
              const roleLabel = member.role === "admin" ? t("admin.staff.roleAdmin") : t("admin.staff.roleLibrarian");
              let buttonLabel = member.is_active ? t("admin.staff.lock") : t("admin.staff.unlock");
              if (guard.reason === "self") buttonLabel = t("admin.staff.selfTag");
              else if (guard.reason === "last_admin") buttonLabel = t("admin.staff.lastAdminTag");

              return (
                <tr key={member.id}>
                  <td data-label={t("admin.staff.colMember")}>
                    <div>
                      <strong>{member.full_name}</strong>
                      <div className="adm-submeta">{member.email}</div>
                    </div>
                  </td>
                  <td data-label={t("admin.staff.colRole")}>
                    <span className={`adm-pill ${member.role === "admin" ? "adm-pill--info" : ""}`}>
                      {roleLabel}
                    </span>
                  </td>
                  <td data-label={t("admin.staff.colStatus")}>
                    <span className={`adm-pill ${member.is_active ? "adm-pill--ok" : "adm-pill--danger"}`}>
                      {member.is_active ? t("admin.staff.active") : t("admin.staff.locked")}
                    </span>
                  </td>
                  <td data-label={t("admin.staff.colAction")}>
                    <button
                      type="button"
                      className="adm-sm-btn"
                      disabled={Boolean(busyKey) || !guard.allowed}
                      title={guard.reason === "last_admin" ? t("admin.staff.lastAdminWarn") : undefined}
                      onClick={() => onAskToggleStaff(member)}
                    >
                      {buttonLabel}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (section === "chinh-sach") {
    return (
      <div className="adm-table-wrap">
        <table className="adm-table adm-table--policy">
          <thead>
            <tr>
              <th>{t("admin.policy.colType")}</th>
              {POLICY_FIELDS.map(({ key }) => (
                <th key={key} className="num">
                  {t(POLICY_COL_KEYS[key])}
                </th>
              ))}
              <th>{t("admin.policy.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const draft = policyDrafts[row.id] || row;
              const dirty = isPolicyRowDirty(row, draft);
              return (
                <tr key={row.id} className={dirty ? "is-dirty" : undefined}>
                  <td>
                    <strong>{row.name}</strong>
                  </td>
                  {POLICY_FIELDS.map(({ key, min, kind }) => (
                    <td key={key} className="num">
                      {kind === "money" ? (
                        <span className="policy-money">
                          <input
                            className="policy-money__input"
                            type="text"
                            inputMode="numeric"
                            aria-label={`${row.name} — ${t(POLICY_COL_KEYS[key])}`}
                            value={formatMoneyInput(draft[key] ?? 0, lang)}
                            onChange={(e) => onChangePolicy(row.id, key, parseMoneyInput(e.target.value))}
                          />
                          <span className="policy-money__unit" aria-hidden="true">₫</span>
                        </span>
                      ) : (
                        <input
                          className="policy-input"
                          type="number"
                          min={min}
                          aria-label={`${row.name} — ${t(POLICY_COL_KEYS[key])}`}
                          value={draft[key] ?? 0}
                          onChange={(e) =>
                            onChangePolicy(row.id, key, e.target.value === "" ? "" : Number(e.target.value))
                          }
                        />
                      )}
                    </td>
                  ))}
                  <td>
                    <button
                      type="button"
                      className={`adm-sm-btn${dirty ? " adm-sm-btn--primary" : ""}`}
                      disabled={Boolean(busyKey)}
                      onClick={() => onAskSavePolicy(row)}
                    >
                      {t("admin.policy.save")}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  if (section === "gop-trung") {
    return (
      <div className="adm-table-wrap">
        <table className="adm-table adm-table--cards">
          <thead>
            <tr>
              <th>{t("admin.dup.colSource")}</th>
              <th>{t("admin.dup.colTarget")}</th>
              <th className="num">{t("admin.dup.colSimilarity")}</th>
              <th>{t("admin.dup.colAction")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((pair) => {
              const pct = Math.min(100, Math.max(0, Math.round((Number(pair.similarity) || 0) * 100)));
              return (
                <tr key={`${pair.source_id}-${pair.target_id}`}>
                  <td data-label={t("admin.dup.colSource")}>
                    <div>
                      <span>{pair.source_name}</span>
                      <div className="adm-submeta tabular">
                        {t("admin.dup.titlesCount", { count: Number(pair.source_count ?? 0).toLocaleString(locale) })}
                      </div>
                    </div>
                  </td>
                  <td data-label={t("admin.dup.colTarget")}>
                    <div>
                      <strong>{pair.target_name}</strong>
                      <div className="adm-submeta tabular">
                        {t("admin.dup.titlesCount", { count: Number(pair.target_count ?? 0).toLocaleString(locale) })}
                      </div>
                    </div>
                  </td>
                  <td data-label={t("admin.dup.colSimilarity")} className="num">
                    <span className="sim-meter">
                      <span className="sim-meter__track" aria-hidden="true">
                        <span className="sim-meter__fill" style={{ width: `${pct}%` }} />
                      </span>
                      <strong>{pct}%</strong>
                    </span>
                  </td>
                  <td data-label={t("admin.dup.colAction")}>
                    <button
                      type="button"
                      className="adm-sm-btn adm-sm-btn--primary"
                      disabled={Boolean(busyKey)}
                      onClick={() => onOpenMergePreview(pair)}
                    >
                      {t("admin.dup.previewBtn")}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <div className="adm-table-wrap">
      <table className="adm-table adm-table--cards">
        <thead>
          <tr>
            <th>{t("admin.audit.colTime")}</th>
            <th>{t("admin.audit.colActor")}</th>
            <th>{t("admin.audit.colSource")}</th>
            <th>{t("admin.audit.colSummary")}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((log, idx) => {
            const meta = SOURCE_META[log.source_table];
            return (
              <tr key={log.id || idx}>
                <td data-label={t("admin.audit.colTime")} className="adm-mono tabular">
                  {formatShortDate(log.created_at) || "—"}
                </td>
                <td data-label={t("admin.audit.colActor")}>
                  <strong>{log.actor_name || "—"}</strong>
                </td>
                <td data-label={t("admin.audit.colSource")}>
                  <span className={`adm-pill ${meta?.tone || ""}`}>
                    {meta ? t(meta.labelKey) : log.source_table}
                  </span>
                </td>
                <td data-label={t("admin.audit.colSummary")}>{log.summary}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
