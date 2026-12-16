import { useEffect, useState } from "react";
import { apiRequest } from "../../../core/apiClient.js";
import { useAuth } from "../../../core/auth/AuthContext.jsx";
import { useLanguage } from "../../../core/i18n/LanguageContext.jsx";
import { EmptyState, ErrorState, Loading } from "../../../shared/components/States.jsx";
import { useToast } from "../../../shared/components/ToastContext.jsx";
import { formatVnd } from "../../borrowing/borrowingApi.js";
import { buildB5Path, computeMaxLoanCount, downloadCsv } from "../reportsApi.js";

// B5: Individual patron behaviour profile (Librarian/Admin only per spec 7.2).
export function B5ReaderBehaviorTab() {
  const { token } = useAuth();
  const { t, lang } = useLanguage();
  const { notify } = useToast();
  const locale = lang === "en" ? "en-US" : "vi-VN";
  const [input, setInput] = useState("");
  const [submitted, setSubmitted] = useState("");
  const [result, setResult] = useState({ status: "idle" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const path = buildB5Path({ q: submitted });
    if (!path) {
      setResult({ status: "idle" });
      return undefined;
    }
    const controller = new AbortController();
    setResult({ status: "loading" });
    apiRequest(path, { token, signal: controller.signal })
      .then((data) => setResult({ status: "ready", data: data || {} }))
      .catch((error) => {
        if (error.name !== "AbortError") setResult({ status: "error", message: error.message });
      });
    return () => controller.abort();
  }, [submitted, token, attempt]);

  function handleSubmit(event) {
    event.preventDefault();
    const clean = input.trim();
    if (!clean) return;
    setSubmitted(clean);
    setAttempt((n) => n + 1);
  }

  function exportCsv() {
    if (result.status !== "ready" || !result.data?.reader) return;
    const { reader, top_categories = [] } = result.data;
    downloadCsv(
      `report-b5-reader-${reader.card_no || reader.id}.csv`,
      [t("reports.s4.colRank"), t("reports.s4.colCategory"), t("reports.s4.colLoans")],
      top_categories.map((c, idx) => [c.rank ?? idx + 1, c.category_name, c.loan_count ?? 0])
    );
    notify({ kind: "success", title: t("reports.exported"), message: `report-b5-reader-${reader.card_no || reader.id}.csv` });
  }

  const topCategories = result.status === "ready" && Array.isArray(result.data?.top_categories) ? result.data.top_categories : [];
  const maxCatLoans = computeMaxLoanCount(topCategories);

  return (
    <div className="report-pane">
      <div className="report-pane__intro">
        <span>{t("reports.b5.privacyNote")}</span>
        <button type="button" className="report-sm-btn" disabled={result.status !== "ready" || !result.data?.reader} onClick={exportCsv}>
          {t("reports.exportCsv")}
        </button>
      </div>

      <form className="report-filters" onSubmit={handleSubmit}>
        <label className="report-field report-field--wide">
          <span>{t("reports.b5.queryLabel")}</span>
          <input
            type="search"
            placeholder={t("reports.b5.queryPlaceholder")}
            value={input}
            onChange={(e) => setInput(e.target.value)}
          />
        </label>
        <button type="submit" className="btn btn--primary">
          {t("reports.b5.searchBtn")}
        </button>
      </form>

      {result.status === "idle" && (
        <EmptyState title={t("reports.b5.promptTitle")} hint={t("reports.b5.promptHint")} />
      )}
      {result.status === "loading" && <Loading rows={3} />}
      {result.status === "error" && (
        <ErrorState title={t("reports.errorTitle")} message={result.message} onRetry={() => setAttempt((n) => n + 1)} />
      )}
      {result.status === "ready" && result.data?.reader && (
        <div className="b5-profile">
          <div className="b5-profile__head">
            <div>
              <h2>{result.data.reader.full_name}</h2>
              <p className="report-sub">
                <span className="report-mono">{result.data.reader.card_no}</span>
                {result.data.reader.student_code && <> · <span className="report-mono">{result.data.reader.student_code}</span></>}
                {result.data.reader.faculty_name && <> · {result.data.reader.faculty_name}</>}
                {result.data.reader.reader_type_name && <> · {result.data.reader.reader_type_name}</>}
              </p>
            </div>
            <span className={`r-tag ${result.data.reader.status === "active" ? "r-tag--ok" : "r-tag--warn"}`}>
              {t(`reports.b5.status.${result.data.reader.status}`)}
            </span>
          </div>

          <div className="report-kpis">
            <div className="report-kpi">
              <span className="report-kpi__label">{t("reports.b5.totalLoans")}</span>
              <span className="report-kpi__val">{Number(result.data.metrics?.total_loans ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi report-kpi--warn">
              <span className="report-kpi__label">{t("reports.b5.lateCount")}</span>
              <span className="report-kpi__val">{Number(result.data.metrics?.late_count ?? 0).toLocaleString(locale)}</span>
            </div>
            <div className="report-kpi">
              <span className="report-kpi__label">{t("reports.b5.avgLate")}</span>
              <span className="report-kpi__val">
                {t("reports.s3.daysSuffix", { count: Number(result.data.metrics?.avg_days_late ?? 0).toFixed(1) })}
              </span>
            </div>
            <div className="report-kpi report-kpi--danger">
              <span className="report-kpi__label">{t("reports.b5.totalFines")}</span>
              <span className="report-kpi__val">{formatVnd(result.data.metrics?.total_fines ?? 0)}</span>
              <span className="report-kpi__sub">
                {t("reports.b5.currentDebt", { amount: formatVnd(result.data.metrics?.debt_total ?? 0) })}
              </span>
            </div>
          </div>

          {topCategories.length > 0 && (
            <div className="q1-block">
              <h3 className="q1-block__title">{t("reports.b5.topCategories")}</h3>
              <div className="report-table-wrap report-table-wrap--cards">
                <table className="report-table report-table--cards">
                  <thead>
                    <tr>
                      <th className="num">{t("reports.s4.colRank")}</th>
                      <th>{t("reports.s4.colCategory")}</th>
                      <th className="num">{t("reports.s4.colLoans")}</th>
                      <th>{t("reports.s2.colShare")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {topCategories.map((cat, idx) => {
                      const count = Number(cat.loan_count) || 0;
                      const pct = Math.round((count / maxCatLoans) * 100);
                      return (
                        <tr key={`${cat.category_name}-${idx}`}>
                          <td data-label={t("reports.s4.colRank")} className="num">#{cat.rank ?? idx + 1}</td>
                          <td data-label={t("reports.s4.colCategory")}><strong>{cat.category_name}</strong></td>
                          <td data-label={t("reports.s4.colLoans")} className="num"><strong>{count.toLocaleString(locale)}</strong></td>
                          <td data-label={t("reports.s2.colShare")}>
                            <div className="report-bar" aria-hidden="true">
                              <span className="report-bar__fill" style={{ width: `${pct}%` }} />
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
