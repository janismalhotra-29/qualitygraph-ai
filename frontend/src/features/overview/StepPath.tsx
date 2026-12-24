import Link from "next/link";

const STEPS = [
  { title: "Check a part", text: "Upload a photo. The camera model marks any defect it finds.", href: "/studio" },
  { title: "Find the cause", text: "See which material, machine or shift the bad parts share.", href: "/root-cause" },
  { title: "Hold the batches", text: "List every batch that may be affected before it ships.", href: "/impact" },
  { title: "Fix and report", text: "Give someone the fix, then download the report.", href: "/reports" },
] as const;

/** The whole product in four steps, in the order a quality team works through them. */
export function StepPath() {
  return (
    <section aria-labelledby="steps-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h3 id="steps-heading" className="qg-display text-xl">
          What do you want to do?
        </h3>
        <p className="text-sm text-muted">
          Have records in Excel?{" "}
          <Link href="/import" className="font-medium text-link hover:underline">
            Import your data
          </Link>
        </p>
      </div>
      <ol className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((step, i) => (
          <li key={step.href}>
            <Link
              href={step.href}
              className="flex h-full gap-3 rounded border border-line p-4 transition-colors hover:border-ink hover:bg-surface"
            >
              <span
                aria-hidden="true"
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-signal text-sm font-bold"
              >
                {i + 1}
              </span>
              <span>
                <span className="block text-base font-semibold">{step.title}</span>
                <span className="mt-0.5 block text-sm leading-snug text-muted">{step.text}</span>
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
