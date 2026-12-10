// Looks a key up in the current language, falls back to Vietnamese, then to the key itself
// (so a missing translation shows up on screen instead of crashing the page).
export function translate(messages, fallback, key, params = {}) {
  const template = messages[key] ?? fallback[key] ?? key;
  return template.replace(/\{(\w+)\}/g, (placeholder, name) => params[name] ?? placeholder);
}
