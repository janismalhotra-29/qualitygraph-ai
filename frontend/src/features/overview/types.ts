import type { buildOverview } from "@/engine/overview";

export type { RankedFactor as RiskFactor } from "@/engine/rootCause";
export type Overview = ReturnType<typeof buildOverview>;
export type TrendPoint = Overview["defect_trend"][number];
export type MachineDefects = Overview["defects_by_machine"][number];
