import { useSearchParams } from "react-router";
import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import S2LoanSummaryTab from "./S2LoanSummaryTab.jsx";
import S3OverdueDebtTab from "./S3OverdueDebtTab.jsx";
import { S4TopTitlesTab } from "./tabs/S4TopTitlesTab.jsx";
import { S5InventoryStatusTab } from "./tabs/S5InventoryStatusTab.jsx";
import { S6DormantTitlesTab } from "./tabs/S6DormantTitlesTab.jsx";
import { S7HighDemandTab } from "./tabs/S7HighDemandTab.jsx";
import { B1TopKeywordsTab } from "./tabs/B1TopKeywordsTab.jsx";
import { B2ZeroResultsTab } from "./tabs/B2ZeroResultsTab.jsx";
import { B3CategoryInterestTab } from "./tabs/B3CategoryInterestTab.jsx";
import { B4PeakHoursTab } from "./tabs/B4PeakHoursTab.jsx";
import { B5ReaderBehaviorTab } from "./tabs/B5ReaderBehaviorTab.jsx";
import { B6ReaderSegmentsTab } from "./tabs/B6ReaderSegmentsTab.jsx";
import Q1DataQualityTab from "./Q1DataQualityTab.jsx";
import { REPORT_GROUPS, readReportState, toReportSearchParams } from "./reportsApi.js";
import "./reports.css";

// Reports Hub (/thu-thu/bao-cao): covers Spec Section 7 in full (S2–S7, B1–B6, Q1).
export default function ReportsPage() {
  const { t } = useLanguage();
  const [searchParams, setSearchParams] = useSearchParams();
  const state = readReportState(searchParams);

  function update(changes) {
    const next = { ...state, ...changes };
    setSearchParams(toReportSearchParams(next), { replace: true });
  }

  function renderActiveTab() {
    switch (state.report) {
      case "s2":
        return <S2LoanSummaryTab state={state} onUpdate={update} />;
      case "s3":
        return <S3OverdueDebtTab state={state} onUpdate={update} />;
      case "s4":
        return <S4TopTitlesTab />;
      case "s5":
        return <S5InventoryStatusTab />;
      case "s6":
        return <S6DormantTitlesTab />;
      case "s7":
        return <S7HighDemandTab />;
      case "b1":
        return <B1TopKeywordsTab />;
      case "b2":
        return <B2ZeroResultsTab />;
      case "b3":
        return <B3CategoryInterestTab />;
      case "b4":
        return <B4PeakHoursTab />;
      case "b5":
        return <B5ReaderBehaviorTab />;
      case "b6":
        return <B6ReaderSegmentsTab />;
      case "q1":
        return <Q1DataQualityTab />;
      default:
        return <S2LoanSummaryTab state={state} onUpdate={update} />;
    }
  }

  return (
    <section className="reports-page">
      <div className="reports-head">
        <div>
          <h1>{t("reports.title")}</h1>
          <p>{t("reports.lead")}</p>
        </div>
      </div>

      <nav className="reports-nav" role="tablist" aria-label={t("reports.groupsNav")}>
        {REPORT_GROUPS.map((group) => (
          <div key={group.key} className="reports-group">
            <span className="reports-group__label">{t(`reports.group.${group.key}`)}</span>
            <div className="reports-group__tabs">
              {group.tabs.map((tab) => {
                const active = state.report === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={active ? "report-tab-btn is-active" : "report-tab-btn"}
                    onClick={() => update({ report: tab, page: 1 })}
                  >
                    {t(`reports.tab.${tab}`)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div role="tabpanel">{renderActiveTab()}</div>
    </section>
  );
}
