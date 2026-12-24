"use client";

import { Loader2 } from "lucide-react";
import { useServerWaking } from "@/lib/serverStatus";

/** Explains a long first load instead of leaving the visitor with empty panels. */
export function ServerStatusBanner() {
  const waking = useServerWaking();
  return (
    <div role="status" className="no-print">
      {waking && (
        <p className="fixed bottom-4 left-1/2 z-40 flex w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-2.5 rounded-md bg-ink px-4 py-2.5 text-xs text-white shadow-xl">
          <Loader2 className="h-4 w-4 shrink-0 animate-spin text-signal motion-reduce:animate-none" aria-hidden="true" />
          The plant server is starting. The first load can take up to a minute.
        </p>
      )}
    </div>
  );
}
