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
  points: ControlPoint[];
}

/** Three standard deviations: the usual limit in factories (Shewhart p-chart). */
const SIGMAS = 3;

/**
 * Tells a bad day from ordinary variation. The normal rate leaves out parts
 * from the current suspect, so a problem cannot raise its own limit.
 */
export function buildControlChart(days: Day[], suspect?: { sample_size: number; defective_count: number }): ControlChart {
  const inspected = sum(days, (d) => d.total_inspected) - (suspect?.sample_size ?? 0);
  const defective = sum(days, (d) => d.defective) - (suspect?.defective_count ?? 0);
  const normal = inspected > 0 ? defective / inspected : 0;

  return {
    normal: round(normal * 100, 1),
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
