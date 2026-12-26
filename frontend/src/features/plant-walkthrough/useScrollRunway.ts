import { useCallback, useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { scrollFor, smoothstep, STAGES, stageIndexAt, storyAt, TOUR_SECONDS, tourAt, tourVeilAt } from "./timeline";

const TAKES_OVER = ["wheel", "touchstart", "keydown"] as const;
/** Long enough to read the caption of a still. */
const STILL_MS = 1500;
const JUMP_SECONDS = { min: 0.6, max: 1.6, wholeWay: 3 } as const;
/** The headline leaves once the engineer has set off. */
const SETS_OFF_AT = 0.045;

/**
 * Maps scrolling through a tall section to walkthrough progress.
 * Progress lives in a ref because it changes every frame; React only re-renders
 * when the visitor reaches a new stage.
 */
export function useScrollRunway(runway: RefObject<HTMLElement | null>, veil: RefObject<HTMLElement | null>, enabled: boolean) {
  const progress = useRef(0);
  const [stageIndex, setStageIndex] = useState(0);
  const [underway, setUnderway] = useState(false);
  const cancelTravel = useRef<(() => void) | null>(null);
  const isTouring = useRef(false);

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
  const resumeTour = useRef(false);
  useLayoutEffect(() => {
    const midWalk = progress.current > 0 && progress.current < 1;
    if (wasEnabled.current && !enabled && midWalk) {
      resumeTour.current = isTouring.current;
      cancelTravel.current?.();
      runway.current?.scrollIntoView({ behavior: "instant" });
    }
    wasEnabled.current = enabled;
  }, [enabled, runway]);

  /** Drives the scroll position over time. Any input from the visitor takes over again. */
  const play = useCallback(
    (seconds: number, storyAtTime: (elapsed: number) => number, veilAtTime: (elapsed: number) => number = () => 0) => {
      const el = runway.current;
      if (!el) return;
      cancelTravel.current?.();
      const top = window.scrollY + el.getBoundingClientRect().top;
      const distance = el.offsetHeight - window.innerHeight;
      const started = performance.now();
      let frame = 0;
      const darken = (opacity: number) => {
        if (veil.current) veil.current.style.opacity = String(opacity);
      };

      const stop = () => {
        cancelAnimationFrame(frame);
        for (const type of TAKES_OVER) window.removeEventListener(type, stop);
        cancelTravel.current = null;
        isTouring.current = false;
        darken(0);
      };
      const step = (now: number) => {
        const elapsed = Math.min(seconds, Math.max(0, now - started) / 1000);
        window.scrollTo({ top: top + distance * scrollFor(storyAtTime(elapsed)), behavior: "instant" });
        darken(veilAtTime(elapsed));
        if (elapsed < seconds) frame = requestAnimationFrame(step);
        else stop();
      };
      for (const type of TAKES_OVER) window.addEventListener(type, stop, { passive: true });
      cancelTravel.current = stop;
      frame = requestAnimationFrame(step);
    },
    [runway, veil]
  );

  const showStill = useCallback((index: number) => {
    progress.current = STAGES[index].focus;
    setStageIndex(index);
    setUnderway(index > 0);
  }, []);

  /** The tour without the moving scene: one still after the other, starting with the next one. */
  const playStills = useCallback(() => {
    cancelTravel.current?.();
    let timer = 0;
    const stop = () => {
      clearTimeout(timer);
      for (const type of TAKES_OVER) window.removeEventListener(type, stop);
      cancelTravel.current = null;
    };
    const next = () => {
      const index = stageIndexAt(progress.current) + 1;
      if (index < STAGES.length) showStill(index);
      if (index < STAGES.length - 1) timer = window.setTimeout(next, STILL_MS);
      else stop();
    };
    for (const type of TAKES_OVER) window.addEventListener(type, stop, { passive: true });
    cancelTravel.current = stop;
    next();
  }, [showStill]);

  // The device turned out too slow in the middle of the tour. The story goes on where it was.
  useEffect(() => {
    if (enabled || !resumeTour.current) return;
    resumeTour.current = false;
    playStills();
  }, [enabled, playStills]);

  /** Goes straight to one stage. */
  const travelTo = useCallback(
    (index: number) => {
      const target = STAGES[index].focus;
      if (!enabled) {
        cancelTravel.current?.();
        showStill(index);
        return;
      }
      const from = progress.current;
      const wanted = Math.abs(target - from) * JUMP_SECONDS.wholeWay;
      const seconds = Math.min(JUMP_SECONDS.max, Math.max(JUMP_SECONDS.min, wanted));
      play(seconds, (elapsed) => from + (target - from) * smoothstep(0, seconds, elapsed));
    },
    [enabled, play, showStill]
  );

  /** Plays the whole story from the yard to the trace. */
  const startTour = useCallback(() => {
    if (!enabled) return playStills();
    play(TOUR_SECONDS, tourAt, tourVeilAt);
    isTouring.current = true;
  }, [enabled, play, playStills]);

  /** True while a tour or jump moves the scene. It is smooth already, so the scene follows it exactly. */
  const isTravelling = useCallback(() => cancelTravel.current !== null, []);

  return { progress, isTravelling, stageIndex, underway, travelTo, startTour };
}
