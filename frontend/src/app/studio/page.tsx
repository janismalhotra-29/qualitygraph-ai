"use client";

import { useState } from "react";
import Link from "next/link";
import { Camera, Loader2, Upload } from "lucide-react";
import { materialOtherThanSteel } from "@/engine/detectorFit";
import { CheckResult } from "@/features/part-check/CheckResult";
import { PhotoList } from "@/features/part-check/PhotoList";
import { SaveResult } from "@/features/part-check/SaveResult";
import { usePhotoChecks } from "@/features/part-check/usePhotoChecks";
import { usePlant } from "@/lib/usePlant";

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/bmp"];
const SHEET_NAME = /\.(xlsx?|csv)$/i;
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

const MAX_PHOTOS = 50;

/** Real steel photos the detector never trained on. */
const SAMPLES = [
  { name: "Scratches", url: "/plants/media/neu_det_val_scratches.jpg" },
  { name: "Patches", url: "/plants/media/neu_det_val_patches.jpg" },
  { name: "Inclusion", url: "/plants/media/neu_det_val_inclusion.jpg" },
];

export default function CheckPartPage() {
  const { plant, change } = usePlant();
  const { photos, start } = usePhotoChecks();
  const [batchId, setBatchId] = useState("");
  const [selectedId, setSelectedId] = useState(0);
  const [error, setError] = useState<{ text: string; isSheet?: boolean } | null>(null);

  const batches = plant ? [...plant.batches].sort((a, b) => b.production_date.localeCompare(a.production_date)) : [];
  const batch = batches.find((b) => b.id === batchId);
  const otherMaterial = plant && batch && materialOtherThanSteel(plant, batch);
  const photo = photos.at(selectedId);
  const checking = photos.some((p) => !p.check && !p.error);

  const check = (sources: Array<{ name: string; source: Blob }>) => {
    setError(null);
    setSelectedId(0);
    void start(sources);
  };

  const onFiles = (files: File[]) => {
    if (files.length === 0) return;
    if (files.length > MAX_PHOTOS) return setError({ text: `Choose up to ${MAX_PHOTOS} photos at a time.` });
    if (files.some((f) => SHEET_NAME.test(f.name))) {
      return setError({ text: "This is a spreadsheet, not a photo. It belongs on the import page.", isSheet: true });
    }
    if (files.some((f) => !PHOTO_TYPES.includes(f.type))) {
      return setError({
        text: "Unsupported file type. Use PNG, JPG or WEBP photos. iPhone photos (HEIC) need to be saved as JPG first.",
      });
    }
    if (files.some((f) => f.size > MAX_PHOTO_BYTES))
      return setError({ text: "A photo is larger than 10 MB. Use a smaller one." });
    check(files.map((source) => ({ name: source.name, source })));
  };

  const onSample = async (sample: (typeof SAMPLES)[number]) => {
    try {
      const res = await fetch(sample.url);
      if (!res.ok) throw new Error();
      check([{ name: sample.name, source: await res.blob() }]);
    } catch {
      setError({ text: "The sample photo could not be loaded." });
    }
  };

  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>Check a part</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Choose close-up photos of a steel surface. The check starts by itself and runs on this device. Then save your
          decision to the batch.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error.text}
          {error.isSheet && (
            <Link href="/import" className="ml-2 font-semibold underline">
              Import this sheet
            </Link>
          )}
        </p>
      )}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)]">
        <div className="qg-panel space-y-6 p-5">
          <label
            className={`flex cursor-pointer flex-col items-center rounded-md border-2 border-dashed border-line-strong px-4 py-8 text-center transition-colors focus-within:border-link hover:border-ink hover:bg-surface ${
              checking ? "pointer-events-none opacity-60" : ""
            }`}
          >
            <Upload className="h-7 w-7 text-link" aria-hidden="true" />
            <span className="mt-2 text-base font-semibold">Choose photos or take one</span>
            <span className="mt-0.5 text-xs text-muted">One or many. PNG, JPG or WEBP, up to 10 MB each</span>
            <input
              type="file"
              multiple
              accept={PHOTO_TYPES.join(",")}
              disabled={checking}
              onChange={(e) => {
                onFiles([...(e.target.files ?? [])]);
                e.target.value = "";
              }}
              className="sr-only"
            />
          </label>

          <div>
            <h2 className="text-sm font-semibold">No photo? Try a real sample</h2>
            <ul className="mt-2 grid grid-cols-3 gap-2">
              {SAMPLES.map((sample) => (
                <li key={sample.name}>
                  <button
                    type="button"
                    disabled={checking}
                    onClick={() => void onSample(sample)}
                    className="w-full cursor-pointer rounded border border-line p-1.5 text-left text-xs font-medium transition-colors hover:border-ink disabled:opacity-60"
                  >
                    <img src={sample.url} alt="" className="mb-1.5 aspect-square w-full rounded-sm object-cover" />
                    {sample.name}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <label htmlFor="part-batch" className="text-sm font-semibold">
              Which batch is it from?
            </label>
            <select
              id="part-batch"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="qg-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              <option value="">Choose a batch to save the result</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code}, {b.product_name}
                </option>
              ))}
            </select>
            {otherMaterial && (
              <p role="status" className="mt-2 rounded border border-warn-line bg-warn-wash p-3 text-sm">
                This batch is {otherMaterial}, and the detector learned on steel only. Its marks may be wrong here, so
                decide by eye.
              </p>
            )}
          </div>
        </div>

        <div className="space-y-4">
          {photos.length > 1 && <PhotoList photos={photos} selectedId={selectedId} onSelect={setSelectedId} />}
          {photo?.check ? (
            <CheckResult photoUrl={photo.url} check={photo.check}>
              {plant && batch ? (
                <SaveResult
                  // Starts fresh for another photo or batch.
                  key={`${photo.url}-${batch.id}`}
                  source={photo.source}
                  check={photo.check}
                  batch={batch}
                  plant={plant}
                  onChange={change}
                />
              ) : (
                <p className="text-sm">
                  Choose the batch this part came from, and you can save the result to the plant records.
                </p>
              )}
            </CheckResult>
          ) : (
            <div role="status" className="qg-panel flex min-h-72 flex-col items-center justify-center p-8 text-center">
              {photo?.error ? (
                <>
                  <p className="text-base font-semibold">{photo.name} could not be checked</p>
                  <p className="mt-1 max-w-sm text-sm text-muted">{photo.error}</p>
                </>
              ) : checking ? (
                <>
                  <Loader2 className="h-8 w-8 animate-spin text-link motion-reduce:animate-none" aria-hidden="true" />
                  <p className="mt-3 text-base font-semibold">Checking {photo?.name}</p>
                  <p className="mt-1 text-sm text-muted">
                    The first check also loads the detector, so it takes longer.
                  </p>
                </>
              ) : (
                <>
                  <Camera className="h-8 w-8 text-link" aria-hidden="true" />
                  <p className="mt-3 text-base font-semibold">The result appears here</p>
                  <p className="mt-1 max-w-sm text-sm text-muted">
                    It finds scratches, pitting, patches, inclusions, crazing and rolled-in scale on steel.
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
