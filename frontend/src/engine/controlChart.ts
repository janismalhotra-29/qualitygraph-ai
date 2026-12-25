import { percent, round, sum } from "./stats";

interface Day {
  date: string;
  total_inspected: number;
  defective: number;
}

export interface ControlPoint extends Day {
  rate: number;
  /** Highest rate that ordinary day-to-day variation explains. */
  limit: number;
  isAlarm: boolean;
}

export interface ControlChart {
  /** The plant's normal defect rate, in percent. */
  normal: number;
  /** Days the normal rate was taken from. */
  baselineDays: number;
  /** True when the normal rate comes from the days before the first warning. */
  isBeforeWarning: boolean;
  points: ControlPoint[];
}

const MIN_BASELINE_DAYS = 3;
/** Three standard deviations: the usual limit in factories (Shewhart p-chart). */
const SIGMAS = 3;

/**
 * Tells a bad day from ordinary variation. The normal rate comes from the days
 * before the first warning, so a problem cannot raise its own limit.
 */
export function buildControlChart(days: Day[], warningDay?: string): ControlChart {
  const before = warningDay ? days.filter((d) => d.date < warningDay) : [];
  const usable = before.length >= MIN_BASELINE_DAYS && before.some((d) => d.defective > 0);
  const baseline = usable ? before : days;
  const inspected = sum(baseline, (d) => d.total_inspected);
  const normal = inspected > 0 ? sum(baseline, (d) => d.defective) / inspected : 0;

  return {
    normal: round(normal * 100, 1),
    baselineDays: baseline.length,
    isBeforeWarning: usable,
    points: days.map((day) => {
      const spread = Math.sqrt((normal * (1 - normal)) / Math.max(1, day.total_inspected));
      const limit = Math.min(1, normal + SIGMAS * spread);
      return {
        ...day,
        rate: percent(day.defective, day.total_inspected),
        limit: round(limit * 100, 1),
        isAlarm: day.total_inspected > 0 && day.defective / day.total_inspected > limit,
      };
    }),
  };
}
