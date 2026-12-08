"use client";

import React, { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircle2, FileText, LayoutDashboard, Plus, ShieldCheck, Sliders } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { DataModuleLayout } from "@/components/DataModuleLayout";
import { DetailRow, DetailSection, RecordDetailDrawer } from "@/components/RecordDetailDrawer";
import { StatusBadge } from "@/components/StatusBadge";
import { TablePagination } from "@/components/TablePagination";
import { FeatureBreadcrumb, FeatureOptionHub } from "@/components/FeatureHub";

interface ActionItem {
  id: string;
  investigation_id: string;
  title: string;
  owner: string;
  due_date: string;
  status: string;
  action_type: string;
  notes: string;
}

type ActionView = "hub" | "overview" | "register" | "tracking" | "completed";
const PAGE_SIZE = 8;

function CorrectiveActionsContent() {
  const searchParams = useSearchParams();
  const rawView = searchParams.get("view");
  const viewMode: ActionView =
    rawView === "overview" || rawView === "register" || rawView === "tracking" || rawView === "completed"
      ? rawView
      : "hub";

  const { factoryId, activeFactory, refreshTick, triggerRefresh } = useFactory();
  const [actions, setActions] = useState<ActionItem[]>([]);
  const [investigations, setInvestigations] = useState<Array<{ id: string; title: string }>>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sortBy, setSortBy] = useState<"due" | "status">("due");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<ActionItem | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [invId, setInvId] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newOwner, setNewOwner] = useState("M. Patil (QC Lead)");
  const [newDue, setNewDue] = useState("2026-12-08");
  const [newType, setNewType] = useState("Containment & Inspection");
  const [newNotes, setNewNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [invList, report] = await Promise.all([
        apiFetch<Array<{ id: string; title: string }>>(
          `/api/investigations?factory_id=${encodeURIComponent(factoryId)}`
        ),
        apiFetch<{ corrective_actions: ActionItem[] }>(
          `/api/reports/investigation?factory_id=${encodeURIComponent(factoryId)}`
        ),
      ]);
      setInvestigations(invList);
      if (invList.length > 0 && (!invId || !invList.some((i) => i.id === invId))) {
        setInvId(invList[0].id);
      }
      setActions(report.corrective_actions);
      setSelected((prev) =>
        prev ? report.corrective_actions.find((a) => a.id === prev.id) || null : null
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load corrective actions.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, invId]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  useEffect(() => {
    setPage(1);
    setSelected(null);
  }, [factoryId, search, statusFilter, categoryFilter, sortBy, viewMode]);

  const updateActionStatus = async (id: string, nextStatus: string) => {
    try {
      await apiFetch(`/api/actions/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ factory_id: factoryId, status: nextStatus }),
      });
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update action status.");
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invId || !newTitle.trim() || !newNotes.trim()) return;
    setSaving(true);
    try {
      await apiFetch("/api/actions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          factory_id: factoryId,
          investigation_id: invId,
          title: newTitle.trim(),
          owner: newOwner.trim(),
          due_date: newDue,
          action_type: newType,
          notes: newNotes.trim(),
        }),
      });
      setNewTitle("");
      setNewNotes("");
      setCreateOpen(false);
      triggerRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to add corrective action.");
    } finally {
      setSaving(false);
    }
  };

  const pendingCount = actions.filter((a) => a.status === "pending").length;
  const inProgressCount = actions.filter((a) => a.status === "in_progress").length;
  const verifiedCount = actions.filter((a) => a.status === "verified").length;

  // Step 1: Feature Hub first
  if (viewMode === "hub") {
    return (
      <FeatureOptionHub
        categoryTag="Corrective Actions"
        title="Corrective Actions"
        description={`Select an action workflow for ${activeFactory?.name ?? "selected plant"} to review containment metrics, manage the register, or track verified completions.`}
        summaryBadge={`${actions.length} actions`}
        footerNote={
          <Link href="/reports" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5 text-[#9E4F36]" /> Audit Reports &amp; Exports
          </Link>
        }
        options={[
          {
            id: "overview",
            title: "Action Overview",
            description: "Summary of open containment owners, due dates, and completion status counts.",
            href: "/actions?view=overview",
            meta: `${actions.length} total`,
            icon: LayoutDashboard,
          },
          {
            id: "register",
            title: "Action Register",
            description: "Full corrective action ledger with creation form, filtering, and detail drawer.",
            href: "/actions?view=register",
            meta: `${actions.length} records`,
            icon: CheckCircle2,
          },
          {
            id: "tracking",
            title: "Action Tracking",
            description: "Focused queue of pending and in-progress actions awaiting verification sign-off.",
            href: "/actions?view=tracking",
            meta: `${pendingCount + inProgressCount} open`,
            icon: Sliders,
          },
          {
            id: "completed",
            title: "Completed Actions",
            description: "Verified containment and corrective closures confirmed on the shop floor.",
            href: "/actions?view=completed",
            meta: `${verifiedCount} verified`,
            icon: ShieldCheck,
          },
        ]}
      />
    );
  }

  if (viewMode === "overview") {
    return (
      <div className="space-y-4">
        <FeatureBreadcrumb
          sectionLabel="Corrective Actions"
          sectionHref="/actions"
          currentLabel="Action Overview"
        />
        <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">Action Overview</h1>
            <p className="text-xs text-[#556068] mt-0.5">
              Containment execution status across investigations at {activeFactory?.name ?? "plant"}.
            </p>
          </div>
          <Link href="/actions?view=register" className="qg-btn-peach px-3.5 py-2 text-xs">
            Open Action Register →
          </Link>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Total Actions</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#29343A]">{actions.length}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Pending Execution</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9C5E14]">{pendingCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">In Progress</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#9E4F36]">{inProgressCount}</div>
          </div>
          <div className="qg-panel p-4">
            <div className="text-[11px] font-mono-tech uppercase text-[#556068]">Verified Complete</div>
            <div className="mt-1.5 text-2xl font-mono-tech font-semibold text-[#2E6F56]">{verifiedCount}</div>
          </div>
        </div>
      </div>
    );
  }

  const baseActions =
    viewMode === "completed"
      ? actions.filter((a) => a.status === "verified")
      : viewMode === "tracking"
      ? actions.filter((a) => a.status !== "verified")
      : actions;

  const categories = Array.from(new Set(actions.map((a) => a.action_type))).sort();

  const filtered = baseActions
    .filter((a) => (statusFilter === "all" ? true : a.status === statusFilter))
    .filter((a) => (categoryFilter === "all" ? true : a.action_type === categoryFilter))
    .filter(
      (a) =>
        !search.trim() ||
        a.title.toLowerCase().includes(search.toLowerCase()) ||
        a.owner.toLowerCase().includes(search.toLowerCase()) ||
        a.action_type.toLowerCase().includes(search.toLowerCase())
    )
    .sort((a, b) =>
      sortBy === "due" ? a.due_date.localeCompare(b.due_date) : a.status.localeCompare(b.status)
    );

  const paged = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const viewTitle =
    viewMode === "tracking"
      ? "Action Tracking"
      : viewMode === "completed"
      ? "Completed Actions"
      : "Action Register";

  return (
    <>
      <DataModuleLayout
        breadcrumb={
          <FeatureBreadcrumb
            sectionLabel="Corrective Actions"
            sectionHref="/actions"
            currentLabel={viewTitle}
          />
        }
        title={viewTitle}
        description={
          viewMode === "tracking"
            ? `Active owner follow-ups, due dates, and verification at ${activeFactory?.name ?? "plant"}.`
            : viewMode === "completed"
            ? `Verified corrective action closures logged at ${activeFactory?.name ?? "plant"}.`
            : `Containment & corrective action directory linked to investigations at ${activeFactory?.name ?? "plant"}.`
        }
        recordCountLabel={`${filtered.length} actions`}
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search action title, owner, or category..."
        hasActiveFilters={Boolean(search || statusFilter !== "all" || categoryFilter !== "all")}
        onResetFilters={() => {
          setSearch("");
          setStatusFilter("all");
          setCategoryFilter("all");
        }}
        filters={
          <>
            {viewMode === "register" && (
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter by action status"
                className="qg-input text-xs px-2.5 py-1.5"
              >
                <option value="all">All Action Statuses</option>
                <option value="pending">Pending</option>
                <option value="in_progress">In Progress</option>
                <option value="verified">Verified</option>
              </select>
            )}
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              aria-label="Filter by action category"
              className="qg-input text-xs px-2.5 py-1.5"
            >
              <option value="all">All Categories</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </>
        }
        sortControl={
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as "due" | "status")}
            aria-label="Sort corrective actions"
            className="qg-input text-xs px-2.5 py-1.5"
          >
            <option value="due">Sort: Due Date</option>
            <option value="status">Sort: Status</option>
          </select>
        }
        primaryAction={
          viewMode !== "completed" ? (
            <button
              type="button"
              onClick={() => setCreateOpen((v) => !v)}
              className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-[#9E4F36]" /> New Action
            </button>
          ) : (
            <Link href="/reports" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
              <FileText className="w-3.5 h-3.5 text-[#9E4F36]" /> Audit Dossier
            </Link>
          )
        }
        error={error}
      >
        {createOpen && (
          <form onSubmit={handleCreate} className="p-4 border-b border-[#E8E3DF] bg-[#FFF4EF]/60 space-y-3 text-xs">
            <div className="font-semibold text-[#29343A]">Assign Corrective Action</div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                required
                aria-label="Action title"
                placeholder="Action title..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                className="qg-input md:col-span-2 px-2.5 py-1.5"
              />
              <input
                type="text"
                required
                aria-label="Action owner"
                placeholder="Owner"
                value={newOwner}
                onChange={(e) => setNewOwner(e.target.value)}
                className="qg-input px-2.5 py-1.5"
              />
              <input
                type="date"
                required
                aria-label="Due date"
                value={newDue}
                onChange={(e) => setNewDue(e.target.value)}
                className="qg-input px-2.5 py-1.5 font-mono-tech"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <select aria-label="Linked investigation" value={invId} onChange={(e) => setInvId(e.target.value)} className="qg-input px-2.5 py-1.5">
                {investigations.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
              </select>
              <select aria-label="Action type" value={newType} onChange={(e) => setNewType(e.target.value)} className="qg-input px-2.5 py-1.5">
                <option value="Containment & Inspection">Containment &amp; Inspection</option>
                <option value="Machine Maintenance">Machine Maintenance</option>
                <option value="Supplier Corrective Action (SCAR)">Supplier Corrective Action (SCAR)</option>
                <option value="Process Parameter Update">Process Parameter Update</option>
              </select>
              <input
                type="text"
                required
                aria-label="Verification instructions"
                placeholder="Verification instructions..."
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                className="qg-input flex-1 px-2.5 py-1.5"
              />
              <button
                type="submit"
                disabled={saving}
                className="qg-btn-primary px-4 py-1.5 cursor-pointer"
              >
                {saving ? "Saving..." : "Save Action"}
              </button>
            </div>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="qg-table-head">
              <tr>
                <th className="py-3 px-4 font-semibold">Corrective Action</th>
                <th className="py-3 px-4 font-semibold">Category</th>
                <th className="py-3 px-4 font-semibold">Owner</th>
                <th className="py-3 px-4 font-semibold">Due Date</th>
                <th className="py-3 px-4 font-semibold">Status</th>
                <th className="py-3 px-4 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E8E3DF]">
              {loading && actions.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#556068]">
                    Loading corrective actions...
                  </td>
                </tr>
              ) : paged.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-[#556068]">
                    No corrective actions match your filters.
                  </td>
                </tr>
              ) : (
                paged.map((a) => (
                  <tr
                    key={a.id}
                    tabIndex={0}
                    aria-selected={selected?.id === a.id}
                    onClick={() => setSelected(a)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelected(a);
                      }
                    }}
                    className={`qg-table-row cursor-pointer ${selected?.id === a.id ? "qg-table-row-selected" : ""}`}
                  >
                    <td className="py-2.5 px-4 font-medium text-[#29343A] max-w-md">{a.title}</td>
                    <td className="py-2.5 px-4 text-[#556068]">{a.action_type}</td>
                    <td className="py-2.5 px-4 text-[#29343A]">{a.owner}</td>
                    <td className="py-2.5 px-4 font-mono-tech text-[#556068]">{a.due_date}</td>
                    <td className="py-2.5 px-4">
                      <StatusBadge value={a.status} />
                    </td>
                    <td className="py-2.5 px-4 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const next =
                            a.status === "pending"
                              ? "in_progress"
                              : a.status === "in_progress"
                              ? "verified"
                              : "pending";
                          void updateActionStatus(a.id, next);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded border border-[#E9A184] bg-[#FFE5D9] text-[#29343A] cursor-pointer"
                      >
                        <CheckCircle2 className="w-3 h-3 text-[#9E4F36]" /> Advance
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSelected(a);
                        }}
                        className="px-2.5 py-1 text-[11px] font-medium rounded border border-[#E8E3DF] bg-white hover:bg-[#FFF4EF] text-[#29343A] cursor-pointer"
                      >
                        Details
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
          itemLabel="actions"
        />
      </DataModuleLayout>

      <RecordDetailDrawer
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={selected?.title || "Corrective Action"}
        subtitle={selected?.action_type}
        badge={selected && <StatusBadge value={selected.status} />}
        footer={
          selected && (
            <Link href="/reports#corrective-actions" className="qg-btn-primary px-3.5 py-1.5 text-xs">
              View Investigation Dossier
            </Link>
          )
        }
      >
        {selected && (
          <>
            <DetailSection title="Action Details">
              <DetailRow label="Category" value={selected.action_type} />
              <DetailRow label="Assigned Owner" value={selected.owner} />
              <DetailRow label="Due Date" value={selected.due_date} />
            </DetailSection>
            <DetailSection title="Verification Instructions">
              <p className="text-xs text-[#29343A] leading-relaxed qg-surface p-3">{selected.notes}</p>
            </DetailSection>
            <DetailSection title="Update Action Status">
              <div className="grid grid-cols-1 gap-1.5 pt-1">
                {[
                  { val: "pending", label: "Pending execution" },
                  { val: "in_progress", label: "In progress" },
                  { val: "verified", label: "Verified complete" },
                ].map((opt) => (
                  <button
                    key={opt.val}
                    type="button"
                    disabled={selected.status === opt.val}
                    onClick={() => void updateActionStatus(selected.id, opt.val)}
                    className={`text-left px-3 py-2 text-xs rounded-md border cursor-pointer ${
                      selected.status === opt.val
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

export default function CorrectiveActionsPage() {
  return (
    <Suspense fallback={<div className="qg-panel p-8 text-xs text-[#556068]">Loading corrective actions...</div>}>
      <CorrectiveActionsContent />
    </Suspense>
  );
}
