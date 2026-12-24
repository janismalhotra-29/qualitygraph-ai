import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { clamp01, scrollFor, smoothstep, STAGES, stageIndexAt, storyAt, TOUR_SECONDS, tourAt } from "./timeline";

const TAKES_OVER = ["wheel", "touchstart", "keydown"] as const;
const JUMP_SECONDS = { min: 1, max: 3, wholeWay: 6 } as const;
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

  // Falling back to stills removes the long scroll area. Stay on the same stage
  // instead of being dropped into whatever slides up from below.
  const wasEnabled = useRef(enabled);
  useLayoutEffect(() => {
    const midWalk = progress.current > 0 && progress.current < 1;
    if (wasEnabled.current && !enabled && midWalk) {
      cancelTravel.current?.();
      window.scrollTo({ top: runway.current?.offsetTop ?? 0, behavior: "instant" });
    }
    wasEnabled.current = enabled;
  }, [enabled, runway]);

  /** Drives the scroll position over time. Any input from the visitor takes over again. */
  const play = useCallback(
    (seconds: number, storyAtTime: (elapsed: number) => number) => {
      const el = runway.current;
      if (!el) return;
      cancelTravel.current?.();
      const top = window.scrollY + el.getBoundingClientRect().top;
      const distance = el.offsetHeight - window.innerHeight;
      const started = performance.now();
      let frame = 0;

      const stop = () => {
        cancelAnimationFrame(frame);
        for (const type of TAKES_OVER) window.removeEventListener(type, stop);
        cancelTravel.current = null;
      };
      const step = (now: number) => {
        const elapsed = Math.min(seconds, Math.max(0, now - started) / 1000);
        window.scrollTo({ top: top + distance * scrollFor(storyAtTime(elapsed)), behavior: "instant" });
        if (elapsed < seconds) frame = requestAnimationFrame(step);
        else stop();
      };
      for (const type of TAKES_OVER) window.addEventListener(type, stop, { passive: true });
      cancelTravel.current = stop;
      frame = requestAnimationFrame(step);
    },
    [runway]
  );

  /** Goes straight to one stage. */
  const travelTo = useCallback(
    (index: number) => {
      const target = STAGES[index].focus;
      if (!enabled) {
        progress.current = target;
        setStageIndex(index);
        setUnderway(index > 0);
        return;
      }
      const from = progress.current;
      const wanted = Math.abs(target - from) * JUMP_SECONDS.wholeWay;
      const seconds = Math.min(JUMP_SECONDS.max, Math.max(JUMP_SECONDS.min, wanted));
      play(seconds, (elapsed) => from + (target - from) * smoothstep(0, seconds, elapsed));
    },
    [enabled, play]
  );

  /** Plays the whole story from the yard to the trace. Without the moving scene, shows the next still. */
  const startTour = useCallback(() => {
    if (enabled) play(TOUR_SECONDS, tourAt);
    else travelTo(1);
  }, [enabled, play, travelTo]);

  return { progress, stageIndex, underway, travelTo, startTour };
}
