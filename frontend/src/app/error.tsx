"use client";

import Link from "next/link";

/** Catches a crash on one page, so the menu and the other pages keep working. */
export default function PageError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <section role="alert" className="qg-panel mx-auto my-10 max-w-2xl p-8">
      <h1 className="qg-display text-2xl">This page stopped working</h1>
      <p className="mt-2 text-sm text-muted">Your saved records are safe. Try again, or undo your last change if it keeps happening.</p>
      <p className="font-data mt-4 rounded bg-surface p-3 text-xs">{error.message}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" onClick={reset} className="qg-btn-signal px-4 py-2 text-sm">
          Try again
        </button>
        <Link href="/history" className="qg-btn-quiet px-4 py-2 text-sm">
          Open the history
        </Link>
      </div>
    </section>
  );
}
