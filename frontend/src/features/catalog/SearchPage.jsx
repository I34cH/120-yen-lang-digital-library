import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import PageBand from "../../shared/components/PageBand.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import AvailabilityBadge from "./AvailabilityBadge.jsx";
import { PAGE_SIZE, SORT_OPTIONS, buildSearchPath, readFilters, toSearchParams } from "./catalogApi.js";
import { DOC_TYPES } from "./docTypes.js";
import "./catalog.css";

const NO_FILTERS = { doc_type: "", year_from: "", year_to: "", available_only: false };

// Builds compact page numbers like [1, 2, 3, "…", 5] for the numbered pager.
function buildPageNumbers(current, total) {
  if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
  const pages = new Set([1, total, current - 1, current, current + 1]);
  const sorted = [...pages].filter((n) => n >= 1 && n <= total).sort((a, b) => a - b);
  const list = [];
  for (let i = 0; i < sorted.length; i += 1) {
    if (i > 0 && sorted[i] - sorted[i - 1] > 1) list.push("…");
    list.push(sorted[i]);
  }
  return list;
}

function DocumentCover({ item, typeLabel }) {
  const docClass = DOC_TYPES.includes(item.doc_type) ? `doc-cover--${item.doc_type}` : "doc-cover--book";
  if (item.cover_url) {
    return (
      <div className={`doc-cover doc-cover--image ${docClass}`}>
        <img src={item.cover_url} alt="" loading="lazy" />
      </div>
    );
  }
  return (
    <div className={`doc-cover ${docClass}`} aria-hidden="true">
      <span className="doc-cover__spine" />
      <div className="doc-cover__body">
        <span className="doc-cover__type">{typeLabel}</span>
        <span className="doc-cover__lines">
          <span />
          <span />
        </span>
        <div className="doc-cover__foot">
          {item.call_number && <span className="doc-cover__code">{item.call_number}</span>}
          {item.pub_year && <span className="doc-cover__year">{item.pub_year}</span>}
        </div>
      </div>
    </div>
  );
}

