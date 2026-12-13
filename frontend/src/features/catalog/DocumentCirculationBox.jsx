import { useState } from "react";
import { Link } from "react-router";
import { apiDownloadFile, buildApiUrl } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import AvailabilityBadge from "./AvailabilityBadge.jsx";
import { describeAvailability } from "./availability.js";
import {
  canDownloadFile,
  filterDownloadableFiles,
  formatFileSize,
  formatShortDate,
  resolveFileDownloadPath,
} from "./documentDetailApi.js";

// Sticky right-hand Circulation & Digital Files summary panel.
export default function DocumentCirculationBox({ doc, lang, t, onOpenTab }) {
  const { isAuthenticated, token } = useAuth();
  const { notify } = useToast();
  const [downloadingId, setDownloadingId] = useState(null);

  const availability = doc.availability || {};
  const kind = describeAvailability(availability);
  const files = filterDownloadableFiles(doc.files);
  const expectedDate = formatShortDate(availability.earliest_due_at);

  async function handleMemberDownload(file, downloadPath) {
    setDownloadingId(file.id);
    try {
      await apiDownloadFile(downloadPath, { token, filename: file.original_name });
    } catch (error) {
      notify({
        kind: "error",
        title: t("detail.files.downloadError"),
        message: error.message,
      });
    } finally {
      setDownloadingId(null);
    }
  }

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
              const downloadPath = resolveFileDownloadPath(file);
              const allowed = canDownloadFile(file, isAuthenticated);

              return (
                <li key={file.id} className="circulation-files__item">
                  <div className="circulation-files__meta">
                    <span className="circulation-files__kind">{kindLabel}</span>
                    {sizeText && <span className="circulation-files__size tabular">{sizeText}</span>}
                  </div>

                  {isPublic && downloadPath ? (
                    <a
                      className="btn circulation-files__btn"
                      href={buildApiUrl(downloadPath)}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t("detail.files.download")}
                    </a>
                  ) : allowed ? (
                    <button
                      type="button"
                      className="btn circulation-files__btn"
                      disabled={downloadingId === file.id}
                      onClick={() => handleMemberDownload(file, downloadPath)}
                    >
                      {downloadingId === file.id ? t("detail.files.downloading") : t("detail.files.download")}
                    </button>
                  ) : (
                    <Link className="circulation-files__signin" to="/dang-nhap">
                      {t("detail.files.signInToDownload")}
                    </Link>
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
