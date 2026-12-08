"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { GitFork, History, Layers, LayoutDashboard } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface BatchRow {
  id: string;
  batch_code: string;
  product_category: string;
  product_name: string;
  production_date: string;
  shift: string;
  quantity_produced: number;
  unit_cost_usd?: number;
  dispatch_status: string;
  investigation_status: string;
  material_lot_code: string;
  supplier_name: string;
  machine_code: string;
  machine_name: string;
}

type BatchView = "hub" | "overview" | "batches" | "history";
const PAGE_SIZE = 8;

function ProductionBatchesContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const viewMode: BatchView =
    rawView === "overview" || rawView === "batches" || rawView === "history" ? rawView : "hub";

  const { factoryId, activeFactory, refreshTick, triggerRefresh } = useFactory();
  const [rows, setRows] = useState<BatchRow[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [dispatchFilter, setDispatchFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"date" | "code" | "qty">("date");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<BatchRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ctx = await apiFetch<{ batches: BatchRow[] }>(
        `/api/factory/${encodeURIComponent(factoryId)}/context`
      );
      setRows(ctx.batches);
      setSelected((prev) => (prev ? ctx.batches.find((b) => b.id === prev.id) || null : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load production batches.");
    } finally {
      setLoading(false);
    }
  }, [factoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [factoryId, search, statusFilter, dispatchFilter, sortBy, viewMode]);

  const updateBatchStatus = async (batchId: string, nextStatus: string) => {
    setUpdating(true);
    try {
      await apiFetch(`/api/batches/${batchId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factory_id: factoryId, investigation_status: nextStatus }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update batch disposition.");
    } finally {
      setUpdating(false);
    }
  };

  const clearedCount = rows.filter((b) => b.investigation_status === "cleared_after_inspection").length;
  const flaggedCount = rows.filter((b) =>
    ["under_investigation", "verified_defect", "needs_inspection", "potentially_affected"].includes(
      b.investigation_status
    )
  ).length;

  // Step 1: Feature Hub first
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Production"
        title="Production"
        description={`Select a production module for ${activeFactory?.name ?? "selected plant"} to review batch metrics, QC holds, or production lineage.`}
        summaryBadge={`${rows.length} batches`}
        footerNote={
          <Link href="/impact" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#9E4F36]" /> Affected Batch Impact
          </Link>
        }
        options={[
          {
            id: "overview",
            title: "Production Overview",
            description: "Summary counts of cleared vs held batches and total production output.",
            href: "/batches?view=overview",
            meta: `${rows.length} batches`,
            icon: LayoutDashboard,
          },
          {
            id: "batches",
            title: "Production Batches",
            description: "Search, filter, sort, and update live QC disposition across production runs.",
            href: "/batches?view=batches",
            meta: `${flaggedCount} flagged`,
            icon: Layers,
          },
          {
            id: "history",
            title: "Batch History",
            description: "Chronological production run history, shift schedules, and dispatch states.",
            href: "/batches?view=history",
            meta: "Timeline ledger",
            icon: History,
          },
          {
            id: "lineage",
            title: "Production Lineage",
            description: "Interactive graph connecting suppliers, lots, CNC centers, and downstream batches.",
            href: "/graph",
            meta: "Interactive Graph",
            icon: GitFork,
          },
        ]}
      />
    );
  }

  if (viewMode === "overview") {
    const totalUnits = rows.reduce((acc, b) => acc + b.quantity_produced, 0);
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Production"
          sectionHref="/batches"
          currentLabel="Production Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Production Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Batch disposition and produced unit summary at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/batches?view=batches" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Production Batches →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Batches</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">{rows.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Cleared Batches</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#2E6F56]">{clearedCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Flagged / Review</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">{flaggedCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Units</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">
              {totalUnits.toLocaleString()}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const dispatchOptions = Array.from(new Set(rows.map((r) => r.dispatch_status))).sort();

  const filtered = rows
    .filter((b) => (statusFilter === "all" ? true : b.investigation_status === statusFilter))
    .filter((b) => (dispatchFilter === "all" ? true : b.dispatch_status === dispatchFilter))
    .filter(
      (b) =>
        !search.trim() ||
        b.batch_code.toLowerCase().includes(search.toLowerCase()) ||
        b.product_name.toLowerCase().includes(search.toLowerCase()) ||
        b.material_lot_code.toLowerCase().includes(search.toLowerCase()) ||
        b.machine_code.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === "date") return b.production_date.localeCompare(a.production_date);
      if (sortBy === "qty") return b.quantity_produced - a.quantity_produced;
      return a.batch_code.localeCompare(b.batch_code);
    });

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewTitle = viewMode === "history" ? "Batch History" : "Production Batches";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Production"
            sectionHref="/batches"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "history"
            ? `Chronological batch run timeline, dispatch releases, and historical QC holds at ${
                activeFactory?.name ?? "plant"
              }.`
            : `Active production batches, material lot consumption, dispatch status, and QC holds at ${
                activeFactory?.name ?? "plant"
              }.`
        }
        recordCountLabel={`${filtered.length} batches`}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search batch code, product, lot, or machine..."
        hasActiveFilters={Boolean(search || statusFilter !== "all" || dispatchFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setStatusFilter("all");
          setDispatchFilter("all");
        }}
        primaryAction={
          <Link href="/impact" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#9E4F36]" /> Affected Batch Impact
          </Link>
        }
        filters={
          <>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by QC status"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All QC Statuses</option>
              <option value="under_investigation">Under Investigation</option>
              <option value="verified_defect">Verified Defect</option>
              <option value="needs_inspection">Needs Inspection</option>
              <option value="potentially_affected">Potentially Affected</option>
              <option value="cleared_after_inspection">Cleared</option>
            </select>
            <select
              value={dispatchFilter}
              onChange={(e) => setDispatchFilter(e.target.value)}
              aria-label="Filter by dispatch status"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Dispatch States</option>
              {dispatchOptions.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </>
        }
        sortControl={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "date" | "code" | "qty")}
            aria-label="Sort batches"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="date">Sort: Production Date (Newest)</option>
            <option value="qty">Sort: Units Produced</option>
            <option value="code">Sort: Batch Code (A → Z)</option>
          </select>
        }
        error={error}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">Batch</th>
                <th className="py-3 px-4 font-semibold">Product</th>
                <th className="py-3 px-4 font-semibold">Lot &amp; Machine</th>
                <th className="py-3 px-4 font-semibold">Units</th>
                <th className="py-3 px-4 font-semibold">Dispatch</th>
                <th className="py-3 px-4 font-semibold">QC Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3DF]">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#556068]">
                    Loading production batches...
                  </td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#556068]">
                    No production batches match your filters.
                  </td>
                </tr>
              ) : (
                paged.map((b) => (
                  <tr
                    key={b.id}
                    tabIndex={0}
                    aria-selected={selected?.id === b.id}
                    onClick={() => setSelected(b)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(b);
                      }
                    }}
                    className={`qg-table-row cursor-pointer ${selected?.id === b.id ? "qg-table-row-selected" : ""}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-mono-tech font-semibold text-[#29343A]">{b.batch_code}</div>
                      <div className="text-[11px] font-mono-tech text-[#556068]">{b.production_date}</div>
                    </td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#29343A]">{b.product_name}</div>
                      <div className="text-[11px] text-[#556068]">{b.product_category}</div>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[11px] text-[#29343A]">
                      <div>{b.material_lot_code}</div>
                      <div className="text-[#556068]">
                        {b.machine_code} · {b.shift}
                      </div>
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">{b.quantity_produced}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge value={b.dispatch_status} />
                    </td>
                    <td className="py-2.5 px-4">
                      <StatusBadge value={b.investigation_status} />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(b);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#E8E3DF] bg-white hover:bg-[#FFE5D9] text-[#29343A] cursor-pointer"
                      >
                        View Details
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={setPage}
          itemLabel="batches"
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.batch_code || "Batch"}
        subtitle={selected ? `${selected.product_name} · ${selected.production_date}` : undefined}
        badge={selected && <StatusBadge value={selected.investigation_status} />}
        footer={
          selected && (
            <>
              <Link href="/inspections?view=records" className="qg-btn-peach px-3.5 py-1.5 text-xs">
                Inspect Records
              </Link>
              <Link href="/intelligence?tab=blast" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                Trace Blast Radius
              </Link>
            </>
          )
        }
      >
        {selected && (
          <>
            <DetailSection title="Basic Information">
              <DetailRow label="Batch Code" value={selected.batch_code} />
              <DetailRow label="Product" value={selected.product_name} />
              <DetailRow label="Category" value={selected.product_category} />
              <DetailRow label="Quantity Produced" value={`${selected.quantity_produced} units`} />
              {selected.unit_cost_usd !== undefined && (
                <DetailRow label="Unit Cost" value={`$${selected.unit_cost_usd.toFixed(2)}`} />
              )}
            </DetailSection>
            <DetailSection title="Production Details">
              <DetailRow label="Material Lot" value={selected.material_lot_code} />
              <DetailRow label="Supplier" value={selected.supplier_name} />
              <DetailRow label="Machine" value={`${selected.machine_code} (${selected.machine_name})`} />
              <DetailRow label="Shift & Date" value={`${selected.shift} · ${selected.production_date}`} />
              <DetailRow label="Dispatch Status" value={<StatusBadge value={selected.dispatch_status} />} />
            </DetailSection>
            <DetailSection title="Update QC Disposition">
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { val: "needs_inspection", label: "Needs inspection" },
                  { val: "under_investigation", label: "Under investigation" },
                  { val: "verified_defect", label: "Verified defect (Quarantine shipment)" },
                  { val: "cleared_after_inspection", label: "Cleared after inspection" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={updating || selected.investigation_status === opt.val}
                    onClick={() => void updateBatchStatus(selected.id, opt.val)}
                    className={`text-left px-3 py-2 text-xs rounded-md border transition-colors cursor-pointer ${
                      selected.investigation_status === opt.val
                        ? "bg-[#FFE5D9] border-[#E9A184] text-[#29343A] font-semibold"
                        : "bg-white hover:bg-[#FFF4EF] border-[#E8E3DF] text-[#29343A]"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </DetailSection>
          </>
        )}
      </RecordDetailDrawer>
    </>
  );
}

export default function ProductionBatchesPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading production batches...</div>}>
      <ProductionBatchesContent />
    </Suspense>
  );
}
