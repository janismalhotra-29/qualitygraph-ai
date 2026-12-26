import type { Tally } from "@/engine/plantIndex";
import { percent } from "@/engine/stats";

export const rateOf = ({ defective, total }: Tally) => percent(defective, total);

/** A defect rate with the counts behind it, because 50% of 2 parts means little. */
export function RateCell({ tally }: { tally: Tally }) {
  if (tally.total === 0) return <span className="text-muted">Not inspected</span>;
  return (
    <span className="whitespace-nowrap">
      <span className="font-data font-semibold">{rateOf(tally)}%</span>{" "}
      <span className="text-xs text-muted">
        {tally.defective} of {tally.total}
      </span>
    </span>
  );
}
