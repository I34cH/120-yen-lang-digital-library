export const THEME_STORAGE_KEY = "theme";
export const THEME_COLORS = {
  light: "#162c49",
  dark: "#0b1220",
};

// Picks the starting theme: saved user choice -> OS preference -> light.
export function resolveInitialTheme(savedValue, systemPrefersDark = false) {
  if (savedValue === "light" || savedValue === "dark") return savedValue;
  return systemPrefersDark ? "dark" : "light";
}
