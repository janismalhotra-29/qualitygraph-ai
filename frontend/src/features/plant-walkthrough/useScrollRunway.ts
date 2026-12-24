import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { clamp01, scrollFor, STAGES, stageIndexAt, storyAt } from "./timeline";

/** An unhurried walk from the yard onto the shop floor, stop at the doors included. */
export const WALK_IN_SECONDS = 17;
const JUMP_SECONDS = { min: 1.2, max: 5, wholeWay: 9 } as const;
/** Share of a trip spent getting up to speed, and again slowing down. */
const EASE_SHARE = 0.12;
/** The headline leaves once the engineer has set off. */
const SETS_OFF_AT = 0.045;

/** Constant speed with a soft start and stop, so the walk never turns into a run. */
export function steadyPace(t: number): number {
  const speed = 1 / (1 - EASE_SHARE);
  if (t < EASE_SHARE) return (speed * t * t) / (2 * EASE_SHARE);
  if (t > 1 - EASE_SHARE) return 1 - (speed * (1 - t) ** 2) / (2 * EASE_SHARE);
  return speed * (t - EASE_SHARE / 2);
}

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
      progress.current = distance > 0 ? storyAt(-el.getBoundingClientRect().top / distance) : 0;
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

  /** Scrolls to a stage, at walking pace if asked. Any input from the visitor takes over again. */
  const travelTo = useCallback(
    (index: number, { walk = false } = {}) => {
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
      const to = top + (el.offsetHeight - window.innerHeight) * scrollFor(target);
      const quick = Math.abs(target - progress.current) * JUMP_SECONDS.wholeWay;
      const seconds = walk ? WALK_IN_SECONDS : Math.min(JUMP_SECONDS.max, Math.max(JUMP_SECONDS.min, quick));
      const started = performance.now();
      let frame = 0;

      const stop = () => {
        cancelAnimationFrame(frame);
        for (const type of ["wheel", "touchstart", "keydown"]) window.removeEventListener(type, stop);
        cancelTravel.current = null;
      };
      const step = (now: number) => {
        const t = clamp01((now - started) / 1000 / seconds);
        window.scrollTo({ top: from + (to - from) * steadyPace(t), behavior: "instant" });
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
