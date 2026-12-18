import { EmptyState } from "../../../shared/components/States.jsx";
import { formatShortDate } from "../../catalog/documentDetailApi.js";
import { getNotificationTypeKey, markAllNotificationsRead, markNotificationRead } from "../readerApi.js";

export default function ReaderNotificationsTab({ items, unreadCount, token, busyKey, runAction, t }) {
  if (items.length === 0) {
    return <EmptyState title={t("reader.notifications.emptyTitle")} hint={t("reader.notifications.emptyHint")} />;
  }

  return (
    <div className="reader-stack">
      {unreadCount > 0 && (
        <div className="reader-toolbar">
          <span className="reader-toolbar__summary tabular">
            {t("reader.notifications.unreadCount", { count: unreadCount })}
          </span>
          <button
            type="button"
            className="btn reader-sm-btn"
            disabled={busyKey === "noti-all"}
            onClick={() =>
              runAction(
                "noti-all",
                () => markAllNotificationsRead(token),
                t("reader.notifications.markedAll")
              )
            }
          >
            {t("reader.notifications.markAllRead")}
          </button>
        </div>
      )}
      <ul className="reader-list">
        {items.map((row) => {
          const typeKey = getNotificationTypeKey(row.type);
          const createdDate = formatShortDate(row.created_at);
          return (
            <li
              key={row.id}
              className={row.is_read ? "reader-list__item" : "reader-list__item is-unread"}
            >
              <div className="reader-list__content">
                <div className="reader-list__top">
                  {typeKey && (
                    <span className={`badge badge--${row.is_read ? "none" : "reference"}`}>
                      {t(typeKey)}
                    </span>
                  )}
                  {row.title && <strong className="reader-list__title">{row.title}</strong>}
                  {createdDate && <span className="reader-list__date">{createdDate}</span>}
                </div>
                {row.message && <p className="reader-list__text">{row.message}</p>}
              </div>
              {!row.is_read && (
                <button
                  type="button"
                  className="btn reader-sm-btn"
                  disabled={busyKey === `noti-${row.id}`}
                  onClick={() =>
                    runAction(
                      `noti-${row.id}`,
                      () => markNotificationRead(row.id, token),
                      t("reader.notifications.marked")
                    )
                  }
                >
                  {t("reader.notifications.markRead")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
