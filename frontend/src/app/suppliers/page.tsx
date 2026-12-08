"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BarChart3, LayoutDashboard, ShieldAlert, Truck } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface SupplierRow {
  id: string;
  supplier_code: string;
  name: string;
  material_specialty?: string;
  region?: string;
  quality_tier: string;
  lotsCount: number;
  lotCodes: string[];
  defectRatePct: number;
  inspected: number;
  defective: number;
  riskLevel: "high_risk" | "medium" | "operational";
}

type SupplierView = "hub" | "overview" | "database" | "performance" | "risk";
const PAGE_SIZE = 8;

function SuppliersContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const viewMode: SupplierView =
    rawView === "overview" || rawView === "database" || rawView === "performance" || rawView === "risk"
      ? rawView
      : "hub";

  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [rows, setRows] = useState<SupplierRow[]>([]);
  const [search, setSearch] = useState("");
  const [tierFilter, setTierFilter] = useState("all");
  const [riskFilter, setRiskFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"defect" | "name" | "inspected">("defect");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<SupplierRow | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ctx, overview] = await Promise.all([
        apiFetch<{
          suppliers: Array<{
            id: string;
            supplier_code: string;
            name: string;
            material_specialty?: string;
            region?: string;
            quality_tier: string;
          }>;
          material_lots: Array<{ id: string; lot_code: string; supplier_id: string }>;
        }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
        apiFetch<{
          defects_by_supplier: Array<{
            supplier_id: string;
            total: number;
            defective: number;
            defect_rate_pct: number;
          }>;
        }>(`/api/dashboard/overview?factory_id=${encodeURIComponent(factoryId)}`),
      ]);

      const perfMap = new Map(overview.defects_by_supplier.map((d) => [d.supplier_id, d]));
      const mapped: SupplierRow[] = ctx.suppliers.map((s) => {
        const lots = ctx.material_lots.filter((l) => l.supplier_id === s.id);
        const perf = perfMap.get(s.id);
        const rate = perf?.defect_rate_pct ?? 0;
        const risk: SupplierRow["riskLevel"] = rate >= 15 ? "high_risk" : rate >= 8 ? "medium" : "operational";
        return {
          ...s,
          lotsCount: lots.length,
          lotCodes: lots.map((l) => l.lot_code),
          defectRatePct: rate,
          inspected: perf?.total ?? 0,
          defective: perf?.defective ?? 0,
          riskLevel: risk,
        };
      });
      setRows(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load suppliers.");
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
    if (viewMode === "risk") {
      setRiskFilter("all");
      setSortBy("defect");
    }
  }, [factoryId, search, tierFilter, riskFilter, sortBy, viewMode]);

  const highRiskCount = rows.filter((r) => r.riskLevel === "high_risk").length;
  const elevatedCount = rows.filter((r) => r.riskLevel === "medium").length;

  // Step 1: Feature Hub first (NO tables rendered until user selects an option)
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Suppliers"
        title="Suppliers"
        description={`Select a supplier workspace for ${activeFactory?.name ?? "selected plant"} to view overview metrics or open filtered vendor records.`}
        summaryBadge={`${rows.length} suppliers`}
        footerNote={
          <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Suppliers
          </Link>
        }
        options={[
          {
            id: "overview",
            title: "Supplier Overview",
            description: "Summary of vendor quality tiers, lot coverage, and high-risk supplier counts.",
            href: "/suppliers?view=overview",
            meta: `${rows.length} active vendors`,
            icon: LayoutDashboard,
          },
          {
            id: "database",
            title: "Supplier Database",
            description: "Search, filter, sort, and inspect full supplier directory records and supplied material lots.",
            href: "/suppliers?view=database",
            meta: `${rows.length} records`,
            icon: Truck,
          },
          {
            id: "performance",
            title: "Supplier Performance",
            description: "Compare inspected unit volumes, defect counts, and defect percentages per supplier.",
            href: "/suppliers?view=performance",
            meta: "Ranked telemetry",
            icon: BarChart3,
          },
          {
            id: "risk",
            title: "Supplier Risk Analysis",
            description: "Isolate vendors exceeding baseline defect thresholds and open root-cause links.",
            href: "/suppliers?view=risk",
            meta: `${highRiskCount + elevatedCount} flagged`,
            icon: ShieldAlert,
          },
        ]}
      />
    );
  }

  // Scoped Summary View: Supplier Overview (concise cards, no full raw table)
  if (viewMode === "overview") {
    const topVendor = [...rows].sort((a, b) => b.defectRatePct - a.defectRatePct)[0];
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Suppliers"
          sectionHref="/suppliers"
          currentLabel="Supplier Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Supplier Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Vendor quality tier readiness and primary quality concentration at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/suppliers?view=database" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Supplier Database →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Suppliers</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">{rows.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">High-Risk Vendors</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E3A33]">{highRiskCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Elevated Watch</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">{elevatedCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Highest Defect Vendor</div>
            <div className="mt-1.5 text-sm font-semibold text-[#29343A] truncate">
              {topVendor ? `${topVendor.name} (${topVendor.defectRatePct}%)` : "—"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const baseRows =
    viewMode === "risk"
      ? rows.filter((r) => r.riskLevel === "high_risk" || r.riskLevel === "medium")
      : rows;

  const filtered = baseRows
    .filter((r) => (tierFilter === "all" ? true : r.quality_tier === tierFilter))
    .filter((r) => (riskFilter === "all" ? true : r.riskLevel === riskFilter))
    .filter(
      (r) =>
        !search.trim() ||
        r.name.toLowerCase().includes(search.toLowerCase()) ||
        r.supplier_code.toLowerCase().includes(search.toLowerCase()) ||
        (r.material_specialty || "").toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) => {
      if (sortBy === "defect") return b.defectRatePct - a.defectRatePct;
      if (sortBy === "inspected") return b.inspected - a.inspected;
      return a.name.localeCompare(b.name);
    });

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewTitle =
    viewMode === "performance"
      ? "Supplier Performance"
      : viewMode === "risk"
      ? "Supplier Risk Analysis"
      : "Supplier Database";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Suppliers"
            sectionHref="/suppliers"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "performance"
            ? `Ranked vendor defect rates and inspected volumes at ${activeFactory?.name ?? "plant"}.`
            : viewMode === "risk"
            ? `Suppliers exceeding normal baseline defect thresholds at ${activeFactory?.name ?? "plant"}.`
            : `Approved material supplier directory and supplied alloy lots at ${activeFactory?.name ?? "plant"}.`
        }
        recordCountLabel={`${filtered.length} suppliers`}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search supplier, code, or specialty..."
        hasActiveFilters={Boolean(search || tierFilter !== "all" || riskFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setTierFilter("all");
          setRiskFilter("all");
        }}
        primaryAction={
          <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Truck className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Suppliers
          </Link>
        }
        filters={
          <>
            <select
              value={tierFilter}
              onChange={(e) => setTierFilter(e.target.value)}
              aria-label="Filter by supplier tier"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Quality Tiers</option>
              <option value="Tier-1">Tier-1</option>
              <option value="Tier-2">Tier-2</option>
            </select>
            {viewMode !== "risk" && (
              <select
                value={riskFilter}
                onChange={(e) => setRiskFilter(e.target.value)}
                aria-label="Filter by risk status"
                className="qg-input text-xs px-2.5 py-1.5"
              >
                <option value="all">All Risk Levels</option>
                <option value="high_risk">High Risk</option>
                <option value="medium">Elevated</option>
                <option value="operational">Normal</option>
              </select>
            )}
          </>
        }
        sortControl={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "defect" | "name" | "inspected")}
            aria-label="Sort suppliers"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="defect">Sort: Highest Defect Rate</option>
            <option value="inspected">Sort: Volume Inspected</option>
            <option value="name">Sort: Supplier Name (A → Z)</option>
          </select>
        }
        error={error}
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">Supplier</th>
                {viewMode === "performance" || viewMode === "risk" ? (
                  <>
                    <th className="py-3 px-4 font-semibold">Inspected Units</th>
                    <th className="py-3 px-4 font-semibold">Defective Units</th>
                    <th className="py-3 px-4 font-semibold">Defect Rate</th>
                  </>
                ) : (
                  <>
                    <th className="py-3 px-4 font-semibold">Region</th>
                    <th className="py-3 px-4 font-semibold">Material Lots</th>
                    <th className="py-3 px-4 font-semibold">Quality Tier</th>
                  </>
                )}
                <th className="py-3 px-4 font-semibold">Risk Level</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3DF]">
              {loading && rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#556068]">
                    Loading supplier records...
                  </td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#556068]">
                    No suppliers match your filter settings.
                  </td>
                </tr>
              ) : (
                paged.map((s) => (
                  <tr
                    key={s.id}
                    tabIndex={0}
                    aria-selected={selected?.id === s.id}
                    onClick={() => setSelected(s)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(s);
                      }
                    }}
                    className={`qg-table-row cursor-pointer ${selected?.id === s.id ? "qg-table-row-selected" : ""}`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-semibold text-[#29343A]">{s.name}</div>
                      <div className="text-[11px] font-mono-tech text-[#556068]">
                        {s.supplier_code} · {s.material_specialty || "Industrial Metals"}
                      </div>
                    </td>
                    {viewMode === "performance" || viewMode === "risk" ? (
                      <>
                        <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">{s.inspected}</td>
                        <td className="py-2.5 px-4 font-mono-tech text-[#9E4F36] font-semibold">{s.defective}</td>
                        <td className="py-2.5 px-4 font-mono-tech font-semibold text-[#29343A]">
                          {s.defectRatePct}%
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-2.5 px-4 text-[#556068]">{s.region || "Domestic"}</td>
                        <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                          {s.lotsCount} {s.lotsCount === 1 ? "lot" : "lots"}
                        </td>
                        <td className="py-2.5 px-4">
                          <StatusBadge value="operational" label={s.quality_tier} />
                        </td>
                      </>
                    )}
                    <td className="py-2.5 px-4">
                      <StatusBadge
                        value={s.riskLevel}
                        label={s.riskLevel === "high_risk" ? "High Risk" : s.riskLevel === "medium" ? "Elevated" : "Normal"}
                      />
                    </td>
                    <td className="py-2.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(s);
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
          itemLabel="suppliers"
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || "Supplier"}
        subtitle={selected ? `${selected.supplier_code} · ${selected.quality_tier}` : undefined}
        badge={
          selected && (
            <StatusBadge
              value={selected.riskLevel}
              label={selected.riskLevel === "high_risk" ? "High Risk" : selected.riskLevel === "medium" ? "Elevated" : "Normal"}
            />
          )
        }
        footer={
          selected && (
            <>
              <Link href="/materials?view=database" className="qg-btn-peach px-3.5 py-1.5 text-xs">
                Open Material Lots
              </Link>
              <Link href="/root-cause" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                Root Cause Evidence
              </Link>
            </>
          )
        }
      >
        {selected && (
          <>
            <DetailSection title="Basic Information">
              <DetailRow label="Supplier Code" value={selected.supplier_code} />
              <DetailRow label="Quality Tier" value={selected.quality_tier} />
              <DetailRow label="Region" value={selected.region || "N/A"} />
              <DetailRow label="Specialty" value={selected.material_specialty || "Metal Stock"} />
            </DetailSection>
            <DetailSection title="Quality & Risk Assessment">
              <DetailRow label="Inspected Units" value={selected.inspected} />
              <DetailRow label="Confirmed Defects" value={selected.defective} />
              <DetailRow label="Observed Defect Rate" value={`${selected.defectRatePct}%`} />
            </DetailSection>
            <DetailSection title="Supplied Material Lots">
              {selected.lotCodes.length === 0 ? (
                <p className="text-xs text-[#556068]">No linked material lots recorded.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {selected.lotCodes.map((code) => (
                    <span
                      key={code}
                      className="px-2.5 py-1 text-xs font-mono-tech rounded bg-[#FFF4EF] border border-[#E9A184] text-[#29343A]"
                    >
                      {code}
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

export default function SuppliersPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading suppliers...</div>}>
      <SuppliersContent />
    </Suspense>
  );
}
