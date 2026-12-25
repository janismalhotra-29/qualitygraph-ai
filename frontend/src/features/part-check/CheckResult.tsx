import type { ReactNode } from "react";
import { readable } from "@/features/overview/summary";
import type { PhotoCheck } from "./detector";
import { PhotoWithBoxes } from "./PhotoWithBoxes";

interface CheckResultProps {
  photoUrl: string;
  check: PhotoCheck;
  /** Shown under the photo: saving the result, or how to be able to. */
  children: ReactNode;
}

export function CheckResult({ photoUrl, check, children }: CheckResultProps) {
  const [top] = check.detections;
  return (
    <section className="qg-panel overflow-hidden">
      <div aria-live="polite" className={`p-5 text-white ${top ? "bg-fault" : "bg-ink"}`}>
        <h2 className="qg-display text-3xl">{top ? `Defect found: ${readable(top.label)}` : "No known defect found"}</h2>
        <p className="mt-1 text-sm">
          {top
            ? `The detector is ${percent(top.confidence)} sure. Ask an inspector to confirm.`
            : "This is not a pass. The detector knows six steel surface defects and can miss others, such as cracks and dents."}
        </p>
      </div>
      <div className="p-5">
        <PhotoWithBoxes url={photoUrl} check={check} />
        {check.detections.length > 0 && (
          <ol className="mt-4 divide-y divide-line">
            {check.detections.map((d, i) => (
              <li key={i} className="flex items-center gap-3 py-2 text-sm">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#ff5a26] text-xs font-bold">{i + 1}</span>
                <span className="font-medium first-letter:uppercase">{readable(d.label)}</span>
                <span className="font-data ml-auto">{percent(d.confidence)} sure</span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-3 text-xs text-muted">
          Checked on this device in {(check.tookMs / 1000).toFixed(1)} seconds. The photo was not uploaded.
        </p>
        <div className="mt-5 border-t border-line pt-5">{children}</div>
      </div>
    </section>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
