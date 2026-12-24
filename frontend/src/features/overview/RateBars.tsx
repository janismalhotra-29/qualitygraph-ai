import Link from "next/link";

export interface RateBar {
  id: string;
  label: string;
  hint?: string;
  value: string;
  /** Bar length, 0 to 100. */
  pct: number;
  tone: "fault" | "neutral";
  href?: string;
}

/** Labelled horizontal bars. Readable as a plain list, so no separate text version is needed. */
export function RateBars({ label, bars }: { label: string; bars: RateBar[] }) {
  return (
    <ul aria-label={label} className="space-y-1">
      {bars.map((bar) => {
        const content = (
          <>
            <span className="flex items-baseline justify-between gap-3 text-sm">
              <span className="font-medium first-letter:uppercase">{bar.label}</span>
              <span className="font-data shrink-0 font-semibold">{bar.value}</span>
            </span>
            <span className="mt-1.5 block h-2 bg-line" aria-hidden="true">
              <span
                className={`block h-full ${bar.tone === "fault" ? "bg-fault" : "bg-line-strong"}`}
                style={{ width: `${Math.max(1, Math.min(100, bar.pct))}%` }}
              />
            </span>
            {bar.hint && <span className="mt-1 block text-xs text-muted">{bar.hint}</span>}
          </>
        );
        return (
          <li key={bar.id}>
            {bar.href ? (
              <Link href={bar.href} className="-mx-2 block rounded px-2 py-2 transition-colors hover:bg-wash">
                {content}
              </Link>
            ) : (
              <div className="py-2">{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
