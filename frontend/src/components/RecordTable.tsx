"use client";

import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Search } from "lucide-react";
import { RecordDetailDrawer } from "./RecordDetailDrawer";
import { TablePagination } from "./TablePagination";

const PAGE_SIZE = 10;

type Value = string | number;

export interface Column<Row> {
  id: string;
  label: string;
  /** Used for sorting and searching, and shown when there is no `cell`. */
  value: (row: Row) => Value;
  cell?: (row: Row) => ReactNode;
}

export interface Filter<Row> {
  id: string;
  /** Names the choice that shows everything, such as "All machines". */
  allLabel: string;
  value: (row: Row) => string;
  /** Turns a stored value into words. */
  label?: (value: string) => string;
}

interface Details {
  title: string;
  subtitle?: string;
  badge?: ReactNode;
  content: ReactNode;
  footer?: ReactNode;
}

interface RecordTableProps<Row> {
  title: string;
  description: string;
  /** One and many, such as ["batch", "batches"]. */
  noun: [string, string];
  /** Null while loading. */
  rows: Row[] | null;
  error?: string | null;
  rowId: (row: Row) => string;
  /** The first column names the row and opens its details. */
  columns: Column<Row>[];
  filters?: Filter<Row>[];
  sort: { column: string; descending?: boolean };
  /** What to do when there are no records at all. */
  emptyText: string;
  actions?: ReactNode;
  details: (row: Row, close: () => void) => Details;
}

/** One list for every kind of record: search, filter, sort by any column, and open a row. */
export function RecordTable<Row>({
  title,
  description,
  noun,
  rows,
  error,
  rowId,
  columns,
  filters = [],
  sort: initialSort,
  emptyText,
  actions,
  details,
}: RecordTableProps<Row>) {
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<Record<string, string>>({});
  const [sort, setSort] = useState({ column: initialSort.column, descending: initialSort.descending ?? false });
  const [page, setPage] = useState(1);
  const [openId, setOpenId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const sorted = columns.find((c) => c.id === sort.column) ?? columns[0];
    const direction = sort.descending ? -1 : 1;
    return (rows ?? [])
      .filter((row) => filters.every((f) => !chosen[f.id] || f.value(row) === chosen[f.id]))
      .filter((row) => !needle || columns.some((c) => String(c.value(row)).toLowerCase().includes(needle)))
      .sort((a, b) => compare(sorted.value(a), sorted.value(b)) * direction);
  }, [rows, columns, filters, chosen, search, sort]);

  // Filtering can leave fewer pages than the current one.
  const lastPage = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const shownPage = Math.min(page, lastPage);
  const paged = visible.slice((shownPage - 1) * PAGE_SIZE, shownPage * PAGE_SIZE);

  // Looked up by id, so the open row shows changes at once.
  const openRow = rows?.find((row) => rowId(row) === openId);
  const close = () => setOpenId(null);
  const open = openRow && details(openRow, close);

  const isFiltered = search !== "" || Object.values(chosen).some(Boolean);
  const sortBy = (column: string) =>
    setSort((current) => ({ column, descending: current.column === column ? !current.descending : false }));

  return (
    <div className="space-y-4">
      <div className="qg-page-header flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1>{title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">{description}</p>
        </div>
        {actions && <div className="flex flex-wrap gap-3">{actions}</div>}
      </div>
      {error && (
        <p role="alert" className="rounded-md border border-fault-line bg-fault-wash p-4 text-sm text-fault">
          {error}
        </p>
      )}

      <section aria-label={title} className="qg-panel overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3">
          <div className="relative min-w-52 max-w-sm flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${noun[1]}`}
              aria-label={`Search ${noun[1]}`}
              className="qg-input w-full py-2 pl-9 pr-3 text-sm"
            />
          </div>
          {filters.map((filter) => (
            <select
              key={filter.id}
              value={chosen[filter.id] ?? ""}
              onChange={(e) => setChosen({ ...chosen, [filter.id]: e.target.value })}
              aria-label={filter.allLabel}
              className="qg-input max-w-52 px-3 py-2 text-sm"
            >
              <option value="">{filter.allLabel}</option>
              {[...new Set((rows ?? []).map(filter.value))].sort().map((value) => (
                <option key={value} value={value}>
                  {filter.label?.(value) ?? value}
                </option>
              ))}
            </select>
          ))}
          <p role="status" className="ml-auto text-sm text-muted">
            {rows && `${visible.length.toLocaleString("en-IN")} ${visible.length === 1 ? noun[0] : noun[1]}`}
          </p>
        </div>

        {paged.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-muted">
            {!rows ? !error && "Loading" : isFiltered ? `No ${noun[1]} match. ` : emptyText}
            {rows && isFiltered && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setChosen({});
                }}
                className="cursor-pointer font-medium text-link hover:underline"
              >
                Show all
              </button>
            )}
          </p>
        ) : (
          <div className="overflow-x-auto" tabIndex={0} role="group" aria-label={`Table of ${noun[1]}`}>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="qg-table-head">
                  {columns.map((column) => {
                    const isSorted = sort.column === column.id;
                    const Arrow = sort.descending ? ArrowDown : ArrowUp;
                    return (
                      <th
                        key={column.id}
                        scope="col"
                        aria-sort={isSorted ? (sort.descending ? "descending" : "ascending") : undefined}
                        className="whitespace-nowrap px-2 py-1.5"
                      >
                        <button
                          type="button"
                          onClick={() => sortBy(column.id)}
                          className="inline-flex cursor-pointer items-center gap-1 rounded px-2 py-1.5 font-semibold hover:bg-wash"
                        >
                          {column.label}
                          <Arrow className={`h-3.5 w-3.5 ${isSorted ? "text-link" : "opacity-0"}`} aria-hidden="true" />
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {paged.map((row) => (
                  // The whole row is a mouse target. Keyboards and screen readers use the button in it.
                  <tr key={rowId(row)} onClick={() => setOpenId(rowId(row))} className="qg-table-row cursor-pointer">
                    {columns.map((column, i) => {
                      const content = column.cell?.(row) ?? column.value(row);
                      return (
                        <td key={column.id} className="px-4 py-3">
                          {i === 0 ? (
                            <button type="button" className="cursor-pointer text-left font-semibold text-link hover:underline">
                              {content}
                            </button>
                          ) : (
                            content
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <TablePagination page={shownPage} pageSize={PAGE_SIZE} total={visible.length} onPageChange={setPage} itemLabel={noun[1]} />
      </section>

      <RecordDetailDrawer
        open={open !== undefined}
        onClose={close}
        title={open?.title ?? ""}
        subtitle={open?.subtitle}
        badge={open?.badge}
        footer={open?.footer}
      >
        {open?.content}
      </RecordDetailDrawer>
    </div>
  );
}

const compare = (a: Value, b: Value) =>
  typeof a === "number" && typeof b === "number" ? a - b : String(a).localeCompare(String(b), "en", { numeric: true });
