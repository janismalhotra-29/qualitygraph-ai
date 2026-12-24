import Link from "next/link";

export interface RateBar {
  id: string;
  label: string;
  value: string;
  /** Bar length, 0 to 100. */
  pct: number;
  href: string;
}

/** Labelled horizontal bars that link to their records. Reads as a plain list without the bars. */
export function RateBars({ label, bars }: { label: string; bars: RateBar[] }) {
  return (
    <ul aria-label={label} className="space-y-1">
      {bars.map((bar) => (
        <li key={bar.id}>
          <Link href={bar.href} className="-mx-2 block rounded px-2 py-2.5 transition-colors hover:bg-wash">
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium first-letter:uppercase">{bar.label}</span>
              <span className="font-data shrink-0 font-semibold">{bar.value}</span>
            </span>
            <span className="mt-1.5 block h-3 bg-line" aria-hidden="true">
              <span className="block h-full bg-link" style={{ width: `${Math.max(1, Math.min(100, bar.pct))}%` }} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