function PageControls({ page, pages, onChange, t, compact }) {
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

export default function SearchPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  // Changes exactly when the search changes, so it also decides when to call the API again.
  const requestPath = buildSearchPath(filters);

  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState("grid");

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(requestPath, { signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({ status: "ready", items: data.items, total: Number(data.total) || 0 });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
    // t is left out on purpose: switching language must not repeat the request.
  }, [requestPath, attempt]);

  // Any change to the search goes back to page 1, unless the change is the page itself.
  function update(changes) {
    setSearchParams(toSearchParams({ ...filters, page: 1, ...changes }));
  }

  function handleKeyword(event) {
    event.preventDefault();
    update({ q: new FormData(event.currentTarget).get("q").trim() });
  }

  function handleYears(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    update({ year_from: form.get("year_from"), year_to: form.get("year_to") });
  }

  const chips = [
    filters.doc_type && { name: t(`docType.${filters.doc_type}`), clear: { doc_type: "" } },
    (filters.year_from || filters.year_to) && {
      name: `${filters.year_from || "…"} – ${filters.year_to || "…"}`,
      clear: { year_from: "", year_to: "" },
    },
    filters.available_only && { name: t("search.availableOnly"), clear: { available_only: false } },
  ].filter(Boolean);

  const pages = result.status === "ready" ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <>
      <PageBand title={t("search.title")} compact>
        <form className="search-form" role="search" onSubmit={handleKeyword} key={filters.q}>
          <label className="visually-hidden" htmlFor="search-q">
            {t("search.keyword")}
          </label>
          <svg className="search-form__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <circle cx="9" cy="9" r="5.75" stroke="currentColor" strokeWidth="1.8" />
            <path d="m13.5 13.5 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
          <input id="search-q" name="q" type="search" defaultValue={filters.q} placeholder={t("search.placeholder")} />
          <button type="submit" className="btn btn--primary">
            {t("search.submit")}
          </button>
        </form>
      </PageBand>

      <div className="wrap catalog">
        <aside className="filters" aria-label={t("search.filters")}>
          <button
            type="button"
            className="btn filters__toggle"
            aria-expanded={filtersOpen}
            aria-controls="filters-panel"
            onClick={() => setFiltersOpen(!filtersOpen)}
          >
            <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path
                d="M3.5 5.5h13M6 10h8M8.5 14.5h3"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
            {t("search.filters")}
            {chips.length > 0 && ` (${chips.length})`}
          </button>

          <div id="filters-panel" className={filtersOpen ? "filters__panel is-open" : "filters__panel"}>
            <p className="filters__heading">{t("search.filters")}</p>

            <fieldset>
              <legend>{t("search.type")}</legend>
              <label className={filters.doc_type === "" ? "is-checked" : undefined}>
                <input
                  type="radio"
                  name="doc_type"
                  checked={filters.doc_type === ""}
                  onChange={() => update({ doc_type: "" })}
                />
                <span>{t("search.type.all")}</span>
              </label>
              {DOC_TYPES.map((type) => (
                <label key={type} className={filters.doc_type === type ? "is-checked" : undefined}>
                  <input
                    type="radio"
                    name="doc_type"
                    checked={filters.doc_type === type}
                    onChange={() => update({ doc_type: type })}
                  />
                  <span>{t(`docType.${type}`)}</span>
                </label>
              ))}
            </fieldset>

            <form onSubmit={handleYears} key={`${filters.year_from}-${filters.year_to}`}>
              <fieldset>
                <legend>{t("search.year")}</legend>
                <div className="filters__years">
                  <label>
                    <span>{t("search.year.from")}</span>
                    <input name="year_from" type="number" min="1800" max="2100" defaultValue={filters.year_from} />
                  </label>
                  <label>
                    <span>{t("search.year.to")}</span>
                    <input name="year_to" type="number" min="1800" max="2100" defaultValue={filters.year_to} />
                  </label>
                </div>
                <button type="submit" className="btn filters__apply">
                  {t("search.year.apply")}
                </button>
              </fieldset>
            </form>

            <fieldset>
              <label className={filters.available_only ? "is-checked" : undefined}>
                <input
                  type="checkbox"
                  checked={filters.available_only}
                  onChange={(event) => update({ available_only: event.target.checked })}
                />
                <span>{t("search.availableOnly")}</span>
              </label>
            </fieldset>
          </div>
        </aside>

        <section className="results" aria-busy={result.status === "loading"}>
          <div className="results__bar">
            <div className="results__lead">
              <div className="view-switch" role="group" aria-label={t("search.view")}>
                <button
                  type="button"
                  aria-pressed={viewMode === "list"}
                  aria-label={t("search.view.list")}
                  title={t("search.view.list")}
                  onClick={() => setViewMode("list")}
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path
                      d="M4 5.5h12M4 10h12M4 14.5h12"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "grid"}
                  aria-label={t("search.view.grid")}
                  title={t("search.view.grid")}
                  onClick={() => setViewMode("grid")}
                >
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <rect x="3.5" y="3.5" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="11.5" y="3.5" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="3.5" y="11.5" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="11.5" y="11.5" width="5" height="5" rx="1.2" stroke="currentColor" strokeWidth="1.7" />
                  </svg>
                </button>
              </div>

              <p className="results__count" role="status">
                {result.status === "ready" && (
                  <>
                    <span className="results__total">{result.total}</span>
                    <span>{filters.q ? t("search.countUnitFor", { q: filters.q }) : t("search.countUnit")}</span>
                  </>
                )}
              </p>
            </div>

            {result.status === "ready" && result.items.length > 0 && (
              <div className="results__pager-top">
                <PageControls page={filters.page} pages={pages} onChange={(next) => update({ page: next })} t={t} compact />
              </div>
            )}

            <label className="results__sort">
              <span>{t("search.sort")}</span>
              <select value={filters.sort} onChange={(event) => update({ sort: event.target.value })}>
                {SORT_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {t(`search.sort.${option}`)}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {chips.length > 0 && (
            <ul className="chips">
              {chips.map((chip) => (
                <li key={chip.name}>
                  {chip.name}
                  <button type="button" aria-label={t("search.remove", { name: chip.name })} onClick={() => update(chip.clear)}>
                    ×
                  </button>
                </li>
              ))}
              <li className="chips__clear">
                <button type="button" onClick={() => update(NO_FILTERS)}>
                  {t("search.clear")}
                </button>
              </li>
            </ul>
          )}

          {result.status === "loading" && <Loading rows={5} />}

          {result.status === "error" && (
            <ErrorState
              title={t("state.error.title")}
              message={result.message}
              onRetry={() => setAttempt(attempt + 1)}
            />
          )}

          {result.status === "ready" && result.items.length === 0 && (
            <EmptyState title={t("state.empty.title")} hint={t("state.empty.hint")}>
              {chips.length > 0 && (
                <button type="button" className="btn btn--primary" onClick={() => update(NO_FILTERS)}>
                  {t("search.clear")}
                </button>
              )}
            </EmptyState>
          )}

          {result.status === "ready" && result.items.length > 0 && (
            <>
              <ol className={viewMode === "grid" ? "result-grid" : "result-list"}>
                {result.items.map((item) => {
                  const typeLabel = DOC_TYPES.includes(item.doc_type) ? t(`docType.${item.doc_type}`) : item.doc_type;
                  const contributorText = (item.contributors || [])
                    .map((person) => (person.role === "author" ? person.name : `${t(`role.${person.role}`)}: ${person.name}`))
                    .join(" · ");
                  const metaLine = [
                    contributorText,
                    viewMode === "list" && typeLabel,
                    item.pub_year,
                    item.call_number && t("search.callNumber", { value: item.call_number }),
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <li className={viewMode === "grid" ? "result-card" : "result"} key={item.id}>
                      <DocumentCover item={item} typeLabel={typeLabel} />
                      <div className="result__info">
                        <h2 className="result__title">{item.title}</h2>
                        {metaLine && <p className="result__meta">{metaLine}</p>}
                        <AvailabilityBadge availability={item.availability} />
                      </div>
                    </li>
                  );
                })}
              </ol>

              <div className="results__footer">
                <span className="results__page-label">{t("search.page", { page: filters.page, pages })}</span>
                <PageControls page={filters.page} pages={pages} onChange={(next) => update({ page: next })} t={t} />
              </div>
            </>
          )}
        </section>
      </div>
    </>
  );
}
