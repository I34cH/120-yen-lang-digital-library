import { useEffect } from "react";

// Observes [data-reveal] elements inside #main and gently reveals them once
// as they enter the viewport. Elements already above the fold stay visible
// immediately so first paint never flashes or hides content.
export function useScrollReveal(routeKey) {
  useEffect(() => {
    if (typeof window === "undefined" || typeof document === "undefined") return undefined;
    const root = document.getElementById("main");
    if (!root) return undefined;

    const prefersReduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    const revealAll = () => {
      root.querySelectorAll("[data-reveal]").forEach((el) => {
        el.classList.remove("is-reveal-pending");
        el.classList.add("is-revealed");
      });
    };

    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      revealAll();
      return undefined;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.remove("is-reveal-pending");
            entry.target.classList.add("is-revealed");
            observer.unobserve(entry.target);
          }
        }
      },
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 }
    );

    const observed = new WeakSet();
    const scan = () => {
      const fold = window.innerHeight * 0.96;
      root.querySelectorAll("[data-reveal]").forEach((el) => {
        if (observed.has(el)) return;
        observed.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.top <= fold) {
          el.classList.add("is-revealed");
        } else {
          el.classList.add("is-reveal-pending");
          observer.observe(el);
        }
      });
    };

    scan();
    const mutation = new MutationObserver(scan);
    mutation.observe(root, { childList: true, subtree: true });

    return () => {
      mutation.disconnect();
      observer.disconnect();
    };
  }, [routeKey]);
}
