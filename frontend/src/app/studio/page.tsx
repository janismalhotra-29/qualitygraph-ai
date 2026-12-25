"use client";

import { useEffect, useState } from "react";
import { Camera, Loader2, Upload } from "lucide-react";
import { BulkExternalTestingPanel } from "@/components/BulkExternalTestingPanel";
import { useFactory } from "@/context/FactoryContext";
import { CheckResult, type BatchOption } from "@/features/part-check/CheckResult";
import { checkPhoto, type PhotoCheck } from "@/features/part-check/detector";
import { apiFetch, mediaUrl } from "@/lib/api";

const PHOTO_TYPES = ["image/png", "image/jpeg", "image/webp", "image/bmp"];
const MAX_PHOTO_BYTES = 10 * 1024 * 1024;

interface Sample {
  key: string;
  label: string;
  image_url: string;
  dataset?: string;
}

interface Photo {
  url: string;
  name: string;
}

/** Real steel photos the detector never trained on. "NEU-DET Steel — Scratches (Val)" becomes "Scratches". */
const sampleName = (label: string) => label.replace(/^.*—\s*/, "").replace(/\s*\(.*\)$/, "");

export default function CheckPartPage() {
  const { factoryId } = useFactory();
  const [samples, setSamples] = useState<Sample[]>([]);
  const [batches, setBatches] = useState<BatchOption[]>([]);
  const [batchId, setBatchId] = useState("");
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [check, setCheck] = useState<PhotoCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    setBatchId("");
    Promise.all([
      apiFetch<Sample[]>("/api/vision/samples"),
      apiFetch<{ batches: BatchOption[] }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
    ])
      .then(([allSamples, context]) => {
        if (stale) return;
        setSamples(allSamples.filter((s) => s.dataset === "neu_det"));
        setBatches(context.batches);
      })
      // Checking a photo needs neither list, so the page stays usable.
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [factoryId]);

  useEffect(() => {
    if (!photo?.url.startsWith("blob:")) return;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  const run = async (next: Photo, load: () => Promise<Blob>) => {
    setPhoto(next);
    setCheck(null);
    setError(null);
    setChecking(true);
    try {
      setCheck(await checkPhoto(await load()));
    } catch (err) {
      setError(err instanceof Error ? err.message : "The photo could not be checked.");
    } finally {
      setChecking(false);
    }
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (!PHOTO_TYPES.includes(file.type)) return setError("Unsupported file type. Use a PNG, JPG or WEBP photo.");
    if (file.size > MAX_PHOTO_BYTES) return setError("The photo is larger than 10 MB. Use a smaller one.");
    void run({ url: URL.createObjectURL(file), name: file.name }, async () => file);
  };

  const onSample = (sample: Sample) => {
    const url = mediaUrl(sample.image_url);
    void run({ url, name: sampleName(sample.label) }, async () => {
      const res = await fetch(url);
      if (!res.ok) throw new Error("The sample photo could not be loaded.");
      return res.blob();
    });
  };

  return (
    <div className="space-y-5">
      <div className="qg-page-header">
        <h1>Check a part</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          Choose a close-up photo of a steel surface. The check starts by itself and runs on this device.
        </p>
      </div>

      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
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
            <span className="mt-2 text-base font-semibold">Choose or take a photo</span>
            <span className="mt-0.5 text-xs text-muted">PNG, JPG or WEBP, up to 10 MB</span>
            <input
              type="file"
              accept={PHOTO_TYPES.join(",")}
              disabled={checking}
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
              className="sr-only"
            />
          </label>

          {samples.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold">No photo? Try a real sample</h2>
              <ul className="mt-2 grid grid-cols-3 gap-2">
                {samples.map((sample) => (
                  <li key={sample.key}>
                    <button
                      type="button"
                      disabled={checking}
                      onClick={() => onSample(sample)}
                      className="w-full cursor-pointer rounded border border-line p-1.5 text-left text-xs font-medium transition-colors hover:border-ink disabled:opacity-60"
                    >
                      <img src={mediaUrl(sample.image_url)} alt="" className="mb-1.5 aspect-square w-full rounded-sm object-cover" />
                      {sampleName(sample.label)}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div>
            <label htmlFor="part-batch" className="text-sm font-semibold">
              Which batch is it from? <span className="font-normal text-muted">Optional</span>
            </label>
            <select
              id="part-batch"
              value={batchId}
              onChange={(e) => setBatchId(e.target.value)}
              className="qg-input mt-1.5 w-full px-3 py-2 text-sm"
            >
              <option value="">Not sure</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.batch_code}, {b.product_name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {check && photo ? (
          <CheckResult photoUrl={photo.url} check={check} batch={batches.find((b) => b.id === batchId)} />
        ) : (
          <div role="status" className="qg-panel flex min-h-72 flex-col items-center justify-center p-8 text-center">
            {checking ? (
              <>
                <Loader2 className="h-8 w-8 animate-spin text-link motion-reduce:animate-none" aria-hidden="true" />
                <p className="mt-3 text-base font-semibold">Checking {photo?.name}</p>
                <p className="mt-1 text-sm text-muted">The first check also loads the detector, so it takes longer.</p>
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

      <details className="qg-panel p-5">
        <summary className="cursor-pointer text-sm font-semibold">Test many photos at once (needs the plant server)</summary>
        <div className="mt-4">
          <BulkExternalTestingPanel />
        </div>
      </details>
    </div>
  );
}
