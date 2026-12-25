import { useCallback, useEffect, useState } from "react";

const DAY_MS = 750;
/** Long enough to read the new headline on the day the warning appears. */
const WARNING_DAY_MS = 3200;

/** Steps through production days. `day` is null when the dashboard shows the present. */
export function useReplay(days: string[], warningDay: string | undefined) {
  const [day, setDay] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const lastDay = days.at(-1);

  const goTo = useCallback((next: string | undefined) => setDay(!next || next === lastDay ? null : next), [lastDay]);

  useEffect(() => {
    if (!isPlaying || !day) return;
    const timer = setTimeout(
      () => {
        const next = days[days.indexOf(day) + 1];
        goTo(next);
        if (!next || next === lastDay) setIsPlaying(false);
      },
      day === warningDay ? WARNING_DAY_MS : DAY_MS
    );
    return () => clearTimeout(timer);
  }, [isPlaying, day, days, lastDay, warningDay, goTo]);

  return {
    day,
    isPlaying,
    play: () => {
      setDay((current) => current ?? days[0]);
      setIsPlaying(true);
    },
    pause: () => setIsPlaying(false),
    /** Moves to a day and stops there. */
    show: (next: string | undefined) => {
      setIsPlaying(false);
      goTo(next);
    },
  };
}
