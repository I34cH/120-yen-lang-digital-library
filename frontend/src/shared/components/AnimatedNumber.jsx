import { useEffect, useRef, useState } from "react";

function easeOutCubic(t) {
  return 1 - (1 - t) ** 3;
}

// Smoothly counts a real numeric metric from 0 (or previous value) to target.
// Always uses tabular-nums to prevent horizontal digit jitter and snaps instantly
// when the user prefers reduced motion.
export default function AnimatedNumber({ value, duration = 560, format, suffix = "" }) {
  const target = Number.isFinite(Number(value)) ? Number(value) : 0;
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    if (prefersReduced || typeof window === "undefined" || duration <= 0) {
      fromRef.current = target;
      setDisplay(target);
      return undefined;
    }

    const startValue = fromRef.current;
    const delta = target - startValue;
    if (delta === 0) {
      setDisplay(target);
      return undefined;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const next = startValue + delta * easeOutCubic(progress);
      const rounded = Math.round(next);
      fromRef.current = rounded;
      setDisplay(rounded);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        fromRef.current = target;
        setDisplay(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [target, duration]);

  const text = format ? format(display) : String(display);
  return (
    <span className="tabular">
      {text}
      {suffix}
    </span>
  );
}
