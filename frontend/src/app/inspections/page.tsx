"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ArrowUpDown, Camera, ChevronLeft, ChevronRight, History, LayoutDashboard, ListChecks, Tags } from "lucide-react";
import { apiFetch, mediaUrl } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface InspectionItem {
  id: string;
  product_code: string;
  batch_code: string;
  product_category: string;
  inspection_type: string;
  inspection_date: string;
  is_defective: boolean;
  defect_category: string;
  confidence: number | null;
  prediction_source: string;
  model_version: string;
  inspector_name: string;
  image_path: string | null;
  overlay_path: string | null;
  notes: string | null;
}

interface PaginatedInspections {
  items: InspectionItem[];
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
}

const DEFECT_CATEGORY_PILLS = [
  { value: "all", label: "All Categories" },
  { value: "cracks", label: "Cracks" },
  { value: "pitting", label: "Pitting" },
  { value: "scratches", label: "Scratches" },
  { value: "dents", label: "Dents" },
  { value: "surface_defect", label: "Surface Defect" },
  { value: "normal", label: "Normal (Pass)" },
];

type InspectionView = "hub" | "overview" | "history" | "categories" | "records";

function InspectionHistoryContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const rawCategory = searchParams.get("category");
  const viewMode: InspectionView =
    rawView === "overview" || rawView === "history" || rawView === "categories" || rawView === "records"
      ? rawView
      : "hub";

  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [data, setData] = useState<PaginatedInspections | null>(null);
  const [overviewStats, setOverviewStats] = useState<{
    total_inspected: number;
    defective_products: number;
    defect_rate_pct: number;
  } | null>(null);
  const [categoryCounts, setCategoryCounts] = useState<Array<{ category: string; count: number; pct: number }>>([]);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"all" | "defective" | "normal">("all");
  const [defectCategory, setDefectCategory] = useState(rawCategory || "all");

  useEffect(() => {
    if (rawCategory) {
      setDefectCategory(rawCategory);
    }
  }, [rawCategory]);
  const [sortBy, setSortBy] = useState("inspection_date");
  const [sortDir, setSortDir] = useState<"desc" | "asc">("desc");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<InspectionItem | null>(null);

  const loadInspections = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        factory_id: factoryId,
        status,
        defect_category: defectCategory,
        sort_by: sortBy,
        sort_dir: sortDir,
        page: String(page),
        page_size: "12",
      });
      if (search.trim()) qs.set("search", search.trim());
      const [res, overview] = await Promise.all([
        apiFetch<PaginatedInspections>(`/api/inspections?${qs.toString()}`),
        apiFetch<{
          kpis?: { total_inspected: number; defective_products: number; defect_rate_pct: number };
          defect_distribution?: Array<{ category: string; count: number; pct: number }>;
        }>(`/api/dashboard/overview?factory_id=${encodeURIComponent(factoryId)}`).catch(() => null),
      ]);
      setData(res);
      if (overview?.kpis) setOverviewStats(overview.kpis);
      if (overview?.defect_distribution) {
        setCategoryCounts(overview.defect_distribution);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load inspection records.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, status, defectCategory, sortBy, sortDir, page, search]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [factoryId, status, defectCategory, sortBy, sortDir, search, viewMode]);

  useEffect(() => {
    void loadInspections();
  }, [loadInspections, refreshTick]);

  const rows = data?.items ?? [];

  const toggleSort = (col: string) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  };

  // Step 1: Feature Hub first (NO table shown until user selects a dataset)
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Inspection"
        title="Inspection"
        description={`Select an inspection workspace for ${activeFactory?.name ?? "selected plant"} to review quality yield, browse history, or analyze defect categories.`}
        summaryBadge={data ? `${data.total} inspections` : undefined}
        footerNote={
          <div className="flex flex-wrap items-center gap-2">
            <Link href="/import" className="px-3 py-2 text-xs font-medium bg-white border border-[#E8E3DF] hover:bg-[#FFF4EF] text-[#29343A] rounded-md">
              Import CSV
            </Link>
            <Link href="/studio" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <Camera className="w-3.5 h-3.5 text-[#9E4F36]" /> Defect Studio
            </Link>
          </div>
        }
        options={[
          {
            id: "overview",
            title: "Inspection Overview",
            description: "Summary of pass/fail yields, total checks, and primary surface defect classes.",
            href: "/inspections?view=overview",
            meta: overviewStats ? `${overviewStats.defect_rate_pct}% defect rate` : undefined,
            icon: LayoutDashboard,
          },
          {
            id: "history",
            title: "Inspection History",
            description: "Chronological surface capture log, verdicts, and operator notes sorted newest-first.",
            href: "/inspections?view=history",
            meta: data ? `${data.total} checks` : undefined,
            icon: History,
          },
          {
            id: "categories",
            title: "Defect Categories",
            description: "Filter inspections across cracks, pitting, scratches, dents, surface defects, and passes.",
            href: "/inspections?view=categories",
            meta: `${categoryCounts.length} classes`,
            icon: Tags,
          },
          {
            id: "records",
            title: "Inspection Records",
            description: "Full paginated, searchable, sortable inspection registry with image overlays.",
            href: "/inspections?view=records",
            meta: "Paginated table",
            icon: ListChecks,
          },
        ]}
      />
    );
  }

  if (viewMode === "overview") {
    const topCat = categoryCounts[0];
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Inspection"
          sectionHref="/inspections"
          currentLabel="Inspection Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Inspection Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Component optical quality yield and defect mode overview at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/inspections?view=records" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Inspection Records →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Inspected</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">
              {overviewStats?.total_inspected ?? data?.total ?? "—"}
            </div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Confirmed Defects</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">
              {overviewStats?.defective_products ?? "—"}
            </div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Defect Rate</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">
              {overviewStats ? `${overviewStats.defect_rate_pct}%` : "—"}
            </div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Leading Defect Mode</div>
            <div className="mt-1.5 text-sm font-semibold text-[#29343A] capitalize">
              {topCat ? `${topCat.category.replace(/_/g, " ")} (${topCat.count})` : "—"}
            </div>
          </div>
        </div>
      </div>
    );
  }

  const viewTitle =
    viewMode === "categories"
      ? "Defect Categories"
      : viewMode === "history"
      ? "Inspection History"
      : "Inspection Records";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Inspection"
            sectionHref="/inspections"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "categories"
            ? `Surface defect class distribution and filtered component inspections at ${activeFactory?.name ?? "plant"}.`
            : viewMode === "history"
            ? `Chronological optical capture log and quality verdicts at ${activeFactory?.name ?? "plant"}.`
            : `Component inspection records logged at ${activeFactory?.name ?? "selected plant"}.`
        }
        recordCountLabel={data ? `${data.total} records` : "Loading"}
        primaryAction={
          <Link href="/studio" className="qg-btn-peach inline-flex items-center gap-1.5 px-3.5 py-2 text-xs">
            <Camera className="w-3.5 h-3.5 text-[#9E4F36]" />
            Inspect Component
          </Link>
        }
        secondaryAction={
          <Link
            href="/import"
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium bg-white hover:bg-[#FFF4EF] text-[#29343A] border border-[#E8E3DF] rounded-md"
          >
            Import CSV
          </Link>
        }
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search component code, batch, defect, or inspector..."
        hasActiveFilters={Boolean(search || status !== "all" || defectCategory !== "all")}
        onResetFilters={() => {
          setSearch("");
          setStatus("all");
          setDefectCategory("all");
        }}
        filters={
          <>
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as "all" | "defective" | "normal")}
              aria-label="Filter by result status"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Statuses</option>
              <option value="defective">Defective Only</option>
              <option value="normal">Cleared Only</option>
            </select>

            <select
              value={defectCategory}
              onChange={(e) => setDefectCategory(e.target.value)}
              aria-label="Filter by defect category"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Defects</option>
              <option value="cracks">Cracks</option>
              <option value="pitting">Pitting</option>
              <option value="scratches">Scratches</option>
              <option value="dents">Dents</option>
              <option value="surface_defect">Surface Defect</option>
              <option value="normal">Normal (Pass)</option>
            </select>
          </>
        }
        sortControl={
          <select
            value={`${sortBy}:${sortDir}`}
            onChange={(e) => {
              const [col, dir] = e.target.value.split(":");
              setSortBy(col);
              setSortDir(dir as "asc" | "desc");
            }}
            aria-label="Sort inspection records"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="inspection_date:desc">Newest First</option>
            <option value="inspection_date:asc">Oldest First</option>
            <option value="product_code:asc">Component (A → Z)</option>
            <option value="defect_category:asc">Defect Type (A → Z)</option>
          </select>
        }
        error={error}
      >
        {viewMode === "categories" && (
          <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FFF4EF]/55 flex flex-wrap items-center gap-2">
            {DEFECT_CATEGORY_PILLS.map((pill) => {
              const countItem = categoryCounts.find((c) => c.category === pill.value);
              const active = defectCategory === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setDefectCategory(pill.value)}
                  className={`px-3 py-1 rounded-full text-xs border transition-colors cursor-pointer ${
                    active
                      ? "bg-[#FFE5D9] border-[#E9A184] text-[#29343A] font-semibold"
                      : "bg-white border-[#E8E3DF] text-[#556068] hover:bg-[#FFF4EF]"
                  }`}
                >
                  {pill.label}
                  {countItem ? ` (${countItem.count})` : ""}
                </button>
              );
            })}
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("product_code")}
                    className="inline-flex items-center gap-1 hover:text-[#29343A] cursor-pointer"
                  >
                    Component <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold">Batch</th>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("defect_category")}
                    className="inline-flex items-center gap-1 hover:text-[#29343A] cursor-pointer"
                  >
                    Defect <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold">
                  <button
                    type="button"
                    onClick={() => toggleSort("inspection_date")}
                    className="inline-flex items-center gap-1 hover:text-[#29343A] cursor-pointer"
                  >
                    Inspection Date <ArrowUpDown className="w-3 h-3" />
                  </button>
                </th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3DF]">
              {loading && !data ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#556068]">
                    Loading inspection records...
                  </td>
                </tr>
              ) : rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#556068]">
                    No inspection records match your current filters.
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isSel = selected?.id === r.id;
                  return (
                    <tr
                      key={r.id}
                      tabIndex={0}
                      aria-selected={isSel}
                      onClick={() => setSelected(r)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(r);
                        }
                      }}
                      className={`qg-table-row cursor-pointer ${isSel ? "qg-table-row-selected" : ""}`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="flex items-center gap-2.5">
                          {r.overlay_path || r.image_path ? (
                            <img
                              src={mediaUrl(r.overlay_path || r.image_path)}
                              alt={`Inspection thumbnail for ${r.product_code} (${r.defect_category})`}
                              className="w-9 h-7 object-cover rounded border border-[#E8E3DF] shrink-0"
                            />
                          ) : null}
                          <div>
                            <div className="font-mono-tech font-semibold text-[#29343A]">{r.product_code}</div>
                            <div className="text-[11px] text-[#556068]">{r.product_category}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5 px-4 font-mono-tech text-[#29343A] font-medium">{r.batch_code}</td>
                      <td className="py-2.5 px-4 capitalize text-[#29343A]">
                        {r.defect_category.replace(/_/g, " ")}
                      </td>
                      <td className="py-2.5 px-4">
                        <StatusBadge
                          value={r.is_defective ? "verified_defect" : "cleared_after_inspection"}
                          label={r.is_defective ? "Defective" : "Cleared"}
                        />
                      </td>
                      <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{r.inspection_date}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(r);
                          }}
                          className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#E8E3DF] bg-white hover:bg-[#FFE5D9] text-[#29343A] cursor-pointer"
                        >
                          View Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {data && data.total > 0 && (
          <div className="px-4 py-3 border-t border-[#E8E3DF] bg-[#FAF9F7] flex flex-wrap items-center justify-between gap-2 text-xs text-[#556068]">
            <span className="font-mono-tech">
              Showing {rows.length} of {data.total} records · Page {data.page} of {data.total_pages}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#E8E3DF] text-[#29343A] hover:bg-[#FFF4EF] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={data.page >= data.total_pages}
                onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white border border-[#E8E3DF] text-[#29343A] hover:bg-[#FFF4EF] disabled:opacity-40 cursor-pointer"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.product_code || "Inspection Record"}
        subtitle={selected ? `${selected.product_category} · Batch ${selected.batch_code}` : undefined}
        badge={
          selected && (
            <StatusBadge
              value={selected.is_defective ? "verified_defect" : "cleared_after_inspection"}
              label={selected.is_defective ? "Defective" : "Cleared"}
            />
          )
        }
        tabs={
          selected
            ? [
                {
                  id: "details",
                  label: "Inspection & Production",
                  content: (
                    <>
                      {(selected.overlay_path || selected.image_path) && (
                        <div className="qg-surface p-2">
                          <img
                            src={mediaUrl(selected.overlay_path || selected.image_path)}
                            alt={`Detailed inspection image for ${selected.product_code} (${selected.defect_category})`}
                            className="w-full h-44 object-contain bg-[#29343A] rounded"
                          />
                        </div>
                      )}
                      <DetailSection title="Basic Information">
                        <DetailRow label="Component Code" value={selected.product_code} />
                        <DetailRow label="Category" value={selected.product_category} />
                        <DetailRow label="Inspection Type" value={selected.inspection_type} />
                        <DetailRow label="Inspection Date" value={selected.inspection_date} />
                      </DetailSection>
                      <DetailSection title="Inspection Details">
                        <DetailRow
                          label="Defect Classification"
                          value={<span className="capitalize">{selected.defect_category.replace(/_/g, " ")}</span>}
                        />
                        <DetailRow
                          label="Confidence"
                          value={selected.confidence !== null ? `${(selected.confidence * 100).toFixed(1)}%` : "N/A"}
                        />
                        <DetailRow label="Model Version" value={selected.model_version} />
                        <DetailRow label="Inspector" value={selected.inspector_name} />
                      </DetailSection>
                      <DetailSection title="Production Details">
                        <DetailRow label="Production Batch" value={selected.batch_code} />
                        <DetailRow label="Facility" value={activeFactory?.name ?? "Active Plant"} />
                      </DetailSection>
                    </>
                  ),
                },
                {
                  id: "notes",
                  label: "Notes & Related",
                  content: (
                    <>
                      <DetailSection title="History / Activity Notes">
                        <p className="text-xs text-[#29343A] leading-relaxed qg-surface p-3">
                          {selected.notes || "No operator notes logged for this inspection check."}
                        </p>
                      </DetailSection>
                      <DetailSection title="Related Workflows">
                        <div className="grid grid-cols-1 gap-2 pt-1">
                          <Link
                            href="/batches"
                            className="px-3 py-2 rounded border border-[#E8E3DF] hover:bg-[#FFF4EF] text-xs font-medium text-[#29343A]"
                          >
                            Open Batch {selected.batch_code} in Production Management →
                          </Link>
                          <Link
                            href="/intelligence?tab=dna"
                            className="px-3 py-2 rounded border border-[#E8E3DF] hover:bg-[#FFF4EF] text-xs font-medium text-[#29343A]"
                          >
                            Compare Morphological Similarity in Defect DNA →
                          </Link>
                          <Link
                            href="/root-cause"
                            className="px-3 py-2 rounded border border-[#E8E3DF] hover:bg-[#FFF4EF] text-xs font-medium text-[#29343A]"
                          >
                            Investigate Contributing Factors in Root Cause Lab →
                          </Link>
                        </div>
                      </DetailSection>
                    </>
                  ),
                },
              ]
            : undefined
        }
        footer={
          selected && (
            <>
              <Link href="/studio" className="qg-btn-peach px-3.5 py-1.5 text-xs">
                Inspect Another Part
              </Link>
              <Link href="/batches" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                View Batch
              </Link>
            </>
          )
        }
      />
    </>
  );
}

export default function InspectionHistoryPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading inspection records...</div>}>
      <InspectionHistoryContent />
    </Suspense>
  );
}
