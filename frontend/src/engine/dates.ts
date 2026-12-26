import type { Plant } from "./types";

const DAY_MS = 86_400_000;
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;

export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export const today = () => toIsoDate(new Date());

export const addDays = (isoDate: string, days: number): string =>
  new Date(Date.parse(isoDate) + days * DAY_MS).toISOString().slice(0, 10);

/** "2026-12-04" becomes "4 Dec". Records of more than a year ago also get their year. */
export const shortDate = (isoDate: string): string =>
  new Date(`${isoDate}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    ...(daysBetween(isoDate, today()) > 365 && { year: "numeric" }),
  });

/** "4 Dec 2026". Text that is not a date, such as "Not recorded", stays as it is. */
export const displayDate = (text: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? new Date(`${text}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
    : text;

/** "2026-12-04" becomes "4 December 2026". */
export const longDate = (isoDate: string): string =>
  new Date(`${isoDate}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

/** Reads 2026-12-04, 20261204, 04/12/2026, 4-12-26 and 4 Dec 2026. Day before month, as written in India. */
export function parseDate(text: string): string | undefined {
  const trimmed = text.trim();
  const iso = trimmed.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:$|[T ])/);
  const compact = trimmed.match(/^((?:19|20)\d{2})(\d{2})(\d{2})$/);
  const local = trimmed.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})$/);
  const named = trimmed.match(/^(\d{1,2})[- ]([A-Za-z]{3})[a-z]*[- ,]+(\d{4})$/);
  let parts: [number, number, number] | undefined;
  if (iso) parts = [Number(iso[1]), Number(iso[2]), Number(iso[3])];
  else if (compact) parts = [Number(compact[1]), Number(compact[2]), Number(compact[3])];
  else if (local) parts = [Number(local[3]) + (local[3].length === 2 ? 2000 : 0), Number(local[2]), Number(local[1])];
  else if (named) {
    const month = "janfebmaraprmayjunjulaugsepoctnovdec".indexOf(named[2].toLowerCase()) / 3 + 1;
    parts = [Number(named[3]), month, Number(named[1])];
  }
  if (!parts) return undefined;
  const [year, month, day] = parts;
  const date = new Date(Date.UTC(year, month - 1, day));
  const isReal = date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
  return isReal ? date.toISOString().slice(0, 10) : undefined;
}

export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

/** Moves every date found anywhere in a record by whole days. */
export const moveDates = <T>(record: T, days: number): T =>
  JSON.parse(JSON.stringify(record).replace(ISO_DATE, (date) => addDays(date, days)));

/** Moves a demo plant's dates so that its last inspection was yesterday. */
export function moveToPresent(plant: Plant, now: string): Plant {
  const latest = plant.inspections.reduce((max, i) => (i.inspection_date > max ? i.inspection_date : max), "");
  return latest ? moveDates(plant, daysBetween(latest, addDays(now, -1))) : plant;
}
