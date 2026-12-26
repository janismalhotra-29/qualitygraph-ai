import Link from "next/link";
import { shortDate } from "@/engine/dates";
import { roughRupees } from "@/engine/money";
import type { unitsAndValue } from "@/engine/suspect";
import { verdictFor } from "./summary";
import type { Overview, RiskFactor } from "./types";

interface VerdictBandProps {
  overview: Overview;
  factors: RiskFactor[];
  /** Everything made from the suspect so far. */
  madeFromSuspect: ReturnType<typeof unitsAndValue> | null;
  onHold: number;
  /** Set during a replay. */
  asOf: string | null;
}

const noteOn = (made: VerdictBandProps["madeFromSuspect"]) =>
  !made ? "No suspect yet" : made.value > 0 ? `Worth ${roughRupees(made.value)}` : `In ${made.batches} batches`;

/** Opens the dashboard with the answer: what to check first, and how bad it is. */
export function VerdictBand({ overview, factors, madeFromSuspect, onHold, asOf }: VerdictBandProps) {
  const { kpis } = overview;
  const verdict = verdictFor(overview, factors);
  const readings = [
    {
      label: "Defect rate",
      value: `${kpis.defect_rate_pct}%`,
      note: `${kpis.defective_products} of ${kpis.total_inspected} parts`,
      href: "/inspections",
    },
    {
      label: "Parts made from it",
      value: (madeFromSuspect?.units ?? 0).toLocaleString("en-IN"),
      note: noteOn(madeFromSuspect),
      href: "/impact",
    },
    // Statuses are only known for today, so a replay counts inspections instead.
    asOf
      ? {
          label: "Parts inspected",
          value: kpis.total_inspected.toLocaleString("en-IN"),
          note: "Up to this day",
          href: "/inspections",
        }
      : {
          label: "Batches to check",
          value: String(kpis.batches_under_investigation),
          note: `${onHold} on hold`,
          href: "/batches",
        },
  ];

  return (
    <section aria-labelledby="verdict-heading" className="qg-graphite qg-on-dark grid lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
      <div className="flex min-h-64 flex-col p-6 lg:p-8">
        {asOf && <p className="mb-2 text-sm font-semibold text-signal">On {shortDate(asOf)}</p>}
        <h3 id="verdict-heading" className="qg-display text-3xl lg:text-4xl">
          {verdict.title}
        </h3>
        <p className="mt-3 max-w-xl text-sm leading-relaxed text-steel-100">{verdict.reason}</p>
        <div className="mt-auto flex flex-wrap gap-3 pt-6">
          <Link href="/root-cause" className="qg-btn-signal px-5 py-2.5 text-sm">
            See the evidence
          </Link>
          <Link
            href="/reports"
            className="rounded-md border border-steel-300/60 px-5 py-2.5 text-sm font-semibold transition-colors hover:bg-steel-700"
          >
            Open the report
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
