"use client";

import { useState } from "react";
import { checkServer, useServerStatus } from "@/lib/serverStatus";

/** Says plainly when the numbers on screen are the saved copy, not live data. */
export function ServerStatusBanner() {
  const status = useServerStatus();
  const [checking, setChecking] = useState(false);

  const retry = async () => {
    setChecking(true);
    await checkServer();
    setChecking(false);
  };

  return (
    <div role="status" className="no-print">
      {status === "saved" && (
        <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-warn-wash px-4 py-2 text-center text-xs text-ink">
          <span>Showing saved demo data. Live data loads by itself when the plant server is ready.</span>
          <button
            type="button"
            onClick={() => void retry()}
            disabled={checking}
            className="cursor-pointer font-semibold text-link underline disabled:opacity-60"
          >
            {checking ? "Checking" : "Check now"}
          </button>
        </div>
      )}
    </div>
  );
}
