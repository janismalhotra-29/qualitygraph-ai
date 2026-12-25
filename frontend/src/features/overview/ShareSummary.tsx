"use client";

import { useRef, useState } from "react";
import { Share2 } from "lucide-react";
import { ShareText } from "@/components/ShareText";
import { today } from "@/engine/dates";
import { dailySummary } from "@/engine/messages";
import type { Plant } from "@/engine/types";

/** Today's numbers as a short message for the owner or the next shift. */
export function ShareSummary({ plant }: { plant: Plant }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");

  const open = () => {
    setText(dailySummary(plant, today()));
    dialog.current?.showModal();
  };

  return (
    <>
      <button type="button" onClick={open} className="qg-btn-quiet inline-flex items-center gap-2 px-4 py-2 text-sm">
        <Share2 className="h-4 w-4" aria-hidden="true" />
        Share summary
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="share-heading"
        className="m-auto w-[34rem] max-w-[calc(100vw-2rem)] rounded-md bg-white p-6 text-ink shadow-2xl backdrop:bg-ink/60"
      >
        <h2 id="share-heading" className="qg-display text-xl">
          Share today&apos;s summary
        </h2>
        <label className="mt-3 block text-sm text-muted">
          Change anything you like before you send it.
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={14}
            className="qg-input mt-2 w-full px-3 py-2.5 text-sm leading-relaxed text-ink"
          />
        </label>
        <div className="mt-4 flex flex-wrap items-start justify-between gap-3">
          <ShareText subject={`Quality summary, ${plant.factory.name}`} text={text} />
          <button type="button" onClick={() => dialog.current?.close()} className="cursor-pointer px-3 py-2 text-sm font-medium text-link hover:underline">
            Close
          </button>
        </div>
      </dialog>
    </>
  );
}
