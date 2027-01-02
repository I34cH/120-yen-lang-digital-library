import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { localizeContributorName, localizeLanguage } from "../../core/i18n/localizeTaxonomy.js";
import AnimatedNumber from "../../shared/components/AnimatedNumber.jsx";
import { EmptyState, ErrorState, Loading } from "../../shared/components/States.jsx";
import AvailabilityBadge from "./AvailabilityBadge.jsx";
import DocumentCover from "./DocumentCover.jsx";
import PageControls from "./PageControls.jsx";
import SearchFacets from "./SearchFacets.jsx";
import { PAGE_SIZE, SORT_OPTIONS, buildSearchPath, readFilters, toSearchParams } from "./catalogApi.js";
import { DOC_TYPES } from "./docTypes.js";
import { clearRecentSearches, readRecentSearches, saveRecentSearch } from "./recentSearches.js";
import "./catalog.css";

const NO_FILTERS = { doc_type: "", year_from: "", year_to: "", available_only: false };
const MAX_VISIBLE_CONTRIBUTORS = 5;

function formatContributors(contributors, t, lang) {
  const list = contributors || [];
  const shown = list.slice(0, MAX_VISIBLE_CONTRIBUTORS).map((person) => {
    const name = localizeContributorName(person.name, lang);
    return person.role === "author" ? name : `${t(`role.${person.role}`)}: ${name}`;
  });
  if (list.length > MAX_VISIBLE_CONTRIBUTORS) {
    shown.push(`+${list.length - MAX_VISIBLE_CONTRIBUTORS}`);
  }
  return shown.join(" · ");
}

