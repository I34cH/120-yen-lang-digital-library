import { Link } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { EmptyState } from "../../shared/components/States.jsx";
import PageControls from "../catalog/PageControls.jsx";
import { formatShortDate } from "../catalog/documentDetailApi.js";
import { HISTORY_PAGE_SIZE, HISTORY_STATUSES, formatDayMonth, getReturnConditionKey } from "./readerApi.js";

const FILTER_LABELS = {
  all: "reader.history.filterAll",
  returned: "reader.history.filterReturned",
  lost: "reader.history.filterLost",
};

// Spec M9: Reader Loan History tab (returned & lost loans, paginated, filterable by outcome).
export default function ReaderHistoryTab({ data, statusFilter, page, onFilterChange, onPageChange }) {
  const { t } = useLanguage();
  const items = Array.isArray(data?.items) ? data.items : [];
  const total = Number.isFinite(Number(data?.total)) ? Number(data.total) : items.length;
  const pageSize = Number.isFinite(Number(data?.page_size)) && Number(data.page_size) > 0
    ? Number(data.page_size)
    : HISTORY_PAGE_SIZE;
  const pages = Math.max(1, Math.ceil(total / pageSize));

  return (
    <div className="reader-stack">
      <div className="reader-toolbar">
        <div className="reader-filter-group" role="group" aria-label={t("reader.history.filterLabel")}>
          {HISTORY_STATUSES.map((status) => (
            <button
              key={status}
              type="button"
              className="reader-filter-btn"
              aria-pressed={statusFilter === status}
              onClick={() => onFilterChange(status)}
            >
              {t(FILTER_LABELS[status])}
            </button>
          ))}
        </div>
        <p className="reader-toolbar__summary tabular">{t("reader.history.summary", { count: total })}</p>
      </div>

      {items.length === 0 ? (
        <EmptyState title={t("reader.history.emptyTitle")} hint={t("reader.history.emptyHint")}>
          <Link className="btn btn--primary" to="/tra-cuu">
            {t("reader.loans.browseCatalog")}
          </Link>
        </EmptyState>
      ) : (
        <>
          <div className="reader-table-wrap reader-desktop-table">
            <table className="data-table">
              <thead>
                <tr>
                  <th>{t("reader.col.title")}</th>
                  <th>{t("detail.copies.barcode")}</th>
                  <th>{t("reader.loans.borrowedAt")}</th>
                  <th>{t("reader.history.returnedAt")}</th>
                  <th>{t("detail.copies.status")}</th>
                  <th>{t("reader.history.condition")}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((row) => {
                  const isLost = row.status === "lost";
                  const condKey = getReturnConditionKey(row.return_condition);
                  return (
                    <tr key={row.id}>
                      <td data-label={t("reader.col.title")}>
                        <div className="reader-cell-title">
                          {row.title_id ? (
                            <Link to={`/tai-lieu/${row.title_id}`}>{row.title}</Link>
                          ) : (
                            <span>{row.title}</span>
                          )}
                          {row.call_number && <span className="reader-cell-sub data-table__mono tabular">{row.call_number}</span>}
                        </div>
                      </td>
                      <td data-label={t("detail.copies.barcode")} className="data-table__mono tabular reader-nowrap">
                        {row.barcode || "—"}
                      </td>
                      <td data-label={t("reader.loans.borrowedAt")} className="tabular reader-nowrap">
                        {formatShortDate(row.borrowed_at) || "—"}
                      </td>
                      <td data-label={t("reader.history.returnedAt")} className="tabular reader-nowrap">
                        {formatShortDate(row.returned_at) || "—"}
                      </td>
                      <td data-label={t("detail.copies.status")}>
                        <span className={`badge badge--${isLost ? "unavailable" : "available"}`}>
                          {t(isLost ? "reader.loans.statusLost" : "reader.loans.statusReturned")}
                        </span>
                      </td>
                      <td data-label={t("reader.history.condition")}>
                        {condKey ? t(condKey) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ul className="reader-mobile-cards" aria-label={t("reader.tab.history")}>
            {items.map((row) => {
              const isLost = row.status === "lost";
              const condKey = getReturnConditionKey(row.return_condition);
              const borrowedShort = formatDayMonth(row.borrowed_at);
              const endedShort = formatDayMonth(row.returned_at);
              const dateSpan = [
                borrowedShort ? t("reader.card.borrowedShort", { date: borrowedShort }) : "",
                endedShort
                  ? t(isLost ? "reader.card.lostShort" : "reader.card.returnedShort", { date: endedShort })
                  : "",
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
                    <span className={`badge badge--${isLost ? "unavailable" : "available"}`}>
                      {t(isLost ? "reader.loans.statusLost" : "reader.loans.statusReturned")}
                    </span>
                  </div>

                  <p className="reader-card__meta">
                    {row.barcode && <span className="reader-card__barcode">{row.barcode}</span>}
                    {row.barcode && dateSpan && <span className="reader-card__sep" aria-hidden="true">·</span>}
                    {dateSpan && <span>{dateSpan}</span>}
                    {condKey && (
                      <>
                        <span className="reader-card__sep" aria-hidden="true">·</span>
                        <span>{t(condKey)}</span>
                      </>
                    )}
                  </p>
                </li>
              );
            })}
          </ul>

          {pages > 1 && (
            <div className="reader-pager">
              <PageControls page={page} pages={pages} onChange={onPageChange} t={t} />
            </div>
          )}
        </>
      )}
    </div>
  );
}
