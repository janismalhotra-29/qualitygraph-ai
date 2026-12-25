import { useCallback, useEffect, useRef, useState } from "react";
import { checkPhoto, type PhotoCheck } from "./detector";

export interface CheckedPhoto {
  id: number;
  name: string;
  url: string;
  source: Blob;
  check?: PhotoCheck;
  error?: string;
}

/** Checks photos one after another, so a small laptop stays responsive. */
export function usePhotoChecks() {
  const [photos, setPhotos] = useState<CheckedPhoto[]>([]);
  const run = useRef(0);
  const urls = useRef<string[]>([]);

  const release = () => urls.current.splice(0).forEach((url) => URL.revokeObjectURL(url));
  useEffect(
    () => () => {
      run.current += 1;
      release();
    },
    []
  );

  const start = useCallback(async (sources: Array<{ name: string; source: Blob }>) => {
    const thisRun = ++run.current;
    release();
    const next: CheckedPhoto[] = sources.map(({ name, source }, id) => ({ id, name, source, url: URL.createObjectURL(source) }));
    urls.current = next.map((p) => p.url);
    setPhotos(next);

    for (const { id, source } of next) {
      const outcome = await checkPhoto(source).then(
        (check) => ({ check }),
        (err: Error) => ({ error: err.message })
      );
      // Newer photos were chosen in the meantime.
      if (run.current !== thisRun) return;
      setPhotos((current) => current.map((p) => (p.id === id ? { ...p, ...outcome } : p)));
    }
  }, []);

  return { photos, start };
}
