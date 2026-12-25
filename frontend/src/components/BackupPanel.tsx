"use client";

import { useState } from "react";
import { Download, Upload } from "lucide-react";
import { useFactory } from "@/context/FactoryContext";
import { parseBackup, toBackup, type Backup } from "@/engine/backup";
import { today } from "@/engine/dates";
import { downloadText } from "@/lib/download";
import { now, restorePlant } from "@/lib/plantStore";

const MAX_BYTES = 100 * 1024 * 1024;

/** Records live in one browser, so a file is the way to keep them safe or move them to another computer. */
export function BackupPanel({ plant, history }: Backup) {
  const { setFactoryId } = useFactory();
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const restore = async (file: File) => {
    setMessage(null);
    try {
      if (file.size > MAX_BYTES) throw new Error("This file is too large to be a backup.");
      const factory = await restorePlant(parseBackup(await file.text()));
      setFactoryId(factory.id);
      setMessage({ text: `${factory.name} was restored and is now selected.`, isError: false });
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "The backup could not be read.", isError: true });
    }
  };

  return (
    <section aria-labelledby="backup-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="backup-heading" className="qg-display text-xl">
            Keep a backup
          </h2>
          <p className="mt-1 max-w-xl text-sm text-muted">
            Records are saved in this browser only. Clearing its data deletes them. A backup also moves a plant to another
            computer.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() =>
              downloadText(`qualitygraph-backup-${today()}.json`, toBackup({ plant, history }, now()), "application/json")
            }
            className="qg-btn-signal inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download backup
          </button>
          <label className="qg-btn-quiet inline-flex cursor-pointer items-center gap-2 px-4 py-2 text-sm focus-within:outline focus-within:outline-2 focus-within:outline-link">
            <Upload className="h-4 w-4" aria-hidden="true" />
            Restore a backup
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void restore(file);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      </div>
      <div role="status">
        {message && <p className={`mt-3 text-sm font-medium ${message.isError ? "text-fault" : "text-ok"}`}>{message.text}</p>}
      </div>
    </section>
  );
}
