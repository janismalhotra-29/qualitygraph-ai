"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { LayoutDashboard, Package, Radar, Route } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface MaterialLotRow {
  id: string;
  lot_code: string;
  material_type?: string;
  grade: string;
  quantity_kg?: number;
  certificate_status?: string;
  supplier_name: string;
  received_date: string;
  batchCodes: string[];
}

type MaterialView = "hub" | "overview" | "database" | "traceability" | "risk";
const PAGE_SIZE = 8;

function MaterialLotsContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const viewMode: MaterialView =
    rawView === "overview" || rawView === "database" || rawView === "traceability" || rawView === "risk"
      ? rawView
      : "hub";

  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [rows, setRows] = useState<MaterialLotRow[]>([]);
  const [search, setSearch] = useState("");
  const [certFilter, setCertFilter] = useState("all");
  const [supplierFilter, setSupplierFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"received" | "lot">("received");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<MaterialLotRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const ctx = await apiFetch<{
        material_lots: Array<{
          id: string;
          lot_code: string;
          material_type?: string;
          grade: string;
          quantity_kg?: number;
          certificate_status?: string;
          supplier_name: string;
          received_date: string;
        }>;
        batches: Array<{ batch_code: string; material_lot_id: string }>;
      }>(`/api/factory/${encodeURIComponent(factoryId)}/context`);

      setRows(
        ctx.material_lots.map((l) => ({
          ...l,
          batchCodes: ctx.batches.filter((b) => b.material_lot_id === l.id).map((b) => b.batch_code),
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load material lots.");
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
  }, [factoryId, search, certFilter, supplierFilter, sortBy, viewMode]);

  const pendingLots = rows.filter((l) => (l.certificate_status || "Verified") !== "Verified");

  // Step 1: Feature Hub first (NO table shown until user selects a dataset)
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Materials"
        title="Materials"
        description={`Select a materials workspace for ${activeFactory?.name ?? "selected plant"} to view COA metrics, lot database, or batch consumption trace.`}
        summaryBadge={`${rows.length} material lots`}
        footerNote={
          <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Package className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Material Lots
          </Link>
        }
        options={[
          {
            id: "overview",
            title: "Material Lot Overview",
            description: "Summary of active alloy inventory weights, verified COA certificates, and stock status.",
            href: "/materials?view=overview",
            meta: `${rows.length} lots`,
            icon: LayoutDashboard,
          },
          {
            id: "database",
            title: "Material Lot Database",
            description: "Search, filter, sort, and inspect all incoming alloy lots, stock weights, and COA status.",
            href: "/materials?view=database",
            meta: `${rows.length} records`,
            icon: Package,
          },
          {
            id: "traceability",
            title: "Material Traceability",
            description: "Trace material lots directly from upstream supplier delivery into downstream production batches.",
            href: "/materials?view=traceability",
            meta: "Lot → Batch",
            icon: Route,
          },
          {
            id: "risk",
            title: "Material Risk Analysis",
            description: "Review lots flagged for re-assay or elevated downstream defect exposure.",
            href: "/materials?view=risk",
            meta: `${pendingLots.length} pending re-assay`,
            icon: Radar,
          },
        ]}
      />
    );
  }

  if (viewMode === "overview") {
    const totalKg = rows.reduce((acc, l) => acc + (l.quantity_kg ?? 0), 0);
    const verifiedCount = rows.length - pendingLots.length;
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Materials"
          sectionHref="/materials"
          currentLabel="Material Lot Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Material Lot Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Raw-material alloy stock and certificate verification summary at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/materials?view=database" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Material Lot Database →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Material Lots</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">{rows.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Verified COA</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#2E6F56]">{verifiedCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Pending Re-assay</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">{pendingLots.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Recorded Inventory</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">
              {totalKg > 0 ? `${totalKg.toLocaleString()} kg` : "—"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const supplierOptions = Array.from(new Set(rows.map((r) => r.supplier_name))).sort();
  const baseRows = viewMode === "risk" ? (pendingLots.length > 0 ? pendingLots : rows) : rows;

  const filtered = baseRows
    .filter((l) => (certFilter === "all" ? true : (l.certificate_status || "Verified") === certFilter))
    .filter((l) => (supplierFilter === "all" ? true : l.supplier_name === supplierFilter))
    .filter(
      (l) =>
        !search.trim() ||
        l.lot_code.toLowerCase().includes(search.toLowerCase()) ||
        l.grade.toLowerCase().includes(search.toLowerCase()) ||
        l.supplier_name.toLowerCase().includes(search.toLowerCase()) ||
        l.batchCodes.some((bc) => bc.toLowerCase().includes(search.toLowerCase()))
    )
    .sort((a, b) =>
      sortBy === "received"
        ? b.received_date.localeCompare(a.received_date)
        : a.lot_code.localeCompare(b.lot_code)
    );

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewTitle =
    viewMode === "traceability"
      ? "Material Traceability"
      : viewMode === "risk"
      ? "Material Risk Analysis"
      : "Material Lot Database";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Materials"
            sectionHref="/materials"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "traceability"
            ? `Lot-to-supplier provenance and downstream consuming production batches at ${activeFactory?.name ?? "plant"}.`
            : viewMode === "risk"
            ? `Material lots prioritized for certificate review or downstream containment at ${activeFactory?.name ?? "plant"}.`
            : `Raw-material alloy lots, stock weights, and COA verification at ${activeFactory?.name ?? "plant"}.`
        }
        recordCountLabel={`${filtered.length} lots`}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search lot code, alloy grade, supplier, or batch..."
        hasActiveFilters={Boolean(search || certFilter !== "all" || supplierFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setCertFilter("all");
          setSupplierFilter("all");
        }}
        primaryAction={
          viewMode === "risk" ? (
            <Link href="/intelligence?tab=blast" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <Radar className="w-3.5 h-3.5 text-[#9E4F36]" /> Trace Blast Radius
            </Link>
          ) : (
            <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <Package className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Material Lots
            </Link>
          )
        }
        filters={
          <>
            <select
              value={certFilter}
              onChange={(e) => setCertFilter(e.target.value)}
              aria-label="Filter by certificate status"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All COA Statuses</option>
              <option value="Verified">Verified</option>
              <option value="Pending Re-assay">Pending Re-assay</option>
            </select>
            <select
              value={supplierFilter}
              onChange={(e) => setSupplierFilter(e.target.value)}
              aria-label="Filter by supplier"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Suppliers</option>
              {supplierOptions.map((sup) => (
                <option key={sup} value={sup}>
                  {sup}
                </option>
              ))}
            </select>
          </>
        }
        sortControl={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "received" | "lot")}
            aria-label="Sort material lots"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="received">Sort: Received Date</option>
            <option value="lot">Sort: Lot Code (A → Z)</option>
          </select>
        }
        error={error}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">Material Lot</th>
                <th className="py-3 px-4 font-semibold">Material &amp; Grade</th>
                <th className="py-3 px-4 font-semibold">Supplier</th>
                {viewMode === "traceability" ? (
                  <th className="py-3 px-4 font-semibold">Consuming Batches</th>
                ) : (
                  <th className="py-3 px-4 font-semibold">Quantity</th>
                )}
                <th className="py-3 px-4 font-semibold">Certificate Status</th>
                <th className="py-3 px-4 font-semibold">Received Date</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3DF]">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#556068]">
                    Loading material lot registry...
                  </td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[#556068]">
                    No material lots match your filter criteria.
                  </td>
                </tr>
              ) : (
                paged.map((l) => (
                  <tr
                    key={l.id}
                    tabIndex={0}
                    aria-selected={selected?.id === l.id}
                    onClick={() => setSelected(l)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(l);
                      }
                    }}
                    className={`qg-table-row cursor-pointer ${selected?.id === l.id ? "qg-table-row-selected" : ""}`}
                  >
                    <td className="py-2.5 px-4 font-mono-tech font-semibold text-[#29343A]">{l.lot_code}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-[#29343A]">{l.grade}</div>
                      <div className="text-[11px] text-[#556068]">{l.material_type || "Raw Alloy Stock"}</div>
                    </td>
                    <td className="py-2.5 px-4 text-[#29343A]">{l.supplier_name}</td>
                    {viewMode === "traceability" ? (
                      <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                        {l.batchCodes.length > 0 ? l.batchCodes.join(", ") : "Unconsumed"}
                      </td>
                    ) : (
                      <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                        {l.quantity_kg ? `${l.quantity_kg.toLocaleString()} kg` : "—"}
                      </td>
                    )}
                    <td className="py-2.5 px-4">
                      <StatusBadge
                        value={l.certificate_status === "Verified" ? "verified" : "pending"}
                        label={l.certificate_status || "Verified"}
                      />
                    </td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{l.received_date}</td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(l);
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
          itemLabel="lots"
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.lot_code || "Material Lot"}
        subtitle={selected ? `${selected.grade} · ${selected.supplier_name}` : undefined}
        badge={
          selected && (
            <StatusBadge
              value={selected.certificate_status === "Verified" ? "verified" : "pending"}
              label={selected.certificate_status || "Verified"}
            />
          )
        }
        footer={
          selected && (
            <>
              <Link href="/intelligence?tab=blast" className="qg-btn-peach px-3.5 py-1.5 text-xs">
                Trace Blast Radius
              </Link>
              <Link href="/batches?view=batches" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                View Linked Batches
              </Link>
            </>
          )
        }
      >
        {selected && (
          <>
            <DetailSection title="Basic Information">
              <DetailRow label="Lot Code" value={selected.lot_code} />
              <DetailRow label="Material Type" value={selected.material_type || "Raw Material"} />
              <DetailRow label="Alloy Grade" value={selected.grade} />
              <DetailRow
                label="Quantity"
                value={selected.quantity_kg ? `${selected.quantity_kg.toLocaleString()} kg` : "—"}
              />
            </DetailSection>
            <DetailSection title="Procurement & Compliance">
              <DetailRow label="Supplier" value={selected.supplier_name} />
              <DetailRow label="Received Date" value={selected.received_date} />
              <DetailRow label="Certificate Status" value={selected.certificate_status || "Verified"} />
            </DetailSection>
            <DetailSection title="Production Batches Consuming This Lot">
              {selected.batchCodes.length === 0 ? (
                <p className="text-xs text-[#556068]">No production batches linked yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selected.batchCodes.map((b) => (
                    <span
                      key={b}
                      className="px-2.5 py-1 text-xs font-mono-tech rounded bg-[#FFF4EF] border border-[#E9A184] text-[#29343A]"
                    >
                      {b}
                    </span>
                  ))}
                </div>
              )}
            </DetailSection>
          </>
        )}
      </RecordDetailDrawer>
    </>
  );
}

export default function MaterialLotsPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading material lots...</div>}>
      <MaterialLotsContent />
    </Suspense>
  );
}
