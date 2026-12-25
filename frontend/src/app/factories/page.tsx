"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { useFactory, FactoryInfo } from "@/context/FactoryContext";
import { removeChanges } from "@/lib/plantStore";
import { apiFetch } from "@/lib/api";
import { AddPlantDialog } from "@/components/AddPlantDialog";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

interface PlantSummary {
  total_inspected: number;
  defect_rate_pct: number;
  batches_flagged: number;
  machines_operational: number;
  machines_total: number;
}

const PAGE_SIZE = 8;

export default function FactoriesPage() {
  const { factories, factoryId, setFactoryId } = useFactory();
  const [search, setSearch] = useState("");
  const [envFilter, setEnvFilter] = useState<"all" | "demo" | "production">("all");
  const [sortBy, setSortBy] = useState<"name" | "location">("name");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<FactoryInfo | null>(null);
  const [summary, setSummary] = useState<PlantSummary | null>(null);

  useEffect(() => {
    setPage(1);
  }, [search, envFilter, sortBy]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch<{
          kpis: { total_inspected: number; defect_rate_pct: number; batches_under_investigation: number };
          factory_health?: { machines_operational: number; machines_total: number };
        }>(`/api/dashboard/overview?factory_id=${encodeURIComponent(selected.id)}`);
        if (!cancelled) {
          setSummary({
            total_inspected: res.kpis.total_inspected,
            defect_rate_pct: res.kpis.defect_rate_pct,
            batches_flagged: res.kpis.batches_under_investigation,
            machines_operational: res.factory_health?.machines_operational ?? 0,
            machines_total: res.factory_health?.machines_total ?? 0,
          });
        }
      } catch {
        if (!cancelled) setSummary(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const filtered = factories
    .filter((f) =>
      envFilter === "all" ? true : envFilter === "demo" ? f.is_demo : !f.is_demo
    )
    .filter(
      (f) =>
        !search.trim() ||
        f.name.toLowerCase().includes(search.toLowerCase()) ||
        f.industry.toLowerCase().includes(search.toLowerCase()) ||
        f.location.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      sortBy === "name" ? a.name.localeCompare(b.name) : a.location.localeCompare(b.location)
    );

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Factory"
            sectionHref="/"
            currentLabel="Production Plants"
            backLabel="Back to Factory Overview"
          />
        }
        title="Production Plants"
        description="Registered manufacturing facilities and active production plant contexts."
        recordCountLabel={`${filtered.length} plants`}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search plant name, industry, or location..."
        hasActiveFilters={Boolean(search || envFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setEnvFilter("all");
        }}
        filters={
          <select
            value={envFilter}
            onChange={(e) => setEnvFilter(e.target.value as "all" | "demo" | "production")}
            aria-label="Filter by environment"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="all">All Environments</option>
            <option value="demo">Synthetic Demo</option>
            <option value="production">Production</option>
          </select>
        }
        sortControl={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "name" | "location")}
            aria-label="Sort plants"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="name">Sort: Plant Name (A → Z)</option>
            <option value="location">Sort: Location (A → Z)</option>
          </select>
        }
        primaryAction={
          <AddPlantDialog className="qg-btn-signal px-4 py-2 text-xs" />
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">Production Plant</th>
                <th className="py-3 px-4 font-semibold">Industry Sector</th>
                <th className="py-3 px-4 font-semibold">Location</th>
                <th className="py-3 px-4 font-semibold">Environment</th>
                <th className="py-3 px-4 font-semibold">Context</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-muted">
                    No facilities match your search query.
                  </td>
                </tr>
              ) : (
                paged.map((f) => {
                  const isCurrent = f.id === factoryId;
                  return (
                    <tr
                      key={f.id}
                      tabIndex={0}
                      aria-selected={selected?.id === f.id}
                      onClick={() => setSelected(f)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelected(f);
                        }
                      }}
                      className={`qg-table-row cursor-pointer ${selected?.id === f.id ? "qg-table-row-selected" : ""}`}
                    >
                      <td className="py-3 px-4 font-semibold text-ink">{f.name}</td>
                      <td className="py-3 px-4 text-ink">{f.industry}</td>
                      <td className="py-3 px-4 text-muted">{f.location}</td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          value={f.is_demo ? "medium" : "operational"}
                          label={f.is_demo ? "Synthetic Demo" : "Production"}
                        />
                      </td>
                      <td className="py-3 px-4">
                        {isCurrent ? (
                          <span className="inline-flex items-center gap-1 text-2xs font-medium text-ok">
                            <Check className="w-3.5 h-3.5" /> Active
                          </span>
                        ) : (
                          <span className="text-2xs text-muted">Standby</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right space-x-2">
                        {!isCurrent && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setFactoryId(f.id);
                            }}
                            className="px-2.5 py-1 text-2xs font-medium rounded border border-signal-line bg-signal text-ink cursor-pointer"
                          >
                            Switch
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected(f);
                          }}
                          className="px-2.5 py-1 text-2xs font-medium rounded border border-line bg-white hover:bg-wash text-ink cursor-pointer"
                        >
                          Details
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={filtered.length}
          onPageChange={setPage}
          itemLabel="plants"
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.name || "Plant Details"}
        subtitle={selected?.location}
        badge={
          selected && (
            <StatusBadge
              value={selected.is_demo ? "medium" : "operational"}
              label={selected.is_demo ? "Demo Plant" : "Production"}
            />
          )
        }
        footer={
          selected && (
            <>
              {selected.id !== factoryId && (
                <button
                  type="button"
                  onClick={() => setFactoryId(selected.id)}
                  className="qg-btn-signal px-3.5 py-1.5 text-xs cursor-pointer"
                >
                  Set Active Plant
                </button>
              )}
              <Link href="/#dashboard" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                Open dashboard
              </Link>
              {!selected.is_demo && (
                <button
                  type="button"
                  onClick={() => {
                    if (!window.confirm(`Delete ${selected.name} and all its records? This cannot be undone.`)) return;
                    void removeChanges(selected.id);
                    setSelected(null);
                  }}
                  className="cursor-pointer px-3.5 py-1.5 text-xs font-medium text-fault hover:underline"
                >
                  Delete plant
                </button>
              )}
            </>
          )
        }
      >
        {selected && (
          <>
            <DetailSection title="Basic Information">
              <DetailRow label="Facility Name" value={selected.name} />
              <DetailRow label="Industry" value={selected.industry} />
              <DetailRow label="Location" value={selected.location} />
              <DetailRow label="Data Mode" value={selected.is_demo ? "Synthetic Seeded Demo" : "Live Plant Data"} />
            </DetailSection>
            <DetailSection title="Production & Quality Snapshot">
              {summary ? (
                <>
                  <DetailRow label="Total Inspections" value={summary.total_inspected} />
                  <DetailRow label="Aggregate Defect Rate" value={`${summary.defect_rate_pct}%`} />
                  <DetailRow label="Batches Under Investigation" value={summary.batches_flagged} />
                  <DetailRow
                    label="Machines Operational"
                    value={`${summary.machines_operational} / ${summary.machines_total}`}
                  />
                </>
              ) : (
                <p className="text-xs text-muted">Loading plant snapshot...</p>
              )}
            </DetailSection>
            <DetailSection title="Related Modules">
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                <Link href="/suppliers" className="px-3 py-2 rounded border border-line hover:bg-wash text-xs font-medium">
                  View Plant Suppliers →
                </Link>
                <Link href="/machines" className="px-3 py-2 rounded border border-line hover:bg-wash text-xs font-medium">
                  View Machines &amp; Maintenance →
                </Link>
                <Link href="/batches" className="px-3 py-2 rounded border border-line hover:bg-wash text-xs font-medium">
                  View Production Batches →
                </Link>
              </div>
            </DetailSection>
          </>
        )}
      </RecordDetailDrawer>
    </>
  );
}
