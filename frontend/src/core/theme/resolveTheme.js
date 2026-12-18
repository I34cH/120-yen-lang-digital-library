export const THEME_STORAGE_KEY = "theme";
export const THEME_COLORS = {
  light: "#f2ede4",
  dark: "#1c273b",
};

// Picks the starting theme: saved user choice -> OS preference -> light.
export function resolveInitialTheme(savedValue, systemPrefersDark = false) {
  if (savedValue === "light" || savedValue === "dark") return savedValue;
  return systemPrefersDark ? "dark" : "light";
}
