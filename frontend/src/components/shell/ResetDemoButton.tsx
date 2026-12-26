"use client";

import { useRef } from "react";
import { RotateCcw } from "lucide-react";

/** Puts the demo plants back to how they started. Asks first, because it discards the visitor's changes. */
export function ResetDemoButton({ onReset }: { onReset: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const close = () => dialog.current?.close();

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        aria-label="Start the demo again"
        title="Start the demo again"
        className="inline-flex cursor-pointer rounded-md p-2 text-steel-100 transition-colors hover:bg-steel-700 hover:text-white"
      >
        <RotateCcw className="h-4 w-4" aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="reset-heading"
        className="m-auto w-[26rem] max-w-[calc(100vw-2rem)] rounded-md bg-white p-6 text-ink shadow-2xl backdrop:bg-ink/60"
      >
        <h2 id="reset-heading" className="qg-display text-xl">
          Start the demo again?
        </h2>
        <p className="mt-2 text-sm text-muted">
          The built-in plants go back to how they started. Your changes to them are lost. Plants you added yourself stay.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button type="button" onClick={close} className="qg-btn-quiet px-4 py-2 text-sm">
            Keep my changes
          </button>
          <button type="button" onClick={() => void onReset().then(close)} className="qg-btn-signal px-4 py-2 text-sm">
            Start again
          </button>
        </div>
      </dialog>
    </>
  );
}
