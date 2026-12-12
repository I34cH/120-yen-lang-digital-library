import { Link } from "react-router";
import { buildApiUrl } from "../../core/apiClient.js";
import AvailabilityBadge from "./AvailabilityBadge.jsx";
import { describeAvailability } from "./availability.js";
import { filterDownloadableFiles, formatFileSize, formatShortDate } from "./documentDetailApi.js";

// CERN right-hand sticky DocumentCirculation segment:
// background: var(--surface) (#ebedf1), border-top: 2px solid var(--cern-orange) (#f2711c)
export default function DocumentCirculationBox({ doc, lang, t, onOpenTab }) {
  const availability = doc.availability || {};
  const kind = describeAvailability(availability);
  const files = filterDownloadableFiles(doc.files);
  const expectedDate = formatShortDate(availability.earliest_due_at);

  return (
    <aside className="circulation-box" aria-label={t("detail.circulation.title")}>
      {files.length > 0 && (
        <div className="circulation-box__block">
          <h2 className="circulation-box__heading">{t("detail.eitems.title")}</h2>
          <ul className="circulation-files">
            {files.slice(0, 3).map((file) => {
              const sizeText = formatFileSize(file.file_size, lang);
              const kindLabel = t(`fileKind.${file.kind}`);
              const isPublic = file.access_level === "public";
              return (
                <li key={file.id} className="circulation-files__item">
                  <div className="circulation-files__meta">
                    <span className="circulation-files__kind">{kindLabel}</span>
                    {sizeText && <span className="circulation-files__size tabular">{sizeText}</span>}
                  </div>
                  {isPublic && file.download_url ? (
                    <a
                      className="btn circulation-files__btn"
                      href={buildApiUrl(file.download_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("detail.files.download")}
                    </a>
                  ) : (
                    <span className="circulation-files__locked">{t("detail.files.memberRequired")}</span>
                  )}
                </li>
              );
            })}
          </ul>
          {files.length > 3 && (
            <button type="button" className="link-btn" onClick={() => onOpenTab("files")}>
              {t("detail.eitems.seeAll", { count: files.length })}
            </button>
          )}
        </div>
      )}

      <div className="circulation-box__block">
        <h2 className="circulation-box__heading">{t("detail.circulation.title")}</h2>

        <div className="circulation-box__badge">
          <AvailabilityBadge availability={availability} />
        </div>

        <ul className="circulation-bullets">
          {kind === "available" && (
            <>
              <li>{t("detail.circulation.availableNote")}</li>
              {availability.shelves?.length > 0 && (
                <li className="tabular">{t("detail.circulation.shelfList", { shelves: availability.shelves.join(", ") })}</li>
              )}
            </>
          )}

          {kind === "out" && (
            <>
              <li>
                {expectedDate
                  ? t("detail.circulation.expectedBack", { date: expectedDate })
                  : t("detail.circulation.allOutNote")}
              </li>
              {availability.waiting_count > 0 && (
                <li className="tabular">{t("detail.circulation.queueCount", { count: availability.waiting_count })}</li>
              )}
            </>
          )}

          {kind === "reference" && <li>{t("detail.circulation.referenceNote")}</li>}
          {kind === "unavailable" && <li>{t("detail.circulation.unavailableNote")}</li>}
          {kind === "none" && <li>{t("detail.circulation.noneNote")}</li>}
        </ul>

        <div className="circulation-box__actions">
          {kind === "out" ? (
            <Link className="btn btn--primary circulation-box__cta" to="/dich-vu#hold">
              {t("detail.circulation.holdGuide")}
            </Link>
          ) : (
            <Link className="btn circulation-box__cta" to={kind === "reference" ? "/dich-vu#inLibrary" : "/dich-vu#borrow"}>
              {t("detail.circulation.rulesLink")}
            </Link>
          )}
        </div>
      </div>
    </aside>
  );
}
