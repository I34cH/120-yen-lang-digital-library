import { useLanguage } from "../../core/i18n/LanguageContext.jsx";
import { useTheme } from "../../core/theme/ThemeContext.jsx";

// Toggle between light and dark themes. Uses both an icon and a text label (hidden only on very narrow screens)
// plus aria-pressed so the active mode never relies on colour alone.
export default function ThemeSwitch() {
  const { t } = useLanguage();
  const { theme, toggleTheme } = useTheme();
  const isDark = theme === "dark";
  const visibleLabel = isDark ? t("theme.dark") : t("theme.light");
  const actionLabel = isDark ? t("theme.switchToLight") : t("theme.switchToDark");

  return (
    <button
      type="button"
      className="theme-switch"
      aria-pressed={isDark}
      aria-label={`${visibleLabel} — ${actionLabel}`}
      title={actionLabel}
      onClick={toggleTheme}
    >
      {isDark ? (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M15.8 12.6A6.5 6.5 0 0 1 7.4 4.2a6.5 6.5 0 1 0 8.4 8.4Z"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="3.6" stroke="currentColor" strokeWidth="1.75" />
          <path
            d="M10 2.5v1.75M10 15.75v1.75M2.5 10h1.75M15.75 10h1.75M4.7 4.7l1.25 1.25M14.05 14.05l1.25 1.25M15.3 4.7l-1.25 1.25M5.95 14.05 4.7 15.3"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
        </svg>
      )}
      <span className="theme-switch__text">{isDark ? t("theme.dark") : t("theme.light")}</span>
    </button>
  );
}
