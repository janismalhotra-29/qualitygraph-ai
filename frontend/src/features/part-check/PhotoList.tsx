import { Download } from "lucide-react";
import { toCsv } from "@/engine/csv";
import { readable } from "@/features/overview/summary";
import { downloadText } from "@/lib/download";
import type { CheckedPhoto } from "./usePhotoChecks";

interface PhotoListProps {
  photos: CheckedPhoto[];
  selectedId: number;
  onSelect: (id: number) => void;
}

/** Results of several photos at once. Selecting one shows it in full. */
export function PhotoList({ photos, selectedId, onSelect }: PhotoListProps) {
  const done = photos.filter((p) => p.check || p.error);
  const withDefects = photos.filter((p) => p.check && p.check.detections.length > 0);

  const download = () =>
    downloadText(
      "photo-checks.csv",
      toCsv([
        ["Photo", "Result", "Confidence %"],
        ...photos.map((p) => [p.name, resultOf(p), p.check?.detections[0] ? Math.round(p.check.detections[0].confidence * 100) : ""]),
      ])
    );

  return (
    <section aria-labelledby="photo-list-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="photo-list-heading" className="text-sm font-semibold" role="status">
          {done.length < photos.length
            ? `Checked ${done.length} of ${photos.length} photos`
            : `${withDefects.length} of ${photos.length} photos show a defect`}
        </h2>
        {done.length === photos.length && (
          <button type="button" onClick={download} className="qg-btn-quiet inline-flex items-center gap-1.5 px-3 py-1.5 text-xs">
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Download as CSV
          </button>
        )}
      </div>
      <ul className="mt-3 max-h-80 divide-y divide-line overflow-y-auto">
        {photos.map((photo) => (
          <li key={photo.id}>
            <button
              type="button"
              aria-pressed={photo.id === selectedId}
              onClick={() => onSelect(photo.id)}
              className={`flex w-full cursor-pointer items-center gap-3 px-2 py-2 text-left text-sm ${
                photo.id === selectedId ? "bg-wash" : "hover:bg-surface"
              }`}
            >
              <img src={photo.url} alt="" className="h-10 w-10 shrink-0 rounded-sm object-cover" />
              <span className="min-w-0 flex-1 truncate">{photo.name}</span>
              <span className={`shrink-0 text-xs font-medium ${photo.check?.detections.length ? "text-fault" : "text-muted"}`}>
                {resultOf(photo)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function resultOf({ check, error }: CheckedPhoto): string {
  if (error) return "Could not be checked";
  if (!check) return "Waiting";
  return check.detections[0] ? readable(check.detections[0].label) : "Nothing found";
}
