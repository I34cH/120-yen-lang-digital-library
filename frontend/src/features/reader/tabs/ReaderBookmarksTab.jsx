import { Link } from "react-router";
import { EmptyState } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { removeBookmark } from "../readerApi.js";

export default function ReaderBookmarksTab({ items, token, busyKey, runAction, t }) {
  if (items.length === 0) {
    return (
      <EmptyState title={t("reader.bookmarks.emptyTitle")} hint={t("reader.bookmarks.emptyHint")}>
        <Link className="btn btn--primary" to="/tra-cuu">
          {t("reader.loans.browseCatalog")}
        </Link>
      </EmptyState>
    );
  }

  return (
    <ul className="reader-list">
      {items.map((row) => {
        const titleId = row.title_id || row.id;
        const savedDate = formatShortDate(row.created_at);
        return (
          <li key={titleId} className="reader-list__item">
            <div className="reader-list__content">
              <div className="reader-list__top">
                <Link className="reader-list__title" to={`/tai-lieu/${titleId}`}>
                  {row.title}
                </Link>
                {row.call_number && <span className="reader-cell-sub data-table__mono tabular">{row.call_number}</span>}
              </div>
              {savedDate && (
                <span className="reader-list__date">{t("reader.bookmarks.savedAt", { date: savedDate })}</span>
              )}
            </div>
            <button
              type="button"
              className="btn reader-sm-btn"
              disabled={busyKey === `bm-${titleId}`}
              onClick={() =>
                runAction(
                  `bm-${titleId}`,
                  () => removeBookmark(titleId, token),
                  t("reader.bookmarks.removed")
                )
              }
            >
              {t("reader.bookmarks.remove")}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
