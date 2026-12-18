// Applied synchronously before first paint so dark mode never flashes light,
// kept in a static file to allow strict Content-Security-Policy without 'unsafe-inline'.
(function () {
  try {
    var saved = localStorage.getItem("theme");
    var theme =
      saved === "light" || saved === "dark"
        ? saved
        : window.matchMedia("(prefers-color-scheme: dark)").matches
          ? "dark"
          : "light";
    document.documentElement.dataset.theme = theme;
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", theme === "dark" ? "#000000" : "#ffffff");
  } catch (e) {
    // Storage disabled in private mode; fall back to default theme tokens.
  }
})();
