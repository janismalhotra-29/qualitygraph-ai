const WORDS = [
  { word: "Material lot", meaning: "Raw metal that arrived together from one supplier. If it is bad, everything made from it is suspect." },
  { word: "Batch", meaning: "Parts made together in one run, from one lot, on one machine, in one shift." },
  { word: "Defect rate", meaning: "Defective parts out of every 100 inspected." },
  { word: "Batches to check", meaning: "Batches that share a suspected lot or machine. They may be fine, but someone should look." },
  { word: "On hold", meaning: "A batch that should not ship until someone has checked it." },
  { word: "Control chart", meaning: "Shows which days were worse than normal ups and downs. A day above the dashed line needs a reason." },
  { word: "6 times as often", meaning: "Parts from that source fail 6 times as much as all other parts. It is a clue, not proof." },
] as const;

export function WordsExplained() {
  return (
    <details className="qg-panel p-5">
      <summary className="cursor-pointer text-sm font-semibold">What do these words mean?</summary>
      <dl className="mt-4 grid gap-x-8 gap-y-4 sm:grid-cols-2">
        {WORDS.map(({ word, meaning }) => (
          <div key={word}>
            <dt className="text-sm font-semibold">{word}</dt>
            <dd className="mt-0.5 text-sm leading-relaxed text-muted">{meaning}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
