import { Pause, Play } from "lucide-react";
import { shortDate } from "@/engine/dates";
import { roughRupees } from "@/engine/money";
import { percent, sum } from "@/engine/stats";
import type { EarlyWarning } from "@/engine/suspect";
import { partCount, shortLabel } from "./summary";
import type { TrendPoint } from "./types";
import type { useReplay } from "./useReplay";

interface ReplayStripProps {
  days: string[];
  trend: TrendPoint[];
  warning: EarlyWarning | undefined;
  replay: ReturnType<typeof useReplay>;
}

/**
 * Plays the plant's own records day by day, to show how early the problem was
 * already visible. The bars are each day's defect rate.
 */
export function ReplayStrip({ days, trend, warning, replay }: ReplayStripProps) {
  const shown = replay.day ?? days[days.length - 1];
  const rates = ratesUpTo(days, trend);
  const highest = Math.max(1, ...rates);

  return (
    <section aria-labelledby="replay-heading" className="qg-panel grid gap-x-8 gap-y-5 p-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)]">
      <div className="flex flex-col items-start">
        <h3 id="replay-heading" className="qg-display text-xl">
          {warning ? `The warning was there on ${shortDate(warning.day)}` : "Replay the records"}
        </h3>
        <p className="mt-1.5 max-w-[60ch] text-sm leading-relaxed text-muted">{explain(warning)}</p>
        <button
          type="button"
          onClick={replay.isPlaying ? replay.pause : replay.play}
          className="qg-btn-primary mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm"
        >
          {replay.isPlaying ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {replay.isPlaying ? "Pause" : "Replay day by day"}
        </button>
      </div>

      <div>
        <div className="flex items-baseline justify-between gap-4 text-sm">
          <p aria-live={replay.isPlaying ? "off" : "polite"}>
            {replay.day ? (
              <>
                Showing the dashboard as of <strong>{shortDate(shown)}</strong>
              </>
            ) : (
              trend.length > days.length ? "Defect rate over time" : "Defect rate on each production day"
            )}
          </p>
          {replay.day && (
            <button
              type="button"
              onClick={() => replay.show(undefined)}
              className="cursor-pointer whitespace-nowrap font-medium text-link hover:underline"
            >
              Back to today
            </button>
          )}
        </div>
        <ul className="mt-3 flex h-24 items-end gap-px sm:gap-0.5" aria-label="Production days">
          {days.map((day, i) => {
            const rate = rates[i];
            const isWarning = day === warning?.day;
            return (
              <li key={day} className="h-full flex-1">
                <button
                  type="button"
                  onClick={() => replay.show(day)}
                  aria-current={day === shown ? "date" : undefined}
                  aria-label={`${shortDate(day)}: ${rate}% defective${isWarning ? ", first warning" : ""}`}
                  title={`${shortDate(day)}: ${rate}% defective`}
                  className="group flex h-full w-full cursor-pointer items-end rounded-sm hover:bg-wash"
                >
                  <span
                    className={`block w-full ${day > shown ? "bg-line" : isWarning ? "bg-signal" : rate > 0 ? "bg-fault" : "bg-ok"}`}
                    style={{ height: `${Math.max(5, (rate / highest) * 100)}%` }}
                  />
                </button>
              </li>
            );
          })}
        </ul>
        <div className="relative mt-1.5 flex justify-between text-xs text-muted" aria-hidden="true">
          <span>{shortDate(days[0])}</span>
          {warning && (
            <span
              className="absolute -translate-x-1/2 whitespace-nowrap font-semibold text-ink"
              style={{ left: `${((days.indexOf(warning.day) + 0.5) / days.length) * 100}%` }}
            >
              First warning
            </span>
          )}
          <span>{shortDate(days[days.length - 1])}</span>
        </div>
      </div>
    </section>
  );
}

/** The defect rate of each step. A step covers every day since the one before it. */
function ratesUpTo(steps: string[], trend: TrendPoint[]): number[] {
  return steps.map((day, i) => {
    const points = trend.filter((p) => p.date <= day && (i === 0 || p.date > steps[i - 1]));
    return percent(sum(points, (p) => p.defective), sum(points, (p) => p.total_inspected));
  });
}

function explain(warning: EarlyWarning | undefined): string {
  if (!warning) return "Step through the production days to see how the numbers built up. No single source stands out yet.";
  const { suspect, madeAfter } = warning;
  const first = `By that evening ${suspect.defective_count} of ${suspect.sample_size} parts from ${shortLabel(suspect.factor_label)} had failed.`;
  if (madeAfter.batches === 0) return `${first} Nothing more was made from it since.`;
  const batches = madeAfter.batches === 1 ? "1 more batch was" : `${madeAfter.batches} more batches were`;
  return `${first} ${batches} made from it afterwards: ${partCount(madeAfter.units)}${madeAfter.value > 0 ? ` worth ${roughRupees(madeAfter.value)}` : ""} that could have been stopped.`;
}
