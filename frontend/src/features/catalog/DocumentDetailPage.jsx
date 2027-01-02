import { Fragment, useEffect, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { apiRequest } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import {
  localizeCategory,
  localizeContributorName,
  localizePublisher,
} from "../../core/i18n/localizeTaxonomy.js";
import { EmptyState, ErrorState } from "../../shared/components/States.jsx";
import { useDocumentTitle } from "../../shared/hooks/useDocumentTitle.js";
import DocumentCirculationBox from "./DocumentCirculationBox.jsx";
import DocumentCover from "./DocumentCover.jsx";
import DocumentDetailTabs from "./DocumentDetailTabs.jsx";
import { buildDocumentDetailPath, buildDocumentTranslationPath, readDetailTab } from "./documentDetailApi.js";
import { DOC_TYPES } from "./docTypes.js";
import "./documentDetail.css";

const ABSTRACT_PREVIEW_LIMIT = 420;

function TranslateIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <circle cx="10" cy="10" r="7.5" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M2.8 10h14.4M10 2.5c2 2.2 3 4.7 3 7.5s-1 5.3-3 7.5c-2-2.2-3-4.7-3-7.5s1-5.3 3-7.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
      />
    </svg>
  );
}

function DetailSkeleton({ label }) {
  return (
    <div className="detail-skeleton" role="status" aria-label={label}>
      <div className="skeleton detail-skeleton__cover" />
      <div className="detail-skeleton__main">
        <div className="skeleton detail-skeleton__title" />
        <div className="skeleton detail-skeleton__line" />
        <div className="skeleton detail-skeleton__body" />
      </div>
      <div className="skeleton detail-skeleton__box" />
    </div>
  );
}

