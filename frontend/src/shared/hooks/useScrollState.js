import { useEffect, useRef, useState } from "react";

const SCROLLED_THRESHOLD = 24;
const BACK_TO_TOP_THRESHOLD = 420;

export function useScrollState(resetKey) {
  const [scrolled, setScrolled] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const progressRef = useRef(null);

  useEffect(() => {
    let rafId = 0;

    const update = () => {
      rafId = 0;
      const y = window.scrollY || 0;
      setScrolled((prev) => {
        const next = y > SCROLLED_THRESHOLD;
        return prev === next ? prev : next;
      });
      setShowBackToTop((prev) => {
        const next = y > BACK_TO_TOP_THRESHOLD;
        return prev === next ? prev : next;
      });

      if (progressRef.current) {
        const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
        const ratio = maxScroll > 0 ? Math.min(1, Math.max(0, y / maxScroll)) : 0;
        progressRef.current.style.transform = `scaleX(${ratio.toFixed(4)})`;
      }
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [resetKey]);

  return { scrolled, showBackToTop, progressRef };
}
