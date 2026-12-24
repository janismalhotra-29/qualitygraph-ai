import Link from "next/link";
import type { PeriodTotals } from "./summary";
import type { Overview } from "./types";

interface KpiStripProps {
  period: PeriodTotals;
  change: PeriodTotals | null;
  kpis: Overview["kpis"];
}

const signed = (value: number, unit = "") => `${value > 0 ? "+" : ""}${value}${unit}`;

/** Four readings on one plate. The defect rate leads because the rest explains it. */
export function KpiStrip({ period, change, kpis }: KpiStripProps) {
  const versus = "vs the first half of this period";
  const items = [
    {
      label: "Defect rate",
      value: `${period.ratePct}%`,
      note: change && `${signed(change.ratePct, " points")} ${versus}`,
      alert: (change?.ratePct ?? 0) > 0,
    },
    {
      label: "Defective parts",
      value: period.defective.toLocaleString("en-IN"),
      note: `of ${period.inspected.toLocaleString("en-IN")} inspected`,
    },
    {
      label: "Batches under investigation",
      value: String(kpis.batches_under_investigation),
      note: (
        <Link href="/batches?view=batches" className="font-medium text-link hover:underline">
          Review batches
        </Link>
      ),
    },
    {
      label: "Units possibly affected",
      value: kpis.potentially_affected_inventory.toLocaleString("en-IN"),
      note: (
        <Link href="/impact" className="font-medium text-link hover:underline">
          See where they are
        </Link>
      ),
    },
  ];

  return (
    <dl className="qg-panel grid divide-y divide-line sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
      {items.map((item) => (
        <div key={item.label} className="p-5">
          <dt className="text-sm text-muted">{item.label}</dt>
          <dd className={`font-data mt-1 text-4xl font-semibold tracking-tight ${item.alert ? "text-fault" : ""}`}>
            {item.value}
          </dd>
          <dd className="mt-1.5 text-xs text-muted">{item.note}</dd>
        </div>
      ))}
    </dl>
  );
}
