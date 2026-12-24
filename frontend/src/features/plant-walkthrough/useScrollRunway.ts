import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { clamp01, STAGES, stageIndexAt } from "./timeline";

const SECONDS_PER_FULL_WALK = 14;
/** The headline leaves once the engineer has set off. */
const SETS_OFF_AT = 0.045;

/**
 * Maps scrolling through a tall section to walkthrough progress.
 * Progress lives in a ref because it changes every frame; React only re-renders
 * when the visitor reaches a new stage.
 */
export function useScrollRunway(runway: RefObject<HTMLElement | null>, enabled: boolean) {
  const progress = useRef(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [underway, setUnderway] = useState(false);
  const cancelTravel = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const measure = () => {
      const el = runway.current;
      if (!el) return;
      const distance = el.offsetHeight - window.innerHeight;
      progress.current = distance > 0 ? clamp01(-el.getBoundingClientRect().top / distance) : 0;
      setStageIndex(stageIndexAt(progress.current));
      setUnderway(progress.current > SETS_OFF_AT);
    };
    measure();
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
      cancelTravel.current?.();
    };
  }, [enabled, runway]);

  /** Scrolls to a stage at walking pace. Any input from the visitor takes over again. */
  const travelTo = useCallback(
    (index: number) => {
      const target = STAGES[index].focus;
      if (!enabled) {
        progress.current = target;
        setStageIndex(index);
        setUnderway(index > 0);
        return;
      }
      const el = runway.current;
      if (!el) return;
      cancelTravel.current?.();

      const from = window.scrollY;
      const top = from + el.getBoundingClientRect().top;
      const to = top + (el.offsetHeight - window.innerHeight) * target;
      const seconds = Math.min(7, Math.max(1.2, Math.abs(target - progress.current) * SECONDS_PER_FULL_WALK));
      const started = performance.now();
      let frame = 0;

      const stop = () => {
        cancelAnimationFrame(frame);
        for (const type of ["wheel", "touchstart", "keydown"]) window.removeEventListener(type, stop);
        cancelTravel.current = null;
      };
      const step = (now: number) => {
        const t = clamp01((now - started) / 1000 / seconds);
        const eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
        window.scrollTo({ top: from + (to - from) * eased, behavior: "instant" });
        if (t < 1) frame = requestAnimationFrame(step);
        else stop();
      };
      for (const type of ["wheel", "touchstart", "keydown"]) window.addEventListener(type, stop, { passive: true });
      cancelTravel.current = stop;
      frame = requestAnimationFrame(step);
    },
    [enabled, runway]
  );

  return { progress, stageIndex, underway, travelTo };
}
