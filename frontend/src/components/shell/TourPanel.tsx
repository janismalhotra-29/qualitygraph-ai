"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { HACKATHON_DEMO_STEPS, useFactory } from "@/context/FactoryContext";

/** Step-by-step guide that follows the visitor from page to page. */
export function TourPanel() {
  const pathname = usePathname();
  const router = useRouter();
  const { setDemoTourOpen, currentDemoStep, setCurrentDemoStep } = useFactory();
  const total = HACKATHON_DEMO_STEPS.length;
  const current = HACKATHON_DEMO_STEPS.find((s) => s.step === currentDemoStep) ?? HACKATHON_DEMO_STEPS[0];

  const goTo = (step: number) => {
    const next = HACKATHON_DEMO_STEPS.find((s) => s.step === step);
    if (!next) return;
    setCurrentDemoStep(step);
    if (next.route !== pathname) router.push(next.route);
  };

  return (
    <div
      role="dialog"
      aria-label="Workflow guide"
      className="no-print qg-on-dark fixed bottom-4 right-4 z-50 w-[22rem] max-w-[calc(100vw-2rem)] rounded-md bg-ink p-4 text-white shadow-2xl"
    >
      <div className="flex items-center justify-between text-xs text-steel-200">
        <span>
          Step {current.step} of {total}
        </span>
        <button
          type="button"
          onClick={() => setDemoTourOpen(false)}
          aria-label="Close workflow guide"
          className="cursor-pointer rounded p-1 hover:bg-steel-700 hover:text-white"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      <div className="mt-2 h-1 bg-steel-700" aria-hidden="true">
        <div className="h-full bg-signal" style={{ width: `${(current.step / total) * 100}%` }} />
      </div>
      <p className="mt-3 text-base font-semibold">{current.title}</p>
      <p className="mt-1 text-xs leading-relaxed text-steel-100">{current.instruction}</p>
      <div className="mt-4 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => goTo(current.step - 1)}
          disabled={current.step <= 1}
          className="cursor-pointer rounded px-3 py-1.5 text-xs font-medium hover:bg-steel-700 disabled:cursor-default disabled:opacity-40"
        >
          Back
        </button>
        <Link href={current.route} className="text-xs text-signal hover:underline">
          Open this page
        </Link>
        <button
          type="button"
          onClick={() => goTo(current.step + 1)}
          disabled={current.step >= total}
          className="qg-btn-signal px-3 py-1.5 text-xs disabled:opacity-40"
        >
          Next
        </button>
      </div>
    </div>
  );
}
