import { useEffect } from "react";

// Returns true if keyboard event originates from an input, textarea, select or contenteditable element.
export function isEditableTarget(target) {
  if (!target || typeof target !== "object") return false;
  const tag = String(target.tagName || "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(target.isContentEditable);
}

// Pressing "/" outside text inputs focuses the primary search box on the current screen.
export function useSearchShortcut() {
  useEffect(() => {
    function handleKeyDown(event) {
      if (event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey) return;
      if (isEditableTarget(event.target)) return;
      const input = document.querySelector('[data-search-input="true"], input[type="search"]');
      if (input && typeof input.focus === "function") {
        event.preventDefault();
        input.focus();
        if (typeof input.select === "function") input.select();
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);
}
