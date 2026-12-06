"use client";

import React from "react";
import { Search } from "lucide-react";

interface DataModuleLayoutProps {
  breadcrumb?: React.ReactNode;
  title: string;
  description: string;
  recordCountLabel: string;
  primaryAction?: React.ReactNode;
  secondaryAction?: React.ReactNode;
  searchValue?: string;
  onSearchChange?: (val: string) => void;
  searchPlaceholder?: string;
  filters?: React.ReactNode;
  sortControl?: React.ReactNode;
  onResetFilters?: () => void;
  hasActiveFilters?: boolean;
  error?: string | null;
  children: React.ReactNode;
}

/**
 * Standardized database management layout shared across Plant, Supplier, Material,
 * Machine, Production Batch, Inspection, and Corrective Action modules.
 */
export function DataModuleLayout({
  breadcrumb,
  title,
  description,
  recordCountLabel,
  primaryAction,
  secondaryAction,
  searchValue,
  onSearchChange,
  searchPlaceholder = "Search records...",
  filters,
  sortControl,
  onResetFilters,
  hasActiveFilters = false,
  error,
  children,
}: DataModuleLayoutProps) {
  return (
    <div className="space-y-4">
      {breadcrumb}

      {/* Top Module Header */}
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">{title}</h1>
            <span className="px-2.5 py-0.5 text-[11px] font-mono-tech font-medium rounded-full bg-[#FFE5D9] text-[#29343A] border border-[#E9A184]">
              {recordCountLabel}
            </span>
          </div>
          <p className="text-xs text-[#556068] mt-1">{description}</p>
        </div>

        {(primaryAction || secondaryAction) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {secondaryAction}
            {primaryAction}
          </div>
        )}
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#E6BDB9] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {/* Search, Filters, Sorting & Data Table Card */}
      <section className="qg-panel overflow-hidden">
        {(onSearchChange || filters || sortControl) && (
          <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              {onSearchChange && (
                <div className="relative flex-1 min-w-[210px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-[#556068] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchValue ?? ""}
                    onChange={(e) => onSearchChange(e.target.value)}
                    placeholder={searchPlaceholder}
                    aria-label={searchPlaceholder}
                    className="qg-input text-xs pl-8 pr-3 py-1.5 w-full"
                  />
                </div>
              )}
              {filters}
              {hasActiveFilters && onResetFilters && (
                <button
                  type="button"
                  onClick={onResetFilters}
                  className="px-2.5 py-1.5 text-xs font-medium text-[#9E4F36] hover:bg-[#FFF4EF] rounded transition-colors cursor-pointer"
                >
                  Clear Filters
                </button>
              )}
            </div>
            {sortControl && <div className="flex items-center gap-2 shrink-0">{sortControl}</div>}
          </div>
        )}

        {children}
      </section>
    </div>
  );
}