// Modern Academic Catalogue Search page:
// - Structured search header band with serif title + unified search bar
// - 256px sticky left facet column + divided list or cover grid results
export default function SearchPage() {
  const { t, lang } = useLanguage();
  const { token } = useAuth(); // lets the backend attribute searches and views to the reader
  const [searchParams, setSearchParams] = useSearchParams();
  const filters = readFilters(searchParams);
  const requestPath = buildSearchPath(filters);

  const [result, setResult] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [viewMode, setViewMode] = useState("list");
  const [recent, setRecent] = useState(() => readRecentSearches());
  const [isNarrow, setIsNarrow] = useState(() =>
    typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches
  );

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = (event) => setIsNarrow(event.matches);
    setIsNarrow(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(requestPath, { token, signal: controller.signal })
      .then((data) => {
        if (!Array.isArray(data?.items)) throw new Error(t("state.error.format"));
        setResult({ status: "ready", items: data.items, total: Number(data.total) || 0 });
      })
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [requestPath, attempt, token]);

  useEffect(() => {
    if (filters.q) setRecent(saveRecentSearch(filters.q));
  }, [filters.q]);

  function update(changes) {
    setSearchParams(toSearchParams({ ...filters, page: 1, ...changes }));
  }

  function handleKeyword(event) {
    event.preventDefault();
    const keyword = new FormData(event.currentTarget).get("q").trim();
    if (keyword) setRecent(saveRecentSearch(keyword));
    update({ q: keyword });
  }

  function handleClearRecent() {
    setRecent(clearRecentSearches());
  }

  const chips = [
    filters.doc_type && { name: t(`docType.${filters.doc_type}`), clear: { doc_type: "" } },
    (filters.year_from || filters.year_to) && {
      name: `${filters.year_from || "…"} – ${filters.year_to || "…"}`,
      clear: { year_from: "", year_to: "" },
    },
    filters.available_only && { name: t("search.availableOnly"), clear: { available_only: false } },
  ].filter(Boolean);

  const hasAnyQuery = Boolean(filters.q) || chips.length > 0;
  const pages = result.status === "ready" ? Math.max(1, Math.ceil(result.total / PAGE_SIZE)) : 1;

  return (
    <>
      <section className="literature-search-band">
        <div className="wrap literature-search-band__inner">
          <h1 className="literature-search-band__title">{t("search.title")}</h1>
          <search>
            <form className="search-bar" action="/tra-cuu" method="GET" onSubmit={handleKeyword} key={filters.q}>
              <label className="visually-hidden" htmlFor="search-q">
                {t("search.keyword")}
              </label>
              <svg className="search-bar__icon" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="9" cy="9" r="5.5" stroke="currentColor" strokeWidth="1.8" />
                <path d="m13.2 13.2 3.5 3.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
              <input
                id="search-q"
                name="q"
                type="search"
                autoComplete="off"
                defaultValue={filters.q}
                placeholder={isNarrow ? t("search.placeholderShort") : t("search.placeholder")}
              />
              <kbd className="search-bar__kbd" title={t("search.shortcutHint")} aria-hidden="true">
                /
              </kbd>
              <button type="submit" className="search-bar__btn">
                {t("search.submit")}
              </button>
            </form>
          </search>

          {recent.length > 0 && (
            <div className="recent-searches">
              <span className="recent-searches__label">{t("search.recent")}</span>
              <div className="recent-searches__list">
                {recent.map((term) => (
                  <button
                    key={term}
                    type="button"
                    className="recent-searches__chip"
                    onClick={() => update({ q: term })}
                  >
                    {term}
                  </button>
                ))}
              </div>
              <button type="button" className="recent-searches__clear" onClick={handleClearRecent}>
                {t("search.recentClear")}
              </button>
            </div>
          )}

          <div className="literature-search-band__links">
            <Link to="/dich-vu">{t("search.guideLink")}</Link>
            {hasAnyQuery && (
              <button type="button" className="link-btn" onClick={() => update({ q: "", ...NO_FILTERS })}>
                {t("search.browseAll")}
              </button>
            )}
          </div>
        </div>
      </section>

      <div className="wrap catalog">
        <SearchFacets
          filters={filters}
          activeCount={chips.length}
          isOpen={filtersOpen}
          onToggle={() => setFiltersOpen(!filtersOpen)}
          onUpdate={update}
          t={t}
        />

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
                    <path d="M4 5.5h12M4 10h12M4 14.5h12" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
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
                    <rect x="3.5" y="3.5" width="5" height="5" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="11.5" y="3.5" width="5" height="5" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="3.5" y="11.5" width="5" height="5" stroke="currentColor" strokeWidth="1.7" />
                    <rect x="11.5" y="11.5" width="5" height="5" stroke="currentColor" strokeWidth="1.7" />
                  </svg>
                </button>
              </div>

              <p className="results__count" role="status">
                {result.status === "ready" && (
                  <>
                    <span className="results__total">
                      <AnimatedNumber value={result.total} format={(n) => n.toLocaleString()} />
                    </span>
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
                  <span>{chip.name}</span>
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
            <ErrorState title={t("state.error.title")} message={result.message} onRetry={() => setAttempt(attempt + 1)} />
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
                  const contributorText = formatContributors(item.contributors, t, lang);

                  return (
                    <li className={viewMode === "grid" ? "result-card" : "result"} key={item.id}>
                      <Link className="result__cover-link" to={`/tai-lieu/${item.id}`} tabIndex={-1} aria-hidden="true">
                        <DocumentCover item={item} typeLabel={typeLabel} />
                      </Link>
                      <div className="result__info">
                        <div className="result__eyebrow">
                          <span className="result__doctype">{typeLabel}</span>
                          {item.call_number && <span className="result__pid">{item.call_number}</span>}
                        </div>
                        <h2 className="result__title" lang={item.language && item.language.toLowerCase() !== lang ? item.language.toLowerCase() : undefined}>
                          <Link to={`/tai-lieu/${item.id}`}>{item.title}</Link>
                        </h2>
                        {contributorText && <p className="result__authors">{contributorText}</p>}
                        {(item.pub_year || (item.language && item.language.toLowerCase() !== lang)) && (
                          <p className="result__year tabular">
                            {item.pub_year}
                            {item.language && item.language.toLowerCase() !== lang && (
                              <>
                                {item.pub_year ? " · " : ""}
                                {localizeLanguage(item.language, lang)}
                              </>
                            )}
                          </p>
                        )}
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
