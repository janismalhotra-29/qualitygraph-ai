"use client";

import { useMemo, useState } from "react";
import { Printer } from "lucide-react";
import { ShareText } from "@/components/ShareText";
import { today } from "@/engine/dates";
import { lotsWithDefects, supplierLetter } from "@/engine/messages";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

export default function SupplierLetterPage() {
  const { plant, error } = usePlant();
  return (
    <div className="space-y-5">
      <div className="qg-page-header no-print">
        <h1>Supplier letter</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted">
          A complaint about one material lot, written from your inspection records. Read it, change what you like, then send it.
        </p>
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}
      {plant && <LetterWriter key={plant.factory.id} plant={plant} />}
    </div>
  );
}

function LetterWriter({ plant }: { plant: Plant }) {
  const lots = useMemo(() => lotsWithDefects(plant), [plant]);
  const [chosenId, setChosenId] = useState<string>();
  const [sender, setSender] = useState("");
  /** Null until the person edits the letter. */
  const [edited, setEdited] = useState<string | null>(null);

  const lot = lots.find((l) => l.lotId === chosenId) ?? lots.at(0);
  if (!lot) {
    return (
      <p className="qg-panel p-6 text-sm text-muted">
        No inspected part made from a known material lot has failed, so there is nothing to complain about.
      </p>
    );
  }
  const letter = supplierLetter(plant, lot, sender, today());
  const text = edited ?? letter.body;

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)]">
      <section aria-label="Letter details" className="qg-panel no-print space-y-4 p-5">
        <label className="block text-sm font-medium">
          Material lot
          <select
            value={lot.lotId}
            onChange={(e) => {
              setChosenId(e.target.value);
              setEdited(null);
            }}
            className="qg-input mt-1 w-full px-3 py-2 text-sm"
          >
            {lots.map((l) => (
              <option key={l.lotId} value={l.lotId}>
                {l.lotCode}: {l.defective} of {l.inspected} failed
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm text-muted">From {lot.supplierName}</p>
        <label className="block text-sm font-medium">
          Your name
          <input
            type="text"
            autoComplete="name"
            maxLength={80}
            value={sender}
            onChange={(e) => setSender(e.target.value)}
            disabled={edited !== null}
            className="qg-input mt-1 w-full px-3 py-2 text-sm disabled:opacity-60"
          />
        </label>
        {!lot.standsOut && (
          <p className="rounded border border-warn-line bg-warn-wash p-3 text-sm">
            This lot does not fail clearly more often than the rest. Inspect more parts before you complain.
          </p>
        )}
        {edited !== null && (
          <button type="button" onClick={() => setEdited(null)} className="cursor-pointer text-sm font-medium text-link hover:underline">
            Discard my edits
          </button>
        )}
      </section>

      <section aria-label="Letter" className="qg-panel p-5">
        <h2 className="text-base font-semibold">{letter.subject}</h2>
        {/* A textarea prints only its visible part, so paper gets plain text. */}
        <p className="mt-4 hidden whitespace-pre-wrap text-sm leading-relaxed print:block">{text}</p>
        <div className="no-print">
          <textarea
            aria-label="Text of the letter"
            value={text}
            onChange={(e) => setEdited(e.target.value)}
            rows={26}
            className="qg-input mt-3 w-full px-4 py-3 text-sm leading-relaxed"
          />
          <div className="mt-4 flex flex-wrap items-start gap-3">
            <ShareText subject={letter.subject} text={text} />
            <button type="button" onClick={() => window.print()} className="qg-btn-quiet inline-flex items-center gap-2 px-4 py-2 text-sm">
              <Printer className="h-4 w-4" aria-hidden="true" />
              Print
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
