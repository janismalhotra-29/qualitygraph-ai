"use client";

import { useState } from "react";
import { Check, Copy, Mail, MessageCircle } from "lucide-react";

/** Opens the message in WhatsApp or email, where the person picks the recipient and sends it. */
export function ShareText({ subject, text }: { subject: string; text: string }) {
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  const copy = async () => {
    const isCopied = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false
    );
    setCopied(isCopied ? "yes" : "failed");
    setTimeout(() => setCopied(null), 3000);
  };

  const button = "inline-flex items-center gap-2 px-4 py-2 text-sm";
  return (
    <div>
      <div className="flex flex-wrap gap-3">
        <a
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
          className={`qg-btn-signal ${button}`}
        >
          <MessageCircle className="h-4 w-4" aria-hidden="true" />
          WhatsApp
        </a>
        <a
          href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}
          className={`qg-btn-quiet ${button}`}
        >
          <Mail className="h-4 w-4" aria-hidden="true" />
          Email
        </a>
        <button type="button" onClick={() => void copy()} className={`qg-btn-quiet ${button}`}>
          {copied === "yes" ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
          {copied === "yes" ? "Copied" : "Copy"}
        </button>
      </div>
      <p role="status" className="mt-2 text-xs text-muted">
        {copied === "failed" ? "This browser blocked copying. Select the text and copy it." : "Nothing is sent until you press send there."}
      </p>
    </div>
  );
}
