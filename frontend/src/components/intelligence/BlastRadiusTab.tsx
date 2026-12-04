"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Background,
  Controls,
  Edge,
  Handle,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { AlertTriangle, Info, Network } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";

interface BlastNodeData extends Record<string, unknown> {
  id: string;
  kind: string;
  code: string;
  title: string;
  subtitle: string;
  status: string;
  isSource: boolean;
  record: Record<string, unknown>;
  evidence: string;
}

function BlastNodeComponent({ data, selected }: NodeProps<Node<BlastNodeData>>) {
  const statusBorder =
    data.isSource
      ? "border-[#0e6ba8] bg-sky-50"
      : data.status === "Confirmed Defect"
      ? "border-red-500 bg-red-50"
      : data.status === "Dispatched — Review Required" || data.status === "Under Investigation"
      ? "border-amber-500 bg-amber-50"
      : data.status === "Cleared"
      ? "border-emerald-500 bg-emerald-50/70"
      : "border-slate-300 bg-white";

  return (
    <div
      className={`w-56 rounded-sm border-2 px-3 py-2 shadow-xs ${statusBorder} ${
        selected ? "ring-2 ring-[#0e6ba8]" : ""
      }`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-slate-500" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="px-1.5 py-0.5 text-[9px] font-mono-tech uppercase bg-[#161b22] text-white rounded-sm">
          {data.kind.replace("_", " ")}
        </span>
        <span className="text-[10px] font-mono-tech font-medium text-slate-700 truncate">
          {data.status}
        </span>
      </div>
      <div className="text-xs font-semibold text-slate-900 truncate">{data.title}</div>
      <div className="text-[10px] text-slate-600 truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-slate-500" />
    </div>
  );
}

const nodeTypes = { blastNode: BlastNodeComponent };

interface BlastBatchRow {
  batch_id: string;
  batch_code: string;
  product_name: string;
  production_date: string;
  shift: string;
  connected_suspected_source: string;
  material_lot_code: string;
  machine_code: string;
  linked_products_count: number;
  inspected_count: number;
  confirmed_defective_product_count: number;
  uninspected_quantity: number;
  inspected_and_cleared_quantity: number;
  dispatched_quantity: number;
  dispatch_status: string;
  explicit_status: string;
  lineage_path: string[];
  evidence_reasons: string[];
}

interface BlastRadiusResponse {
  source: { source_type: string; source_id: string; code: string; label: string };
  summary: {
    affected_batches_count: number;
    linked_products_count: number;
    inspected_count: number;
    confirmed_defective_count: number;
    uninspected_quantity: number;
    inspected_and_cleared_quantity: number;
    dispatched_quantity: number;
    batches_with_zero_inspections: number;
  };
  uncertainty_report: {
    has_uncertainty: boolean;
    uninspected_units_total: number;
    batches_with_zero_inspections: number;
    missing_links: string[];
    note: string;
  };
  affected_batches: BlastBatchRow[];
  graph: {
    nodes: Node<BlastNodeData>[];
    edges: Array<{ id: string; source: string; target: string; label?: string; animated?: boolean }>;
  };
}

const STATUS_BADGE_CLS: Record<string, string> = {
  "Confirmed Defect": "bg-red-50 text-red-800 border-red-200",
  "Under Investigation": "bg-sky-50 text-sky-800 border-sky-200",
  "Dispatched — Review Required": "bg-amber-50 text-amber-800 border-amber-200",
  "Awaiting Inspection": "bg-indigo-50 text-indigo-800 border-indigo-200",
  "Potentially Exposed": "bg-amber-50 text-amber-800 border-amber-200",
  Cleared: "bg-emerald-50 text-emerald-800 border-emerald-200",
};

export function BlastRadiusTab() {
  const { factoryId, refreshTick } = useFactory();
  const [sourceType, setSourceType] = useState<string>("material_lot");
  const [sourceId, setSourceId] = useState<string>("");
  const [context, setContext] = useState<{
    suppliers: Array<{ id: string; supplier_code: string; name: string }>;
    material_lots: Array<{ id: string; lot_code: string; grade: string }>;
    batches: Array<{ id: string; batch_code: string; product_name: string }>;
    machines: Array<{ id: string; machine_code: string; name: string }>;
  } | null>(null);

  const [data, setData] = useState<BlastRadiusResponse | null>(null);
  const [selectedNode, setSelectedNode] = useState<Node<BlastNodeData> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSourceId("");
    setSelectedNode(null);
    setData(null);
  }, [factoryId]);

  const loadContext = useCallback(async () => {
    try {
      const ctx = await apiFetch<{
        suppliers: Array<{ id: string; supplier_code: string; name: string }>;
        material_lots: Array<{ id: string; lot_code: string; grade: string }>;
        batches: Array<{ id: string; batch_code: string; product_name: string }>;
        machines: Array<{ id: string; machine_code: string; name: string }>;
      }>(`/api/factory/${encodeURIComponent(factoryId)}/context`);
      setContext(ctx);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load factory entities.");
    }
  }, [factoryId]);

  useEffect(() => {
    void loadContext();
  }, [loadContext, refreshTick]);

  const entityOptions = React.useMemo(() => {
    if (!context) return [];
    if (sourceType === "supplier") {
      return context.suppliers.map((s) => ({ id: s.id, label: `${s.supplier_code} — ${s.name}` }));
    }
    if (sourceType === "material_lot") {
      return context.material_lots.map((l) => ({ id: l.id, label: `${l.lot_code} (${l.grade})` }));
    }
    if (sourceType === "production_batch") {
      return context.batches.map((b) => ({ id: b.id, label: `${b.batch_code} (${b.product_name})` }));
    }
    if (sourceType === "machine") {
      return context.machines.map((m) => ({ id: m.id, label: `${m.machine_code} — ${m.name}` }));
    }
    return [
      { id: "Night", label: "Night Shift" },
      { id: "Swing", label: "Swing Shift" },
      { id: "Day", label: "Day Shift" },
    ];
  }, [context, sourceType]);

  useEffect(() => {
    if (entityOptions.length === 0) return;
    if (!sourceId || !entityOptions.some((o) => o.id === sourceId)) {
      const preferred =
        entityOptions.find((o) => o.id === "lot_al_09b" || o.id === "mch_cnc_b") || entityOptions[0];
      setSourceId(preferred.id);
    }
  }, [entityOptions, sourceId]);

  useEffect(() => {
    if (!sourceId) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const res = await apiFetch<BlastRadiusResponse>(
          `/api/blast-radius?factory_id=${encodeURIComponent(factoryId)}&source_type=${encodeURIComponent(
            sourceType
          )}&source_id=${encodeURIComponent(sourceId)}`
        );
        if (!cancelled) {
          setData(res);
          setSelectedNode(res.graph.nodes[0] || null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Blast radius trace failed.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [factoryId, sourceType, sourceId, refreshTick]);

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="bg-white border border-[#dde2e8] rounded-sm p-4 flex flex-wrap items-center gap-3">
        <Network className="w-4 h-4 text-[#0e6ba8]" />
        <label className="text-xs font-semibold text-slate-800">Suspected Source Type:</label>
        <select
          value={sourceType}
          onChange={(e) => {
            setSourceType(e.target.value);
            setSourceId("");
          }}
          className="text-xs border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white"
        >
          <option value="material_lot">Material Lot</option>
          <option value="supplier">Supplier</option>
          <option value="machine">Machine</option>
          <option value="production_batch">Production Batch</option>
          <option value="shift">Production Shift</option>
        </select>

        <label className="text-xs font-semibold text-slate-800">Entity:</label>
        <select
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          className="text-xs font-mono-tech border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 bg-white min-w-[230px]"
        >
          {entityOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}

      {data && (
        <>
          {/* Uncertainty Banner */}
          <div className="bg-amber-50 border border-amber-200 rounded-sm px-4 py-2.5 text-xs text-amber-900 flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
            <div>
              <span className="font-semibold">Exposure & Uncertainty Audit: </span>
              {data.uncertainty_report.note} Uninspected units in scope:{" "}
              <span className="font-mono-tech font-semibold">{data.uncertainty_report.uninspected_units_total}</span>
              {data.uncertainty_report.missing_links.length > 0 && (
                <span className="block mt-1 text-red-800">
                  Missing lineage links detected: {data.uncertainty_report.missing_links.join(" | ")}
                </span>
              )}
            </div>
          </div>

          {/* Summary KPIs */}
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="bg-white border border-[#dde2e8] p-3 rounded-sm">
              <div className="text-[10px] text-slate-500 uppercase">Affected Batches</div>
              <div className="text-xl font-mono-tech font-semibold text-slate-900 mt-1">
                {data.summary.affected_batches_count}
              </div>
            </div>
            <div className="bg-white border border-[#dde2e8] p-3 rounded-sm">
              <div className="text-[10px] text-slate-500 uppercase">Linked Products</div>
              <div className="text-xl font-mono-tech font-semibold text-slate-900 mt-1">
                {data.summary.linked_products_count}
              </div>
            </div>
            <div className="bg-white border border-red-200 bg-red-50/40 p-3 rounded-sm">
              <div className="text-[10px] text-red-800 uppercase">Confirmed Defects</div>
              <div className="text-xl font-mono-tech font-semibold text-red-700 mt-1">
                {data.summary.confirmed_defective_count}
              </div>
            </div>
            <div className="bg-white border border-emerald-200 bg-emerald-50/40 p-3 rounded-sm">
              <div className="text-[10px] text-emerald-800 uppercase">Inspected Cleared</div>
              <div className="text-xl font-mono-tech font-semibold text-emerald-800 mt-1">
                {data.summary.inspected_and_cleared_quantity}
              </div>
            </div>
            <div className="bg-white border border-indigo-200 bg-indigo-50/40 p-3 rounded-sm">
              <div className="text-[10px] text-indigo-800 uppercase">Uninspected Qty</div>
              <div className="text-xl font-mono-tech font-semibold text-indigo-800 mt-1">
                {data.summary.uninspected_quantity}
              </div>
            </div>
            <div className="bg-white border border-amber-200 bg-amber-50/40 p-3 rounded-sm">
              <div className="text-[10px] text-amber-800 uppercase">Dispatched Qty</div>
              <div className="text-xl font-mono-tech font-semibold text-amber-800 mt-1">
                {data.summary.dispatched_quantity}
              </div>
            </div>
          </div>

          {/* Interactive Blast Radius Graph + Record Inspector */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-8 h-[460px] bg-white border border-[#dde2e8] rounded-sm overflow-hidden relative">
              {loading && (
                <div className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center text-xs text-slate-600">
                  Tracing NetworkX Blast Radius...
                </div>
              )}
              <ReactFlow
                nodes={data.graph.nodes}
                edges={data.graph.edges.map((e) => ({
                  ...e,
                  labelStyle: { fontSize: 9, fill: "#475569" },
                  style: { stroke: e.animated ? "#0e6ba8" : "#94a3b8", strokeWidth: e.animated ? 1.8 : 1.2 },
                }))}
                nodeTypes={nodeTypes}
                fitView
                onNodeClick={(_evt, node) => setSelectedNode(node)}
              >
                <Background gap={18} size={1} color="#e2e8f0" />
                <Controls />
              </ReactFlow>
            </div>

            <div className="lg:col-span-4 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-3">
              <h3 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
                Node Production Record & Evidence
              </h3>
              {!selectedNode ? (
                <p className="text-xs text-slate-500">
                  Click any node in the Blast Radius graph to open its corresponding production record and relationship evidence.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-[10px] font-mono-tech uppercase text-slate-500">
                      {selectedNode.data.kind.replace("_", " ")} • {selectedNode.data.code}
                    </div>
                    <div className="text-sm font-semibold text-slate-900 mt-0.5">
                      {selectedNode.data.title}
                    </div>
                    <div className="text-[11px] text-slate-600">{selectedNode.data.subtitle}</div>
                  </div>

                  <div className="bg-sky-50 border border-sky-200 rounded-sm p-2.5 text-[11px] text-sky-900">
                    <span className="font-semibold block mb-0.5">Relationship Evidence:</span>
                    {selectedNode.data.evidence}
                  </div>

                  <div className="bg-[#f8fafc] border border-slate-200 rounded-sm p-2.5 space-y-1 max-h-56 overflow-y-auto">
                    {Object.entries(selectedNode.data.record || {}).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 text-[11px]">
                        <span className="text-slate-500 capitalize">{k.replace(/_/g, " ")}</span>
                        <span className="font-mono-tech text-slate-900 text-right truncate max-w-[170px]">
                          {Array.isArray(v) ? v.join(" → ") : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Detailed Batch Blast Radius Table */}
          <div className="bg-white border border-[#dde2e8] rounded-sm overflow-hidden">
            <div className="px-4 py-3 border-b border-[#dde2e8] flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" /> Downstream Affected Batch Traceability
              </h3>
              <span className="text-xs text-slate-500">Source: {data.source.code}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-[#dde2e8] text-[11px] uppercase tracking-wider text-slate-500">
                    <th className="py-2.5 px-3 font-semibold">Batch ID</th>
                    <th className="py-2.5 px-3 font-semibold">Suspected Source</th>
                    <th className="py-2.5 px-3 font-semibold">Linked</th>
                    <th className="py-2.5 px-3 font-semibold">Defects</th>
                    <th className="py-2.5 px-3 font-semibold">Cleared</th>
                    <th className="py-2.5 px-3 font-semibold">Uninspected</th>
                    <th className="py-2.5 px-3 font-semibold">Dispatched</th>
                    <th className="py-2.5 px-3 font-semibold">Explicit Status</th>
                    <th className="py-2.5 px-3 font-semibold">Inclusion Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {data.affected_batches.map((b) => (
                    <tr key={b.batch_id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-3 font-mono-tech font-semibold text-slate-900">
                        {b.batch_code}
                        <div className="text-[10px] font-normal text-slate-500">{b.material_lot_code} • {b.machine_code}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-700">{b.connected_suspected_source}</td>
                      <td className="py-2.5 px-3 font-mono-tech">{b.linked_products_count}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-red-700 font-semibold">
                        {b.confirmed_defective_product_count}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-emerald-700">
                        {b.inspected_and_cleared_quantity}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-indigo-700">{b.uninspected_quantity}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-amber-800">{b.dispatched_quantity}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[10px] font-medium border rounded-sm whitespace-nowrap ${
                            STATUS_BADGE_CLS[b.explicit_status] || "bg-slate-100 text-slate-700 border-slate-200"
                          }`}
                        >
                          {b.explicit_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-slate-600 max-w-xs">
                        {b.evidence_reasons[0]}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
