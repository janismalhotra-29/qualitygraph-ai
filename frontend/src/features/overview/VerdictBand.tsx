import Link from "next/link";
import { changeOverPeriod, verdictFor } from "./summary";
import type { Overview, RiskFactor } from "./types";

/** Opens the dashboard with the answer: what to check first, and how bad it is. */
export function VerdictBand({ overview, factors }: { overview: Overview; factors: RiskFactor[] }) {
  const { kpis } = overview;
  const verdict = verdictFor(overview, factors);
  const change = changeOverPeriod(overview.defect_trend);
  const readings = [
    {
      label: "Defect rate",
      value: `${kpis.defect_rate_pct}%`,
      note: change ? trendNote(change.ratePct) : `${kpis.defective_products} of ${kpis.total_inspected} parts`,
      href: "/inspections?view=history",
    },
    {
      label: "Held batches",
      value: String(kpis.batches_under_investigation),
      note: "Under investigation",
      href: "/batches?view=batches",
    },
    {
      label: "Units at risk",
      value: kpis.potentially_affected_inventory.toLocaleString("en-IN"),
      note: "Possibly affected",
      href: "/impact",
    },
  ];

  return (
    <section aria-labelledby="verdict-heading" className="qg-graphite qg-on-dark grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="p-6 lg:p-8">
        <h3 id="verdict-heading" className="qg-display text-3xl lg:text-4xl">
          {verdict.title}
        </h3>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-steel-100">{verdict.reason}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/root-cause" className="qg-btn-signal px-5 py-2.5 text-sm">
            See the evidence
          </Link>
          <Link
            href="/impact"
            className="rounded-md border border-steel-300/60 px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-steel-700"
          >
            Find affected batches
          </Link>
        </div>
      </div>
      <ul className="grid grid-cols-3 divide-x divide-steel-700 border-t border-steel-700 lg:border-l lg:border-t-0">
        {readings.map((r) => (
          <li key={r.label}>
            <Link href={r.href} className="flex h-full flex-col px-4 lg:justify-center py-5 transition-colors hover:bg-steel-800 lg:px-5">
              <span className="text-xs text-steel-200">{r.label}</span>
              <span className="font-data mt-1 text-3xl font-semibold lg:text-4xl">{r.value}</span>
              <span className="mt-1 text-xs text-steel-200">{r.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function trendNote(points: number) {
  if (points === 0) return "Steady over the period";
  return `${points > 0 ? "Up" : "Down"} ${Math.abs(points)} points since the first half`;
}
