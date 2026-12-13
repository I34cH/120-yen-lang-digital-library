import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { apiDownloadFile, buildApiUrl } from "../../core/apiClient.js";
import { useAuth } from "../../core/auth/AuthContext.jsx";
import { useToast } from "../../shared/components/ToastContext.jsx";
import { buildLoginRedirectPath, getReaderCardState } from "../auth/authApi.js";
import { createBookmark, createReservation, removeBookmark } from "../reader/readerApi.js";
import AvailabilityBadge from "./AvailabilityBadge.jsx";
import { describeAvailability } from "./availability.js";
import {
  canDownloadFile,
  classifyReservationError,
  evaluateBookmarkAction,
  evaluateReservationAction,
  filterDownloadableFiles,
  formatFileSize,
  formatShortDate,
  resolveFileDownloadPath,
} from "./documentDetailApi.js";
import "../reader/reader.css";

function BookmarkIcon({ filled }) {
  return (
    <svg viewBox="0 0 20 20" fill={filled ? "currentColor" : "none"} aria-hidden="true">
      <path
        d="M5.25 3.5h9.5a.75.75 0 0 1 .75.75v12.5l-5.5-3.25-5.5 3.25V4.25a.75.75 0 0 1 .75-.75Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Sticky right-hand Circulation & Digital Files summary panel.
export default function DocumentCirculationBox({ doc, lang, t, onOpenTab }) {
  const { user, isAuthenticated, token } = useAuth();
  const { notify } = useToast();
  const location = useLocation();
  const navigate = useNavigate();

  const [downloadingId, setDownloadingId] = useState(null);
  const [reserving, setReserving] = useState(false);
  const [reserved, setReserved] = useState(() => Boolean(doc?.reader_state?.has_active_reservation));
  const [reserveFeedback, setReserveFeedback] = useState(null);
  const [bookmarkBusy, setBookmarkBusy] = useState(false);
  const [bookmarked, setBookmarked] = useState(() => Boolean(doc?.reader_state?.is_bookmarked));

  useEffect(() => {
    setReserved(Boolean(doc?.reader_state?.has_active_reservation));
    setBookmarked(Boolean(doc?.reader_state?.is_bookmarked));
    setReserveFeedback(null);
  }, [doc?.id, doc?.reader_state?.has_active_reservation, doc?.reader_state?.is_bookmarked]);

  const availability = doc.availability || {};
  const kind = describeAvailability(availability);
  const files = filterDownloadableFiles(doc.files);
  const expectedDate = formatShortDate(availability.earliest_due_at);
  const loginNextUrl = buildLoginRedirectPath(location.pathname, location.search);
  const cardState = getReaderCardState(user);

  const reserveAction = evaluateReservationAction({
    availabilityKind: kind,
    isAuthenticated,
    user,
    alreadyReserved: reserved,
  });
  const bookmarkAction = evaluateBookmarkAction({ isAuthenticated, user });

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

  async function handleReserveClick() {
    if (reserveAction.mode === "guest_signin") {
      navigate(loginNextUrl);
      return;
    }
    if (reserveAction.mode !== "can_reserve" || reserving) return;

    setReserving(true);
    setReserveFeedback(null);
    try {
      await createReservation(doc.id, token);
      setReserved(true);
      notify({
        kind: "success",
        title: t("detail.reader.reserveSuccessTitle"),
        message: t("detail.reader.reserveSuccessBody"),
      });
    } catch (error) {
      const errorKey = classifyReservationError(error, cardState);
      if (errorKey === "detail.reader.reserveAlready") {
        setReserveFeedback({ tone: "warning", message: t(errorKey) });
      } else {
        setReserveFeedback({ tone: "error", message: t(errorKey) });
      }
      notify({
        kind: "error",
        title: t("detail.reader.reserve"),
        message: t(errorKey),
      });
    } finally {
      setReserving(false);
    }
  }

  async function handleBookmarkClick() {
    if (bookmarkAction.mode === "guest_signin") {
      navigate(loginNextUrl);
      return;
    }
    if (bookmarkAction.mode !== "can_toggle" || bookmarkBusy) return;

    setBookmarkBusy(true);
    try {
      if (bookmarked) {
        await removeBookmark(doc.id, token);
        setBookmarked(false);
        notify({ kind: "success", title: t("detail.reader.bookmarkRemovedTitle") });
      } else {
        await createBookmark(doc.id, token);
        setBookmarked(true);
        notify({ kind: "success", title: t("detail.reader.bookmarkSavedTitle") });
      }
    } catch (error) {
      if (!bookmarked && Number(error?.status) === 409) {
        setBookmarked(true);
        notify({ kind: "success", title: t("detail.reader.bookmarkSavedTitle") });
      } else {
        notify({
          kind: "error",
          title: t("detail.reader.bookmark"),
          message: t("detail.reader.bookmarkError"),
        });
      }
    } finally {
      setBookmarkBusy(false);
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
                    <Link className="circulation-files__signin" to={loginNextUrl}>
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
          {(reserveAction.mode === "guest_signin" || reserveAction.mode === "can_reserve") && (
            <button
              type="button"
              className="btn btn--primary circulation-box__cta"
              disabled={reserving}
              onClick={handleReserveClick}
            >
              {reserving ? t("detail.reader.reserving") : t("detail.reader.reserve")}
            </button>
          )}

          {reserveAction.mode === "already_reserved" && (
            <div className="circulation-reader-note circulation-reader-note--success" role="status">
              <strong>{t("detail.reader.reserved")}</strong>
              <Link className="circulation-reader-link" to="/tai-khoan?tab=holds">
                {t("detail.reader.viewHolds")}
              </Link>
            </div>
          )}

          {(reserveAction.mode === "blocked_pending" || reserveAction.mode === "blocked_card") && (
            <>
              <button type="button" className="btn btn--primary circulation-box__cta" disabled>
                {t("detail.reader.reserve")}
              </button>
              <p className="circulation-reader-note circulation-reader-note--warning" role="status">
                {t(reserveAction.hintKey)}
              </p>
            </>
          )}

          {reserveAction.mode === "available_on_shelf" && isAuthenticated && bookmarkAction.mode === "can_toggle" && (
            <p className="circulation-reader-note">{t(reserveAction.hintKey)}</p>
          )}

          {reserveFeedback && (
            <p
              className={`circulation-reader-note circulation-reader-note--${reserveFeedback.tone}`}
              role="alert"
            >
              {reserveFeedback.message}
            </p>
          )}

          {(bookmarkAction.mode === "guest_signin" || bookmarkAction.mode === "can_toggle") && (
            <button
              type="button"
              className={`btn circulation-box__cta circulation-box__bookmark-btn${bookmarked ? " is-saved" : ""}`}
              disabled={bookmarkBusy}
              aria-pressed={bookmarked}
              onClick={handleBookmarkClick}
            >
              <BookmarkIcon filled={bookmarked} />
              <span>
                {bookmarkBusy
                  ? t("detail.reader.savingBookmark")
                  : bookmarked
                    ? t("detail.reader.removeBookmark")
                    : t("detail.reader.bookmark")}
              </span>
            </button>
          )}

          {bookmarkAction.mode === "staff_readonly" && (
            <p className="circulation-reader-note">{t("detail.reader.reserveStaffHint")}</p>
          )}

          <Link
            className="btn circulation-box__cta"
            to={kind === "out" ? "/dich-vu#hold" : kind === "reference" ? "/dich-vu#inLibrary" : "/dich-vu#borrow"}
          >
            {kind === "out" ? t("detail.circulation.holdGuide") : t("detail.circulation.rulesLink")}
          </Link>
        </div>
      </div>
    </aside>
  );
}
