"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

interface TablePaginationProps {
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (nextPage: number) => void;
  itemLabel?: string;
}

/**
 * Reusable table pagination bar styled cleanly for all database feature modules.
 */
export function TablePagination({
  page,
  pageSize,
  total,
  onPageChange,
  itemLabel = "records",
}: TablePaginationProps) {
  if (total <= 0) return null;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const safePage = Math.min(Math.max(1, page), totalPages);
  const start = (safePage - 1) * pageSize + 1;
  const end = Math.min(total, safePage * pageSize);

  return (
    <div className="px-4 py-3 border-t border-[#E8E3DF] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#78838A]">
      <span className="font-mono-tech">
        Showing {start}–{end} of {total} {itemLabel} · Page {safePage} of {totalPages}
      </span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#E8E3DF] text-[#29343A] hover:bg-[#FFF4EF] disabled:opacity-40 cursor-pointer"
        >
          <ChevronLeft className="w-3.5 h-3.5" /> Prev
        </button>
        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#E8E3DF] text-[#29343A] hover:bg-[#FFF4EF] disabled:opacity-40 cursor-pointer"
        >
          Next <ChevronRight className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
