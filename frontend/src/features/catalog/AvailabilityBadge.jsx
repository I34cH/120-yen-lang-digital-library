import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { describeAvailability } from "./availability.js";

// Label + detail line for one title, following spec section 5.6.
export default function AvailabilityBadge({ availability }) {
  const { t } = useLanguage();
  const kind = describeAvailability(availability);
  const info = availability || {};
  const details = [];

  if (kind === "available" && info.shelves?.length) {
    details.push(t("search.shelf", { value: info.shelves.join(", ") }));
  }
  if (kind === "out") {
    const due = new Date(info.earliest_due_at);
    if (info.earliest_due_at && !Number.isNaN(due.getTime())) {
      const twoDigits = (number) => String(number).padStart(2, "0");
      details.push(t("avail.expected", { date: `${twoDigits(due.getDate())}/${twoDigits(due.getMonth() + 1)}` }));
    }
    if (info.waiting_count > 0) details.push(t("avail.waiting", { count: info.waiting_count }));
  }

  return (
    <p className="availability">
      <span className={`badge badge--${kind}`}>
        {t(`avail.${kind}`, { available: info.lend_available, total: info.lend_total })}
      </span>
      {details.length > 0 && <span>{details.join(" · ")}</span>}
    </p>
  );
}
