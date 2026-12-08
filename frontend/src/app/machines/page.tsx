"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Activity, BarChart3, LayoutDashboard, Wrench } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface MaintenanceLog {
  id: string;
  machine_id: string;
  machine_code: string;
  machine_name?: string;
  maintenance_date: string;
  maintenance_type: string;
  technician: string;
  downtime_hours?: number;
  notes: string;
}

interface MachineRow {
  id: string;
  machine_code: string;
  name: string;
  machine_type?: string;
  line_name: string;
  status: string;
  last_calibrated_at: string;
  defectRatePct: number;
  inspected: number;
  defective: number;
  logs: MaintenanceLog[];
}

type MachineView = "hub" | "overview" | "registry" | "maintenance" | "performance";
const PAGE_SIZE = 8;

function MachinesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const viewMode: MachineView =
    rawView === "overview" || rawView === "registry" || rawView === "maintenance" || rawView === "performance"
      ? rawView
      : "hub";

  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [rows, setRows] = useState<MachineRow[]>([]);
  const [maintRows, setMaintRows] = useState<MaintenanceLog[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [maintTypeFilter, setMaintTypeFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"defect" | "code">("defect");
  const [maintSort, setMaintSort] = useState<"date" | "downtime">("date");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMachine, setSelectedMachine] = useState<MachineRow | null>(null);
  const [selectedLog, setSelectedLog] = useState<MaintenanceLog | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [ctx, overview] = await Promise.all([
        apiFetch<{
          machines: Array<{
            id: string;
            machine_code: string;
            name: string;
            machine_type?: string;
            line_name: string;
            status: string;
            last_calibrated_at: string;
          }>;
          maintenance_records: MaintenanceLog[];
        }>(`/api/factory/${encodeURIComponent(factoryId)}/context`),
        apiFetch<{
          defects_by_machine: Array<{
            machine_id: string;
            total: number;
            defective: number;
            defect_rate_pct: number;
          }>;
        }>(`/api/dashboard/overview?factory_id=${encodeURIComponent(factoryId)}`),
      ]);

      const perfMap = new Map(overview.defects_by_machine.map((m) => [m.machine_id, m]));
      const machineMap = new Map(ctx.machines.map((m) => [m.id, m]));
      setRows(
        ctx.machines.map((m) => {
          const perf = perfMap.get(m.id);
          return {
            ...m,
            defectRatePct: perf?.defect_rate_pct ?? 0,
            inspected: perf?.total ?? 0,
            defective: perf?.defective ?? 0,
            logs: ctx.maintenance_records.filter((r) => r.machine_id === m.id),
          };
        })
      );
      setMaintRows(
        ctx.maintenance_records.map((r) => ({
          ...r,
          machine_name: r.machine_name || machineMap.get(r.machine_id)?.name || r.machine_code,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load machine data.");
    } finally {
      setLoading(false);
    }
  }, [factoryId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    setPage(1);
    setSelectedMachine(null);
    setSelectedLog(null);
  }, [factoryId, search, statusFilter, maintTypeFilter, sortBy, maintSort, viewMode]);

  const operationalCount = rows.filter((m) => m.status === "Operational").length;

  // Step 1: Feature Hub first
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Machines"
        title="Machines"
        description={`Select an equipment workspace for ${activeFactory?.name ?? "selected plant"} to view operational summary, machine registry, or maintenance records.`}
        summaryBadge={`${rows.length} machines`}
        footerNote={
          <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Maintenance CSV
          </Link>
        }
        options={[
          {
            id: "overview",
            title: "Machine Overview",
            description: "Equipment operational readiness counts, inspection holds, and service summaries.",
            href: "/machines?view=overview",
            meta: `${operationalCount}/${rows.length} operational`,
            icon: LayoutDashboard,
          },
          {
            id: "registry",
            title: "Machine Registry",
            description: "Searchable directory of CNC cells, presses, production lines, and calibration dates.",
            href: "/machines?view=registry",
            meta: `${rows.length} machines`,
            icon: Wrench,
          },
          {
            id: "maintenance",
            title: "Maintenance Records",
            description: "Preventive maintenance logs, technician sign-offs, downtime hours, and service notes.",
            href: "/machines?view=maintenance",
            meta: `${maintRows.length} logs`,
            icon: Activity,
          },
          {
            id: "performance",
            title: "Machine Performance",
            description: "Defect rates and unit inspection counts across active production equipment.",
            href: "/machines?view=performance",
            meta: "Defect telemetry",
            icon: BarChart3,
          },
        ]}
      />
    );
  }

  if (viewMode === "overview") {
    const holdCount = rows.length - operationalCount;
    const totalDowntime = maintRows.reduce((acc, r) => acc + (r.downtime_hours ?? 0), 0);
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Machines"
          sectionHref="/machines"
          currentLabel="Machine Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Machine Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Shop-floor readiness and preventive maintenance summary at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/machines?view=registry" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Machine Registry →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Machines</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">{rows.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Operational</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#2E6F56]">{operationalCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Inspection Hold</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">{holdCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Logged Maintenance</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">
              {maintRows.length} ({totalDowntime}h)
            </div>
          </div>
        </div>
      </div>
    );
  }

  const filteredMachines = rows
    .filter((m) => (statusFilter === "all" ? true : m.status === statusFilter))
    .filter(
      (m) =>
        !search.trim() ||
        m.machine_code.toLowerCase().includes(search.toLowerCase()) ||
        m.name.toLowerCase().includes(search.toLowerCase()) ||
        m.line_name.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      sortBy === "defect" ? b.defectRatePct - a.defectRatePct : a.machine_code.localeCompare(b.machine_code)
    );

  const maintTypes = Array.from(new Set(maintRows.map((r) => r.maintenance_type))).sort();

  const filteredMaint = maintRows
    .filter((r) => (maintTypeFilter === "all" ? true : r.maintenance_type === maintTypeFilter))
    .filter(
      (r) =>
        !search.trim() ||
        r.machine_code.toLowerCase().includes(search.toLowerCase()) ||
        (r.machine_name || "").toLowerCase().includes(search.toLowerCase()) ||
        r.technician.toLowerCase().includes(search.toLowerCase()) ||
        r.notes.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      maintSort === "date"
        ? b.maintenance_date.localeCompare(a.maintenance_date)
        : (b.downtime_hours ?? 0) - (a.downtime_hours ?? 0)
    );

  const activeTotal = viewMode === "maintenance" ? filteredMaint.length : filteredMachines.length;
  const pagedMachines = filteredMachines.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const pagedMaint = filteredMaint.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const viewTitle =
    viewMode === "maintenance"
      ? "Maintenance Records"
      : viewMode === "performance"
      ? "Machine Performance"
      : "Machine Registry";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Machines"
            sectionHref="/machines"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "maintenance"
            ? `Preventive maintenance logs, technician sign-offs, and downtime hours at ${activeFactory?.name ?? "plant"}.`
            : viewMode === "performance"
            ? `Defect rates and inspection volume across shop-floor equipment at ${activeFactory?.name ?? "plant"}.`
            : `Shop-floor CNC centers, presses, and calibration dates at ${activeFactory?.name ?? "plant"}.`
        }
        recordCountLabel={
          viewMode === "maintenance" ? `${filteredMaint.length} logs` : `${filteredMachines.length} machines`
        }
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder={
          viewMode === "maintenance"
            ? "Search machine, technician, or service notes..."
            : "Search machine code, name, or line..."
        }
        hasActiveFilters={Boolean(
          search || (viewMode === "maintenance" ? maintTypeFilter !== "all" : statusFilter !== "all")
        )}
        onResetFilters={() => {
          setSearch("");
          setStatusFilter("all");
          setMaintTypeFilter("all");
        }}
        primaryAction={
          <Link href="/import" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <Wrench className="w-3.5 h-3.5 text-[#9E4F36]" /> Import Maintenance CSV
          </Link>
        }
        filters={
          viewMode === "maintenance" ? (
            <select
              value={maintTypeFilter}
              onChange={(e) => setMaintTypeFilter(e.target.value)}
              aria-label="Filter by maintenance type"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Service Types</option>
              {maintTypes.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          ) : (
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by machine status"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Operational Statuses</option>
              <option value="Operational">Operational</option>
              <option value="Inspection Hold">Inspection Hold</option>
            </select>
          )
        }
        sortControl={
          viewMode === "maintenance" ? (
            <select
              value={maintSort}
              onChange={(e) => setMaintSort(e.target.value as "date" | "downtime")}
              aria-label="Sort maintenance records"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="date">Sort: Service Date (Newest)</option>
              <option value="downtime">Sort: Highest Downtime</option>
            </select>
          ) : (
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "defect" | "code")}
              aria-label="Sort machines"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="defect">Sort: Highest Defect Rate</option>
              <option value="code">Sort: Machine Code (A → Z)</option>
            </select>
          )
        }
        error={error}
      >
        <div className="overflow-x-auto">
          {viewMode === "maintenance" ? (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="qg-table-head">
                <tr>
                  <th className="py-3 px-4 font-semibold">Machine</th>
                  <th className="py-3 px-4 font-semibold">Maintenance Type</th>
                  <th className="py-3 px-4 font-semibold">Technician</th>
                  <th className="py-3 px-4 font-semibold">Downtime</th>
                  <th className="py-3 px-4 font-semibold">Service Date</th>
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3DF]">
                {loading && maintRows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#556068]">
                      Loading maintenance records...
                    </td>
                  </tr>
                ) : pagedMaint.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="py-8 text-center text-[#556068]">
                      No maintenance logs match your filters.
                    </td>
                  </tr>
                ) : (
                  pagedMaint.map((log) => (
                    <tr
                      key={log.id}
                      tabIndex={0}
                      aria-selected={selectedLog?.id === log.id}
                      onClick={() => setSelectedLog(log)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedLog(log);
                        }
                      }}
                      className={`qg-table-row cursor-pointer ${
                        selectedLog?.id === log.id ? "qg-table-row-selected" : ""
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#29343A]">{log.machine_name}</div>
                        <div className="text-[11px] font-mono-tech text-[#556068]">{log.machine_code}</div>
                      </td>
                      <td className="py-2.5 px-4 text-[#29343A] font-medium">{log.maintenance_type}</td>
                      <td className="py-2.5 px-4 text-[#29343A]">{log.technician}</td>
                      <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                        {log.downtime_hours !== undefined ? `${log.downtime_hours} hrs` : "—"}
                      </td>
                      <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{log.maintenance_date}</td>
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedLog(log);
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
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="qg-table-head">
                <tr>
                  <th className="py-3 px-4 font-semibold">Machine</th>
                  <th className="py-3 px-4 font-semibold">Production Line</th>
                  {viewMode === "performance" ? (
                    <>
                      <th className="py-3 px-4 font-semibold">Inspected Units</th>
                      <th className="py-3 px-4 font-semibold">Defect Rate</th>
                    </>
                  ) : (
                    <>
                      <th className="py-3 px-4 font-semibold">Operational Status</th>
                      <th className="py-3 px-4 font-semibold">Calibration Date</th>
                    </>
                  )}
                  <th className="py-3 px-4 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E8E3DF]">
                {loading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#556068]">
                      Loading equipment ledger...
                    </td>
                  </tr>
                ) : pagedMachines.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 text-center text-[#556068]">
                      No machines match your current filter settings.
                    </td>
                  </tr>
                ) : (
                  pagedMachines.map((m) => (
                    <tr
                      key={m.id}
                      tabIndex={0}
                      aria-selected={selectedMachine?.id === m.id}
                      onClick={() => setSelectedMachine(m)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          setSelectedMachine(m);
                        }
                      }}
                      className={`qg-table-row cursor-pointer ${
                        selectedMachine?.id === m.id ? "qg-table-row-selected" : ""
                      }`}
                    >
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-[#29343A]">{m.name}</div>
                        <div className="text-[11px] font-mono-tech text-[#556068]">
                          {m.machine_code} · {m.machine_type || "CNC / Forming"}
                        </div>
                      </td>
                      <td className="py-2.5 px-4 text-[#29343A]">{m.line_name}</td>
                      {viewMode === "performance" ? (
                        <>
                          <td className="py-2.5 px-4 font-mono-tech text-[#29343A]">
                            {m.inspected} ({m.defective} def.)
                          </td>
                          <td className="py-2.5 px-4 font-mono-tech font-semibold text-[#9E4F36]">
                            {m.defectRatePct}%
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="py-2.5 px-4">
                            <StatusBadge value={m.status} />
                          </td>
                          <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{m.last_calibrated_at}</td>
                        </>
                      )}
                      <td className="py-2.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMachine(m);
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
          )}
        </div>
        <TablePagination
          page={page}
          pageSize={PAGE_SIZE}
          total={activeTotal}
          onPageChange={setPage}
          itemLabel={viewMode === "maintenance" ? "logs" : "machines"}
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selectedMachine)}
        onClose={() => setSelectedMachine(null)}
        title={selectedMachine?.name || "Machine Details"}
        subtitle={selectedMachine ? `${selectedMachine.machine_code} · ${selectedMachine.line_name}` : undefined}
        badge={selectedMachine && <StatusBadge value={selectedMachine.status} />}
        footer={
          selectedMachine && (
            <>
              <Link href="/root-cause" className="qg-btn-peach px-3.5 py-1.5 text-xs">
                Inspect Root Cause Risk
              </Link>
              <Link href="/intelligence?tab=blast" className="qg-btn-primary px-3.5 py-1.5 text-xs">
                Trace Equipment Blast Radius
              </Link>
            </>
          )
        }
      >
        {selectedMachine && (
          <>
            <DetailSection title="Basic Information">
              <DetailRow label="Machine Code" value={selectedMachine.machine_code} />
              <DetailRow label="Equipment Type" value={selectedMachine.machine_type || "CNC / Forming"} />
              <DetailRow label="Production Line" value={selectedMachine.line_name} />
              <DetailRow label="Last Calibrated" value={selectedMachine.last_calibrated_at} />
            </DetailSection>
            <DetailSection title="Inspection Telemetry">
              <DetailRow label="Units Inspected" value={selectedMachine.inspected} />
              <DetailRow label="Confirmed Defects" value={selectedMachine.defective} />
              <DetailRow label="Observed Defect Rate" value={`${selectedMachine.defectRatePct}%`} />
            </DetailSection>
            <DetailSection title={`Maintenance Records (${selectedMachine.logs.length})`}>
              {selectedMachine.logs.length === 0 ? (
                <p className="text-xs text-[#556068]">No maintenance logs recorded.</p>
              ) : (
                <div className="space-y-2">
                  {selectedMachine.logs.map((log) => (
                    <div key={log.id} className="qg-surface p-3 space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[#29343A]">{log.maintenance_type}</span>
                        <span className="font-mono-tech text-[11px] text-[#556068]">{log.maintenance_date}</span>
                      </div>
                      <div className="text-[11px] text-[#556068]">
                        Technician: {log.technician}
                        {log.downtime_hours !== undefined ? ` · Downtime: ${log.downtime_hours} hrs` : ""}
                      </div>
                      <p className="text-xs text-[#29343A]">{log.notes}</p>
                    </div>
                  ))}
                </div>
              )}
            </DetailSection>
          </>
        )}
      </RecordDetailDrawer>

      <RecordDetailDrawer
        open={Boolean(selectedLog)}
        onClose={() => setSelectedLog(null)}
        title={selectedLog?.maintenance_type || "Maintenance Record"}
        subtitle={selectedLog ? `${selectedLog.machine_code} · ${selectedLog.maintenance_date}` : undefined}
        footer={
          <button
            type="button"
            onClick={() => {
              setSelectedLog(null);
              router.push("/machines?view=registry");
            }}
            className="qg-btn-peach px-3.5 py-1.5 text-xs cursor-pointer"
          >
            Open Machine Registry
          </button>
        }
      >
        {selectedLog && (
          <>
            <DetailSection title="Maintenance Summary">
              <DetailRow label="Machine" value={`${selectedLog.machine_code} (${selectedLog.machine_name})`} />
              <DetailRow label="Service Type" value={selectedLog.maintenance_type} />
              <DetailRow label="Technician" value={selectedLog.technician} />
              <DetailRow label="Service Date" value={selectedLog.maintenance_date} />
              <DetailRow
                label="Downtime"
                value={selectedLog.downtime_hours !== undefined ? `${selectedLog.downtime_hours} hrs` : "—"}
              />
            </DetailSection>
            <DetailSection title="Work Order Notes">
              <p className="text-xs text-[#29343A] leading-relaxed qg-surface p-3">{selectedLog.notes}</p>
            </DetailSection>
          </>
        )}
      </RecordDetailDrawer>
    </>
  );
}

export default function MachinesPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading machines...</div>}>
      <MachinesContent />
    </Suspense>
  );
}
