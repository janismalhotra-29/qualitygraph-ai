import Link from "next/link";
import { readable } from "@/features/overview/summary";
import type { PhotoCheck } from "./detector";
import { PhotoWithBoxes } from "./PhotoWithBoxes";

export interface BatchOption {
  id: string;
  batch_code: string;
  product_name: string;
  material_lot_code: string;
  supplier_name: string;
  machine_code: string;
  shift: string;
  production_date: string;
}

interface CheckResultProps {
  photoUrl: string;
  check: PhotoCheck;
  batch: BatchOption | undefined;
}

export function CheckResult({ photoUrl, check, batch }: CheckResultProps) {
  const [top] = check.detections;
  return (
    <div aria-live="polite" className="space-y-4">
      <section className="qg-panel overflow-hidden">
        <div className={`p-5 text-white ${top ? "bg-fault" : "bg-ink"}`}>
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
            Checked on this device in {(check.tookMs / 1000).toFixed(1)} seconds. The photo was not uploaded, and this result
            is not saved to the plant records.
          </p>
        </div>
      </section>

      {batch && (
        <section aria-labelledby="batch-heading" className="qg-panel p-5">
          <h2 id="batch-heading" className="qg-display text-xl">
            Where this part came from
          </h2>
          <dl className="mt-3 grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
            {[
              ["Batch", batch.batch_code],
              ["Material lot", batch.material_lot_code],
              ["Supplier", batch.supplier_name],
              ["Machine", batch.machine_code],
              ["Shift", batch.shift],
              ["Made on", batch.production_date],
            ].map(([term, value]) => (
              <div key={term}>
                <dt className="text-xs text-muted">{term}</dt>
                <dd className="font-medium">{value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/root-cause" className="qg-btn-signal px-5 py-2.5 text-sm">
              Find the cause
            </Link>
            <Link href="/impact" className="qg-btn-quiet px-5 py-2.5 text-sm">
              See affected batches
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}

const percent = (value: number) => `${Math.round(value * 100)}%`;
