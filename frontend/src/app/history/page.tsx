"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { BackupPanel } from "@/components/BackupPanel";
import { toCsv } from "@/engine/csv";
import { shortDate } from "@/engine/dates";
import { newestChange, type HistoryEntry } from "@/engine/history";
import { downloadText } from "@/lib/download";
import { undoChange } from "@/lib/plantStore";
import { usePlant } from "@/lib/usePlant";

export default function HistoryPage() {
  const { plant, history, error: loadError } = usePlant();
  const [undoError, setUndoError] = useState<string | null>(null);
  const newest = newestChange(history);
  const error = loadError ?? undoError;

  const undoNewest = async () => {
    if (!plant || !newest) return;
    setUndoError(null);
    await undoChange(plant.factory.id, newest.id).catch((err: Error) => setUndoError(err.message));
  };

  return (
    <div className="space-y-5">
      <div className="qg-page-header flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>History and backup</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Every hold, decision, import and result saved on this device. Undo starts with the newest change, because later
            ones may depend on it.
          </p>
        </div>
        {history.length > 0 && (
          <button
            type="button"
            onClick={() => downloadText("change-history.csv", historyToCsv(history))}
            className="qg-btn-quiet inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download as CSV
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}
      {plant && <BackupPanel plant={plant} history={history} />}
      <section aria-label="Changes" className="qg-panel px-5 py-2">
        {history.length === 0 ? (
          <p className="py-6 text-sm text-muted">
            {plant ? `Nothing has been changed at ${plant.factory.name} yet. Hold a batch or check a part, and it shows up here.` : "Loading"}
          </p>
        ) : (
          <ol className="divide-y divide-line">
            {[...history].reverse().map((entry) => (
              <li key={entry.id} className="flex items-center gap-4 py-3 text-sm">
                <time dateTime={entry.at} className="font-data w-28 shrink-0 text-xs text-muted">
                  {when(entry.at)}
                </time>
                <span className={`min-w-0 flex-1 break-words ${entry.undoneAt ? "text-muted line-through" : "font-medium"}`}>
                  {entry.what}
                </span>
                {entry.undoneAt && <span className="shrink-0 text-xs text-muted">Undone {when(entry.undoneAt)}</span>}
                {entry.id === newest?.id && (
                  <button type="button" onClick={() => void undoNewest()} className="qg-btn-quiet shrink-0 px-4 py-1.5 text-xs">
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

/** "25 Dec, 09:30" */
const when = (at: string) => `${shortDate(at.slice(0, 10))}, ${at.slice(11, 16)}`;

const historyToCsv = (history: HistoryEntry[]) =>
  toCsv([["When", "What", "Undone"], ...history.map((e) => [e.at.replace("T", " "), e.what, e.undoneAt?.replace("T", " ")])]);
