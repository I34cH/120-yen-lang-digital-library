import { DOC_TYPES } from "./docTypes.js";

// CERN .search-aggregations left column (card.overrides lines 812-833):
// flat square-cornered facet blocks, UPPERCASE headings, normal-weight option labels.
export default function SearchFacets({ filters, activeCount, isOpen, onToggle, onUpdate, t }) {
  function handleYears(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    onUpdate({ year_from: form.get("year_from"), year_to: form.get("year_to") });
  }

  return (
    <aside className="filters" aria-label={t("search.filters")}>
      <button
        type="button"
        className="btn filters__toggle"
        aria-expanded={isOpen}
        aria-controls="filters-panel"
        onClick={onToggle}
      >
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M3.5 5.5h13M6 10h8M8.5 14.5h3"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
        <span>
          {t("search.filters")}
          {activeCount > 0 ? ` (${activeCount})` : ""}
        </span>
      </button>

      <div id="filters-panel" className={isOpen ? "filters__panel is-open" : "filters__panel"}>
        <div className="facet-card">
          <fieldset>
            <legend className="facet-card__header">{t("search.type")}</legend>
            <label className={filters.doc_type === "" ? "facet-option is-checked" : "facet-option"}>
              <input
                type="radio"
                name="doc_type"
                checked={filters.doc_type === ""}
                onChange={() => onUpdate({ doc_type: "" })}
              />
              <span>{t("search.type.all")}</span>
            </label>
            {DOC_TYPES.map((type) => (
              <label key={type} className={filters.doc_type === type ? "facet-option is-checked" : "facet-option"}>
                <input
                  type="radio"
                  name="doc_type"
                  checked={filters.doc_type === type}
                  onChange={() => onUpdate({ doc_type: type })}
                />
                <span>{t(`docType.${type}`)}</span>
              </label>
            ))}
          </fieldset>
        </div>

        <div className="facet-card">
          <fieldset>
            <legend className="facet-card__header">{t("search.filters")}</legend>
            <label className={filters.available_only ? "facet-option is-checked" : "facet-option"}>
              <input
                type="checkbox"
                checked={filters.available_only}
                onChange={(event) => onUpdate({ available_only: event.target.checked })}
              />
              <span>{t("search.availableOnly")}</span>
            </label>
          </fieldset>
        </div>

        <div className="facet-card">
          <form onSubmit={handleYears} key={`${filters.year_from}-${filters.year_to}`}>
            <fieldset>
              <legend className="facet-card__header">{t("search.year")}</legend>
              <div className="filters__years">
                <label className="filters__year-field">
                  <span>{t("search.year.from")}</span>
                  <input name="year_from" type="number" min="1800" max="2100" defaultValue={filters.year_from} />
                </label>
                <label className="filters__year-field">
                  <span>{t("search.year.to")}</span>
                  <input name="year_to" type="number" min="1800" max="2100" defaultValue={filters.year_to} />
                </label>
              </div>
              <button type="submit" className="btn filters__apply">
                {t("search.year.apply")}
              </button>
            </fieldset>
          </form>
        </div>
      </div>
    </aside>
  );
}
