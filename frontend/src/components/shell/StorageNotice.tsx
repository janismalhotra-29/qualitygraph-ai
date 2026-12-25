"use client";

import { useSyncExternalStore } from "react";
import { isSavingToDevice, subscribe } from "@/lib/plantStore";

/** Warns before work is lost, for example in a private window that blocks storage. */
export function StorageNotice() {
  const isSaving = useSyncExternalStore(subscribe, isSavingToDevice, () => true);
  return (
    <div role="status" className="no-print">
      {!isSaving && (
        <p className="bg-warn-wash px-4 py-2 text-center text-xs text-ink">
          This browser does not allow saving. Your changes last until you close this tab.
        </p>
      )}
    </div>
  );
}
