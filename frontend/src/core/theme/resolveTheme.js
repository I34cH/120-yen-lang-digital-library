export const THEME_STORAGE_KEY = "theme";
export const THEME_COLORS = {
  light: "#ffffff",
  dark: "#0f172a",
};

// Picks the starting theme: saved user choice -> OS preference -> light.
export function resolveInitialTheme(savedValue, systemPrefersDark = false) {
  if (savedValue === "light" || savedValue === "dark") return savedValue;
  return systemPrefersDark ? "dark" : "light";
}
