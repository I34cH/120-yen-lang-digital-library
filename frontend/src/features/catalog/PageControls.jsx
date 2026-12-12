import { buildPageNumbers } from "./pagination.js";

export default function PageControls({ page, pages, onChange, t, compact }) {
  if (pages <= 1) return null;
  const items = buildPageNumbers(page, pages);

  return (
    <nav className={compact ? "pager pager--inline" : "pager"} aria-label={t("search.pagination")}>
      <button
        type="button"
        className="pager__btn"
        disabled={page <= 1}
        aria-label={t("search.prev")}
        onClick={() => onChange(page - 1)}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M12.25 5.5 7.75 10l4.5 4.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>

      {items.map((entry, index) =>
        entry === "…" ? (
          <span className="pager__dots" key={`dots-${index}`} aria-hidden="true">
            …
          </span>
        ) : (
          <button
            key={entry}
            type="button"
            className="pager__num"
            aria-current={entry === page ? "page" : undefined}
            aria-label={t("search.goToPage", { page: entry })}
            onClick={() => onChange(entry)}
          >
            {entry}
          </button>
        )
      )}

      <button
        type="button"
        className="pager__btn"
        disabled={page >= pages}
        aria-label={t("search.next")}
        onClick={() => onChange(page + 1)}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="m7.75 5.5 4.5 4.5-4.5 4.5"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </button>
    </nav>
  );
}
