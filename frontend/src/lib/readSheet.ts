import { parseCsv } from "@/engine/csv";
import type { SheetRow } from "@/engine/importer";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_ROWS = 20_000;

export interface SheetFile {
  columns: string[];
  rows: SheetRow[];
}

/** Reads the first sheet of a CSV or Excel file. The file never leaves this device. */
export async function readSheet(file: File): Promise<SheetFile> {
  if (file.size > MAX_BYTES) throw new Error("This file is larger than 10 MB. Split it into smaller files.");
  const table = await readTable(file);
  const [header, ...body] = table;
  const columns = (header ?? []).map((name) => name.trim());
  if (body.length === 0) throw new Error("This file has no rows under its headings.");
  if (body.length > MAX_ROWS) throw new Error(`This file has more than ${MAX_ROWS.toLocaleString("en-IN")} rows. Split it into smaller files.`);

  const named = columns.filter(Boolean);
  const repeated = named.find((name, i) => named.indexOf(name) !== i);
  if (repeated) throw new Error(`Two columns are called "${repeated}". Rename one of them.`);
  return {
    columns: named,
    rows: body.map((cells) =>
      Object.fromEntries(columns.flatMap((name, i) => (name ? [[name, cells[i] ?? ""]] : [])))
    ),
  };
}

async function readTable(file: File): Promise<string[][]> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || name.endsWith(".txt")) return parseCsv(await file.text());
  if (!name.endsWith(".xlsx")) throw new Error("Use an Excel (.xlsx) or CSV file. Older .xls files need to be saved as .xlsx first.");
  try {
    // Loaded only when someone opens an Excel file.
    const { readSheet: readExcel } = await import("read-excel-file/browser");
    return (await readExcel(file)).map((row) => row.map(cellText));
  } catch {
    throw new Error("This Excel file could not be read. Save it again as .xlsx or CSV and retry.");
  }
}

function cellText(cell: unknown): string {
  if (cell === null || cell === undefined) return "";
  // Excel dates carry no time zone and arrive as midnight UTC.
  if (cell instanceof Date) return cell.toISOString().slice(0, 10);
  return String(cell);
}