// CERN Library Catalogue DocumentDetails page (/tai-lieu/:id):
// - Breadcrumb trail
// - 3-column top .literature-panel (200px cover | bibliographic summary | sticky orange-topped circulation box)
// - URL-synced underlined tabs (?tab=copies|details|files)
export default function DocumentDetailPage() {
  const { id } = useParams();
  const { t, lang } = useLanguage();
  const { token } = useAuth(); // lets the backend attribute searches and views to the reader
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = readDetailTab(searchParams);
  const requestPath = buildDocumentDetailPath(id);

  const [state, setState] = useState({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [expandedAbstract, setExpandedAbstract] = useState(false);
  const [translation, setTranslation] = useState({ status: "idle", data: null, error: "" });

  useEffect(() => {
    setExpandedAbstract(false);
    if (!requestPath) {
      setState({ status: "notFound" });
      return undefined;
    }

    const controller = new AbortController();
    setState({ status: "loading" });
    apiRequest(requestPath, { token, signal: controller.signal })
      .then((data) => {
        if (!data || typeof data !== "object" || !data.title) {
          throw new Error(t("state.error.format"));
        }
        setState({ status: "ready", doc: data });
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        if (error.status === 404) {
          setState({ status: "notFound" });
          return;
        }
        setState({ status: "error", message: error.message });
      });

    return () => controller.abort();
  }, [requestPath, attempt, token]);

  const doc = state.status === "ready" ? state.doc : null;
  const docLangCode = (doc?.language || "").trim().toLowerCase();
  const isDifferentRecordLang = Boolean(doc && docLangCode && docLangCode !== lang);

  // Auto-translate record title & abstract whenever the UI language differs from the record language.
  useEffect(() => {
    if (!doc || !isDifferentRecordLang) {
      setTranslation({ status: "idle", data: null, error: "" });
      return undefined;
    }
    const translatePath = buildDocumentTranslationPath(doc.id, lang);
    if (!translatePath) return undefined;

    const controller = new AbortController();
    setTranslation({ status: "loading", data: null, error: "" });
    apiRequest(translatePath, { signal: controller.signal })
      .then((data) => {
        if (!data?.translated_title) throw new Error("empty");
        setTranslation({ status: "shown", data, error: "" });
      })
      .catch((error) => {
        if (error.name === "AbortError") return;
        setTranslation({ status: "error", data: null, error: "" });
      });
    return () => controller.abort();
  }, [doc?.id, isDifferentRecordLang, lang]);

  function handleSelectTab(nextTab) {
    const next = new URLSearchParams(searchParams);
    if (nextTab === "copies") next.delete("tab");
    else next.set("tab", nextTab);
    setSearchParams(next, { replace: true });
  }

  const showingTranslated = translation.status === "shown" && Boolean(translation.data);
  const displayTitle = showingTranslated ? translation.data.translated_title : doc?.title || "";
  useDocumentTitle(doc ? displayTitle : t("detail.current"));
  const typeLabel = doc
    ? DOC_TYPES.includes(doc.doc_type)
      ? t(`docType.${doc.doc_type}`)
      : doc.doc_type
    : "";
  const abstractText = (
    showingTranslated
      ? translation.data.translated_summary || doc?.summary || doc?.abstract || ""
      : doc?.summary || doc?.abstract || ""
  ).trim();
  const canCollapseAbstract = abstractText.length > ABSTRACT_PREVIEW_LIMIT;
  const shownAbstract =
    canCollapseAbstract && !expandedAbstract ? `${abstractText.slice(0, ABSTRACT_PREVIEW_LIMIT).trimEnd()}…` : abstractText;

  async function handleToggleTranslation() {
    if (!doc || translation.status === "loading") return;
    if (translation.status === "shown") {
      setTranslation((prev) => ({ ...prev, status: "hidden", error: "" }));
      return;
    }
    if (translation.data && translation.data.target_lang === lang) {
      setTranslation((prev) => ({ ...prev, status: "shown", error: "" }));
      return;
    }
    const translatePath = buildDocumentTranslationPath(doc.id, lang);
    if (!translatePath) return;
    setTranslation({ status: "loading", data: null, error: "" });
    try {
      const data = await apiRequest(translatePath);
      if (!data?.translated_title) throw new Error(t("detail.translate.error"));
      setTranslation({ status: "shown", data, error: "" });
    } catch {
      setTranslation({ status: "error", data: null, error: t("detail.translate.error") });
    }
  }

  return (
    <div className="wrap detail-page">
      <nav className="breadcrumbs" aria-label={t("detail.breadcrumb")}>
        <ol>
          <li>
            <Link to="/">{t("nav.home")}</Link>
          </li>
          <li>
            <Link to="/tra-cuu">{t("nav.search")}</Link>
          </li>
          <li aria-current="page">{doc ? displayTitle : t("detail.current")}</li>
        </ol>
      </nav>

      {state.status === "loading" && <DetailSkeleton label={t("state.loading")} />}

      {state.status === "notFound" && (
        <EmptyState title={t("detail.notFound.title")} hint={t("detail.notFound.hint")}>
          <Link className="btn btn--primary" to="/tra-cuu">
            {t("detail.backToSearch")}
          </Link>
        </EmptyState>
      )}

      {state.status === "error" && (
        <ErrorState
          title={t("detail.error.title")}
          message={state.message}
          onRetry={() => setAttempt(attempt + 1)}
        />
      )}

      {doc && (
        <>
          <article className="literature-panel">
            <div className="literature-panel__cover">
              <DocumentCover item={doc} typeLabel={typeLabel} />
            </div>

            <div className="literature-panel__summary">
              <div className="literature-panel__eyebrow">
                <span className="literature-panel__doctype">{typeLabel}</span>
                {doc.call_number && <span className="literature-panel__call tabular">{doc.call_number}</span>}
                {isDifferentRecordLang && (
                  <button
                    type="button"
                    className={`literature-panel__translate${showingTranslated ? " is-active" : ""}`}
                    disabled={translation.status === "loading"}
                    aria-pressed={showingTranslated}
                    title={showingTranslated ? t("detail.translate.translatedNote") : t("detail.translate.action")}
                    onClick={handleToggleTranslation}
                  >
                    <TranslateIcon />
                    <span>
                      {translation.status === "loading"
                        ? t("detail.translate.loading")
                        : showingTranslated
                          ? t("detail.translate.showOriginal")
                          : t("detail.translate.short")}
                    </span>
                  </button>
                )}
              </div>

              {translation.error && (
                <p className="literature-panel__translate-err" role="alert">
                  {translation.error}
                </p>
              )}

              <h1
                className="literature-panel__title"
                lang={isDifferentRecordLang && !showingTranslated ? docLangCode : undefined}
              >
                {displayTitle}
              </h1>

              {doc.contributors?.length > 0 && (
                <p className="literature-panel__contributors">
                  {doc.contributors.map((person, idx) => (
                    <Fragment key={`${person.role}-${person.name}-${idx}`}>
                      {idx > 0 && <span className="literature-panel__sep"> · </span>}
                      {person.role !== "author" && (
                        <span className="literature-panel__role">{t(`role.${person.role}`)}: </span>
                      )}
                      <Link to={`/tra-cuu?q=${encodeURIComponent(person.name)}`}>
                        {localizeContributorName(person.name, lang)}
                      </Link>
                    </Fragment>
                  ))}
                </p>
              )}

              {(doc.publisher || doc.pub_year || doc.pub_year_raw) && (
                <p className="literature-panel__imprint">
                  {doc.publisher && (
                    <>
                      <span>{t("detail.publishedBy")} </span>
                      <strong>{localizePublisher(doc.publisher, lang)}</strong>
                    </>
                  )}
                  {(doc.pub_year || doc.pub_year_raw) && (
                    <>
                      {doc.publisher && " · "}
                      <strong className="tabular">{doc.pub_year || doc.pub_year_raw}</strong>
                    </>
                  )}
                </p>
              )}

              {shownAbstract && (
                <div className="literature-panel__abstract">
                  <p lang={isDifferentRecordLang && !showingTranslated ? docLangCode : undefined}>{shownAbstract}</p>
                  {canCollapseAbstract && (
                    <button
                      type="button"
                      className="link-btn literature-panel__more"
                      onClick={() => setExpandedAbstract(!expandedAbstract)}
                    >
                      {expandedAbstract ? t("detail.showLess") : t("detail.showMore")}
                    </button>
                  )}
                </div>
              )}

              {doc.categories?.length > 0 && (
                <ul className="detail-tags" aria-label={t("detail.meta.categories")}>
                  {doc.categories.map((cat) => (
                    <li key={cat.id || cat.name}>
                      <Link className="subject-tag" to={`/tra-cuu?q=${encodeURIComponent(cat.name)}`}>
                        {localizeCategory(cat, lang)}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <DocumentCirculationBox doc={doc} lang={lang} t={t} onOpenTab={handleSelectTab} />
          </article>

          <DocumentDetailTabs doc={doc} activeTab={activeTab} onSelectTab={handleSelectTab} lang={lang} t={t} />
        </>
      )}
    </div>
  );
}
