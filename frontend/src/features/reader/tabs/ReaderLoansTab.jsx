import { Link } from "react-router";
import { EmptyState } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { evaluateRenewEligibility, formatDayMonth, isLoanOverdue, renewOwnLoan } from "../readerApi.js";

export default function ReaderLoansTab({ items, user, token, busyKey, runAction, t }) {
  if (items.length === 0) {
    return (
      <EmptyState title={t("reader.loans.activeEmptyTitle")} hint={t("reader.loans.activeEmptyHint")}>
        <Link className="btn btn--primary" to="/tra-cuu">
          {t("reader.loans.browseCatalog")}
        </Link>
      </EmptyState>
    );
  }

  return (
    <>
      <div className="reader-table-wrap reader-desktop-table">
        <table className="data-table">
          <thead>
            <tr>
              <th>{t("reader.col.title")}</th>
              <th>{t("detail.copies.barcode")}</th>
              <th>{t("detail.copies.circulation")}</th>
              <th>{t("reader.loans.borrowedAt")}</th>
              <th>{t("detail.copies.dueAt")}</th>
              <th>{t("detail.copies.status")}</th>
              <th>{t("reader.col.action")}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((row) => {
              const overdue = isLoanOverdue(row);
              const renewState = evaluateRenewEligibility(row, user);
              const isInLibrary = row.loan_type === "in_library";
              return (
                <tr key={row.id}>
                  <td data-label={t("reader.col.title")}>
                    <div className="reader-cell-title">
                      {row.title_id ? (
                        <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                      ) : (
                        <span>{row.title}</span>
                      )}
                      {Number.isFinite(Number(row.renewal_count)) && Number(row.renewal_count) > 0 && (
                        <span className="reader-cell-sub tabular">
                          {t("reader.loans.renewals")}: {row.renewal_count}
                          {Number.isFinite(Number(row.max_renewals)) ? `/${row.max_renewals}` : ""}
                        </span>
                      )}
                    </div>
                  </td>
                  <td data-label={t("detail.copies.barcode")} className="data-table__mono tabular reader-nowrap">
                    {row.barcode || "—"}
                  </td>
                  <td data-label={t("detail.copies.circulation")} className="reader-nowrap">
                    {t(isInLibrary ? "reader.loans.typeInLibrary" : "reader.loans.typeHome")}
                  </td>
                  <td data-label={t("reader.loans.borrowedAt")} className="tabular reader-nowrap">
                    {formatShortDate(row.borrowed_at) || "—"}
                  </td>
                  <td data-label={t("detail.copies.dueAt")} className="tabular reader-nowrap">
                    {formatShortDate(row.due_at) || "—"}
                  </td>
                  <td data-label={t("detail.copies.status")}>
                    <span className={`badge badge--${overdue ? "unavailable" : "out"}`}>
                      {t(overdue ? "reader.loans.statusOverdue" : "reader.loans.statusBorrowed")}
                    </span>
                  </td>
                  <td data-label={t("reader.col.action")}>
                    {renewState.allowed ? (
                      <button
                        type="button"
                        className="btn reader-sm-btn"
                        disabled={busyKey === `renew-${row.id}`}
                        onClick={() =>
                          runAction(
                            `renew-${row.id}`,
                            () => renewOwnLoan(row.id, token),
                            t("reader.loans.renewed"),
                            "renew"
                          )
                        }
                      >
                        {t("reader.loans.renew")}
                      </button>
                    ) : renewState.reasonKey ? (
                      <span className="reader-action-hint">{t(renewState.reasonKey)}</span>
                    ) : (
                      "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <ul className="reader-mobile-cards" aria-label={t("reader.tab.activeLoans")}>
        {items.map((row) => {
          const overdue = isLoanOverdue(row);
          const renewState = evaluateRenewEligibility(row, user);
          const isInLibrary = row.loan_type === "in_library";
          const borrowedShort = formatDayMonth(row.borrowed_at);
          const dueShort = formatDayMonth(row.due_at);
          const dateSpan = [
            borrowedShort ? t("reader.card.borrowedShort", { date: borrowedShort }) : "",
            dueShort ? t("reader.card.dueShort", { date: dueShort }) : "",
          ]
            .filter(Boolean)
            .join(" → ");

          return (
            <li key={row.id} className="reader-card">
              <div className="reader-card__top">
                <div className="reader-card__heading">
                  {row.title_id ? (
                    <Link className="reader-card__title" to={`/tai-lieu/${row.title_id}`}>
                      {row.title}
                    </Link>
                  ) : (
                    <span className="reader-card__title">{row.title}</span>
                  )}
                  {row.call_number && <span className="reader-card__call tabular">{row.call_number}</span>}
                </div>
                <span className={`badge badge--${overdue ? "unavailable" : "out"}`}>
                  {t(overdue ? "reader.loans.statusOverdue" : "reader.loans.statusBorrowed")}
                </span>
              </div>

              <p className="reader-card__meta">
                {row.barcode && <span className="reader-card__barcode">{row.barcode}</span>}
                {row.barcode && dateSpan && <span className="reader-card__sep" aria-hidden="true">·</span>}
                {dateSpan && <span>{dateSpan}</span>}
                {isInLibrary && (
                  <>
                    <span className="reader-card__sep" aria-hidden="true">·</span>
                    <span>{t("reader.loans.typeInLibrary")}</span>
                  </>
                )}
                {Number.isFinite(Number(row.renewal_count)) && Number(row.renewal_count) > 0 && (
                  <>
                    <span className="reader-card__sep" aria-hidden="true">·</span>
                    <span>
                      {t("reader.loans.renewals")}: {row.renewal_count}
                      {Number.isFinite(Number(row.max_renewals)) ? `/${row.max_renewals}` : ""}
                    </span>
                  </>
                )}
              </p>

              {(renewState.allowed || renewState.reasonKey) && (
                <div className="reader-card__foot">
                  {renewState.allowed ? (
                    <button
                      type="button"
                      className="btn reader-sm-btn"
                      disabled={busyKey === `renew-${row.id}`}
                      onClick={() =>
                        runAction(
                          `renew-${row.id}`,
                          () => renewOwnLoan(row.id, token),
                          t("reader.loans.renewed"),
                          "renew"
                        )
                      }
                    >
                      {t("reader.loans.renew")}
                    </button>
                  ) : (
                    <span className="reader-action-hint">{t(renewState.reasonKey)}</span>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
