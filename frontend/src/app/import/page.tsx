"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { Download, Upload } from "lucide-react";
import { AddPlantDialog } from "@/components/AddPlantDialog";
import { today } from "@/engine/dates";
import {
  exportLog,
  findReadings,
  importRows,
  sampleLog,
  SHEETS,
  suggestMapping,
  unknownResults,
  type ImportResult,
  type Mapping,
  type SheetKind,
} from "@/engine/importer";
import type { Plant } from "@/engine/types";
import { downloadText } from "@/lib/download";
import { isBuiltIn, newId } from "@/lib/plantStore";
import { readSheet, type SheetFile } from "@/lib/readSheet";
import { usePlant } from "@/lib/usePlant";

const KINDS = Object.keys(SHEETS) as SheetKind[];
const MAX_ISSUES_SHOWN = 50;

interface OpenedFile extends SheetFile {
  name: string;
}

export default function ImportPage() {
  const { plant, history, change } = usePlant();
  const wasUndone = Boolean(history.at(-1)?.undoneAt);
  const [kind, setKind] = useState<SheetKind>("log");
  const [file, setFile] = useState<OpenedFile | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  /** What the user said about result words the app does not know. */
  const [words, setWords] = useState<Record<string, boolean>>({});
  const [ignored, setIgnored] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<{ added: number; skipped: number } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const reading = useRef(0);

  // The same code runs for the preview and the import, so what you see is what is added.
  const preview = useMemo(
    () => (plant && file ? tryImport(plant, kind, mapping, file, words, ignored) : null),
    [plant, file, kind, mapping, words, ignored]
  );
  const unknown = useMemo(() => (file ? unknownResults(file.rows, mapping) : []), [file, mapping]);
  const isWaiting = unknown.length <= MAX_WORDS && unknown.some(({ word }) => words[word] === undefined);
  const readings = useMemo(() => (file ? readingsIn(file, kind, mapping) : []), [file, kind, mapping]);

  const open = async (chosen: File) => {
    const thisRead = ++reading.current;
    setError(null);
    setImported(null);
    setFile(null);
    try {
      const sheet = await readSheet(chosen);
      if (reading.current !== thisRead) return;
      setMapping(suggestMapping(kind, sheet.columns));
      setWords({});
      setIgnored([]);
      setFile({ ...sheet, name: chosen.name });
    } catch (err) {
      if (reading.current === thisRead) setError(err instanceof Error ? err.message : "This file could not be read.");
    }
  };

  const changeKind = (next: SheetKind) => {
    setKind(next);
    if (file) setMapping(suggestMapping(next, file.columns));
  };

  const confirm = async () => {
    if (!file) return;
    setIsImporting(true);
    try {
      let result: ImportResult | undefined;
      await change((current) => {
        result = tryImport(current, kind, mapping, file, words, ignored);
        return { plant: result.plant, what: `${countRows(result.added)} imported from ${file.name}` };
      });
      if (result) setImported({ added: result.added, skipped: result.issues.length });
      setFile(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "The records could not be saved.");
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="qg-page-header flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>Import your records</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Use the Excel or CSV sheet you already keep. The app matches your column names and checks every row before
            anything is added. The file stays on this device.
          </p>
        </div>
        {plant && (
          <button
            type="button"
            onClick={() => downloadText("inspection-log.csv", exportLog(plant))}
            className="qg-btn-quiet inline-flex items-center gap-2 px-4 py-2 text-sm"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            Download all records
          </button>
        )}
      </div>

      {plant && isBuiltIn(plant.factory.id) && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-line bg-wash px-4 py-3 text-sm">
          <p>
            You are adding to the example plant <strong>{plant.factory.name}</strong>. For real records, add your own plant first.
          </p>
          <AddPlantDialog className="qg-btn-primary px-4 py-2 text-sm" />
        </div>
      )}
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}
      <div role="status">
        {imported && !wasUndone && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-ok-line bg-ok-wash p-4 text-sm">
            <p>
              <strong>{countRows(imported.added)} added.</strong>{" "}
              {imported.skipped > 0 && `${countRows(imported.skipped)} skipped. `}The dashboard already includes them.
            </p>
            <Link href="/#dashboard" className="qg-btn-signal px-4 py-2 text-sm">
              See the dashboard
            </Link>
          </div>
        )}
      </div>

      <section aria-label="Choose a file" className="qg-panel grid gap-6 p-5 lg:grid-cols-2">
        <div>
          <label htmlFor="sheet-kind" className="text-sm font-semibold">
            What is in the sheet?
          </label>
          <select
            id="sheet-kind"
            value={kind}
            onChange={(e) => changeKind(e.target.value as SheetKind)}
            className="qg-input mt-1.5 w-full px-3 py-2.5 text-sm"
          >
            {KINDS.map((k) => (
              <option key={k} value={k}>
                {SHEETS[k].label}
              </option>
            ))}
          </select>
          <p className="mt-2 text-sm text-muted">{SHEETS[kind].description}</p>
          {kind === "log" && plant && (
            <p className="mt-4 text-sm">
              No sheet at hand?{" "}
              <button
                type="button"
                onClick={() =>
                  void open(new File([sampleLog(plant, today())], "sample-inspection-log.csv", { type: "text/csv" }))
                }
                className="cursor-pointer font-medium text-link hover:underline"
              >
                Try a sample
              </button>{" "}
              or{" "}
              <button
                type="button"
                onClick={() => downloadText("sample-inspection-log.csv", sampleLog(plant, today()))}
                className="cursor-pointer font-medium text-link hover:underline"
              >
                download it
              </button>{" "}
              to see the format.
            </p>
          )}
        </div>
        <label className="flex cursor-pointer flex-col items-center justify-center rounded-md border-2 border-dashed border-line-strong px-4 py-8 text-center transition-colors focus-within:border-link hover:border-ink hover:bg-surface">
          <Upload className="h-7 w-7 text-link" aria-hidden="true" />
          <span className="mt-2 max-w-full truncate text-base font-semibold">{file?.name ?? "Choose your file"}</span>
          <span className="mt-0.5 text-xs text-muted">Excel (.xlsx) or CSV, up to 10 MB</span>
          <input
            type="file"
            accept=".csv,.xlsx"
            className="sr-only"
            onChange={(e) => {
              const chosen = e.target.files?.[0];
              if (chosen) void open(chosen);
              e.target.value = "";
            }}
          />
        </label>
      </section>

      {file && preview && (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <section aria-labelledby="columns-heading" className="qg-panel p-5">
            <h2 id="columns-heading" className="qg-display text-xl">
              Check the columns
            </h2>
            <p className="mt-1 text-sm text-muted">Change any that were matched wrongly.</p>
            <ul className="mt-3 divide-y divide-line">
              {SHEETS[kind].fields.map((field) => (
                <li key={field.id} className="grid grid-cols-2 items-center gap-3 py-2">
                  <label htmlFor={`column-${field.id}`} className="text-sm font-medium">
                    {field.label}
                    {field.required && <span className="block text-xs font-normal text-muted">Needed</span>}
                  </label>
                  <select
                    id={`column-${field.id}`}
                    value={mapping[field.id] ?? ""}
                    onChange={(e) => setMapping({ ...mapping, [field.id]: e.target.value })}
                    className={`qg-input w-full px-2.5 py-1.5 text-sm ${mapping[field.id] ? "" : "text-muted"}`}
                  >
                    <option value="">Not in my sheet</option>
                    {file.columns.map((column) => (
                      <option key={column} value={column}>
                        {column}
                      </option>
                    ))}
                  </select>
                </li>
              ))}
            </ul>
            {readings.length > 0 && (
              <fieldset className="mt-4 border-t border-line pt-4">
                <legend className="float-left text-sm font-semibold">Measurements to compare</legend>
                <p className="clear-left text-sm text-muted">
                  Such as speed or temperature. The app checks whether they differ between good and bad parts.
                </p>
                <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
                  {readings.map((column) => (
                    <label key={column} className="flex items-center gap-2 py-1.5 text-sm">
                      <input
                        type="checkbox"
                        checked={!ignored.includes(column)}
                        onChange={(e) =>
                          setIgnored(e.target.checked ? ignored.filter((name) => name !== column) : [...ignored, column])
                        }
                        className="h-4 w-4"
                      />
                      {column}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </section>

          <section aria-labelledby="rows-heading" className="qg-panel p-5">
            {unknown.length > 0 && <ResultWords unknown={unknown} words={words} onChange={setWords} />}
            <h2 id="rows-heading" className="qg-display text-xl">
              {countRows(preview.added)} ready to add
            </h2>
            {isWaiting ? (
              <p className="mt-1 text-sm text-muted">Answer the question above first.</p>
            ) : preview.issues.length === 0 ? (
              <p className="mt-1 text-sm text-muted">Every row passed the checks.</p>
            ) : (
              <>
                <p className="mt-1 text-sm text-muted">{countRows(preview.issues.length)} will be skipped:</p>
                <ul className="mt-3 max-h-64 divide-y divide-line overflow-y-auto border-y border-line text-sm" tabIndex={0} aria-label="Skipped rows">
                  {preview.issues.slice(0, MAX_ISSUES_SHOWN).map((issue) => (
                    <li key={issue.row} className="flex gap-3 py-2">
                      <span className="font-data w-16 shrink-0 font-semibold">Row {issue.row}</span>
                      <span className={issue.isDuplicate ? "text-muted" : "text-fault"}>{issue.message}</span>
                    </li>
                  ))}
                  {preview.issues.length > MAX_ISSUES_SHOWN && (
                    <li className="py-2 text-muted">And {preview.issues.length - MAX_ISSUES_SHOWN} more.</li>
                  )}
                </ul>
              </>
            )}
            {preview.split > 0 && (
              <p className="mt-3 rounded-md border border-line bg-wash p-3 text-sm">
                {preview.split} {preview.split === 1 ? "batch" : "batches"} came from more than one machine, lot, supplier or
                shift. Each share is kept apart, so no machine is blamed for another one&apos;s parts.
              </p>
            )}
            <button
              type="button"
              onClick={() => void confirm()}
              disabled={preview.added === 0 || isImporting}
              className="qg-btn-signal mt-5 px-5 py-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
            >
              Add {countRows(preview.added)}
            </button>
          </section>
        </div>
      )}
    </div>
  );
}

/** More different words than this means that the wrong column was chosen. */
const MAX_WORDS = 8;

interface ResultWordsProps {
  unknown: ReturnType<typeof unknownResults>;
  words: Record<string, boolean>;
  onChange: (words: Record<string, boolean>) => void;
}

/** Factories have their own words for good and bad. The app asks instead of guessing. */
function ResultWords({ unknown, words, onChange }: ResultWordsProps) {
  if (unknown.length > MAX_WORDS) {
    return (
      <p className="mb-5 rounded-md border border-warn-line bg-warn-wash p-3 text-sm text-warn">
        The result column has {unknown.length} different values that are neither pass nor fail. Is it the right column?
      </p>
    );
  }
  return (
    <div className="mb-5 rounded-md border border-warn-line bg-warn-wash p-4">
      <h2 className="font-semibold">What do these results mean?</h2>
      <ul className="mt-2 space-y-2">
        {unknown.map(({ word, text, count }) => (
          <li key={word} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span>
              “{text}” in {countRows(count)}
            </span>
            <span role="group" aria-label={`Meaning of ${text}`} className="flex gap-2">
              {[false, true].map((isBad) => (
                <button
                  key={String(isBad)}
                  type="button"
                  aria-pressed={words[word] === isBad}
                  onClick={() => onChange({ ...words, [word]: isBad })}
                  className={`px-3 py-1.5 text-sm ${words[word] === isBad ? "qg-btn-primary" : "qg-btn-quiet"}`}
                >
                  {isBad ? "Bad part" : "Good part"}
                </button>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Only sheets with inspections can hold measurements of parts. */
const readingsIn = ({ columns, rows }: SheetFile, kind: SheetKind, mapping: Mapping): string[] =>
  kind === "log" || kind === "inspections" ? findReadings(columns, rows, mapping) : [];

const tryImport = (
  plant: Plant,
  kind: SheetKind,
  mapping: Mapping,
  file: SheetFile,
  words: Record<string, boolean>,
  ignored: string[]
): ImportResult =>
  importRows(plant, {
    kind,
    mapping,
    rows: file.rows,
    today: today(),
    newId,
    words,
    readings: readingsIn(file, kind, mapping).filter((column) => !ignored.includes(column)),
  });

const countRows = (n: number) => `${n.toLocaleString("en-IN")} ${n === 1 ? "row" : "rows"}`;
