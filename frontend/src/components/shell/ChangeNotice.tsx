"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { dismissNotice, getNotice, subscribe, undoChange } from "@/lib/plantStore";

const VISIBLE_MS = 10_000;

/** Confirms the last change on any page and offers to undo it. The history page keeps the offer open. */
export function ChangeNotice() {
  const notice = useSyncExternalStore(subscribe, getNotice, () => undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    if (!notice) return;
    const timer = setTimeout(dismissNotice, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  return (
    <div role="status" className="no-print pointer-events-none fixed inset-x-0 bottom-4 z-50 flex justify-center px-4">
      {notice && (
        <div className="qg-on-dark pointer-events-auto flex max-w-xl items-center gap-4 rounded-md bg-ink py-2.5 pl-4 pr-2 text-sm text-white shadow-2xl">
          <p className="min-w-0">{error ?? (notice.entry.undoneAt ? `Undone: ${notice.entry.what}` : notice.entry.what)}</p>
          {!notice.entry.undoneAt && !error && (
            <button
              type="button"
              onClick={() => void undoChange(notice.plantId, notice.entry.id).catch((err: Error) => setError(err.message))}
              className="cursor-pointer px-2 py-1 font-semibold text-signal hover:underline"
            >
              Undo
            </button>
          )}
          <button type="button" onClick={dismissNotice} aria-label="Close message" className="cursor-pointer rounded p-1.5 hover:bg-steel-700">
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
