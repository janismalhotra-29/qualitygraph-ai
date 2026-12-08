"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Background,
  Controls,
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
  const statusBorder = data.isSource
    ? "border-[#E9A184] bg-[#FFE5D9]/55"
    : data.status === "Confirmed Defect"
    ? "border-[#D89B96] bg-[#FBF0EF]"
    : data.status === "Dispatched — Review Required" || data.status === "Under Investigation"
    ? "border-[#E9A184] bg-[#FFF4EF]"
    : data.status === "Cleared"
    ? "border-[#C6E3D7] bg-[#EDF6F2]"
    : "border-[#E8E3DF] bg-white";

  return (
    <div
      className={`w-56 rounded-lg border px-3 py-2 shadow-xs ${statusBorder} ${
        selected ? "ring-2 ring-[#B9684D]" : ""
      }`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-[#9E4F36]" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="px-1.5 py-0.5 text-[10px] font-mono-tech uppercase bg-[#29343A] text-white rounded">
          {data.kind.replace("_", " ")}
        </span>
        <span className="text-[10px] font-mono-tech font-medium text-[#4B5860] truncate">
          {data.status}
        </span>
      </div>
      <div className="text-xs font-semibold text-[#29343A] truncate">{data.title}</div>
      <div className="text-[10px] text-[#556068] truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-[#9E4F36]" />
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
  "Confirmed Defect": "bg-[#FBF0EF] text-[#9E3A33] border-[#ECCACA]",
  "Under Investigation": "bg-[#FFF4EF] text-[#9A4E36] border-[#FFE5D9]",
  "Dispatched — Review Required": "bg-[#FDF5EA] text-[#9C5E14] border-[#EDD3B0]",
  "Awaiting Inspection": "bg-[#FDF5EA] text-[#9C5E14] border-[#EDD3B0]",
  "Potentially Exposed": "bg-[#FFF4EF] text-[#9A4E36] border-[#FFE5D9]",
  Cleared: "bg-[#EDF6F2] text-[#2E6F56] border-[#C6E3D7]",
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
      <div className="qg-panel p-4 flex flex-wrap items-center gap-3">
        <Network className="w-4 h-4 text-[#9E4F36]" />
        <label htmlFor="blast-source-type" className="text-xs font-semibold text-[#29343A]">Suspected Source Type:</label>
        <select
          id="blast-source-type"
          value={sourceType}
          onChange={(e) => {
            setSourceType(e.target.value);
            setSourceId("");
          }}
          className="qg-input text-xs px-2.5 py-1.5"
        >
          <option value="material_lot">Material Lot</option>
          <option value="supplier">Supplier</option>
          <option value="machine">Machine</option>
          <option value="production_batch">Production Batch</option>
          <option value="shift">Production Shift</option>
        </select>

        <label htmlFor="blast-source-id" className="text-xs font-semibold text-[#29343A]">Entity:</label>
        <select
          id="blast-source-id"
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          className="qg-input text-xs font-mono-tech px-2.5 py-1.5 min-w-[230px]"
        >
          {entityOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="bg-[#FFF4EF] border border-[#E9A184]/60 rounded-lg px-4 py-2.5 text-xs text-[#29343A] flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-[#9E4F36]" />
            <div>
              <span className="font-semibold">Exposure &amp; Uncertainty Audit: </span>
              {data.uncertainty_report.note} Uninspected units in scope:{" "}
              <span className="font-mono-tech font-semibold text-[#29343A]">
                {data.uncertainty_report.uninspected_units_total}
              </span>
              {data.uncertainty_report.missing_links.length > 0 && (
                <span className="block mt-1 text-[#9E4F36] font-medium">
                  Missing lineage links detected: {data.uncertainty_report.missing_links.join(" | ")}
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="qg-panel p-3">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Affected Batches</div>
              <div className="text-xl font-mono-tech font-semibold text-[#29343A] mt-1">
                {data.summary.affected_batches_count}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Linked Products</div>
              <div className="text-xl font-mono-tech font-semibold text-[#29343A] mt-1">
                {data.summary.linked_products_count}
              </div>
            </div>
            <div className="qg-panel border-l-4 border-l-[#E9A184] p-3">
              <div className="text-[10px] font-mono-tech text-[#9E4F36] uppercase">Confirmed Defects</div>
              <div className="text-xl font-mono-tech font-semibold text-[#9E4F36] mt-1">
                {data.summary.confirmed_defective_count}
              </div>
            </div>
            <div className="qg-panel border-l-4 border-l-[#2E6F56] p-3">
              <div className="text-[10px] font-mono-tech text-[#2E6F56] uppercase">Inspected Cleared</div>
              <div className="text-xl font-mono-tech font-semibold text-[#2E6F56] mt-1">
                {data.summary.inspected_and_cleared_quantity}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-[10px] font-mono-tech text-[#426B82] uppercase">Uninspected Qty</div>
              <div className="text-xl font-mono-tech font-semibold text-[#426B82] mt-1">
                {data.summary.uninspected_quantity}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-[10px] font-mono-tech text-[#556068] uppercase">Dispatched Qty</div>
              <div className="text-xl font-mono-tech font-semibold text-[#9C5E14] mt-1">
                {data.summary.dispatched_quantity}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              role="region"
              aria-label="Downstream blast radius lineage graph"
              className="lg:col-span-8 h-[460px] bg-[#FAF9F7] border border-[#E8E3DF] rounded-lg overflow-hidden relative"
            >
              {loading && (
                <div role="status" aria-live="polite" className="absolute inset-0 z-10 bg-white/80 flex items-center justify-center text-xs font-mono-tech text-[#29343A]">
                  Tracing Production Blast Radius...
                </div>
              )}
              <ReactFlow
                nodes={data.graph.nodes}
                edges={data.graph.edges.map((e) => ({
                  ...e,
                  labelStyle: { fontSize: 9, fill: "#4B5860", fontWeight: 500 },
                  labelBgStyle: { fill: "#FFFFFF", fillOpacity: 0.92 },
                  labelBgPadding: [4, 2] as [number, number],
                  labelBgBorderRadius: 3,
                  style: { stroke: e.animated ? "#B9684D" : "#78838A", strokeWidth: e.animated ? 1.8 : 1.2 },
                }))}
                nodeTypes={nodeTypes}
                fitView
                onNodeClick={(_evt, node) => setSelectedNode(node)}
              >
                <Background gap={18} size={1} color="#DDD8D2" />
                <Controls />
              </ReactFlow>
            </div>

            <div className="lg:col-span-4 qg-panel p-4 space-y-3">
              <h2 className="text-sm font-semibold text-[#29343A] border-b border-[#E8E3DF] pb-2">
                Node Production Record &amp; Evidence
              </h2>
              {!selectedNode ? (
                <p className="text-xs text-[#556068]">
                  Click any node in the Blast Radius graph to open its corresponding production record and relationship
                  evidence.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-[10px] font-mono-tech uppercase text-[#9E4F36]">
                      {selectedNode.data.kind.replace("_", " ")} · {selectedNode.data.code}
                    </div>
                    <div className="text-sm font-semibold text-[#29343A] mt-0.5">
                      {selectedNode.data.title}
                    </div>
                    <div className="text-[11px] text-[#556068]">{selectedNode.data.subtitle}</div>
                  </div>

                  <div className="bg-[#FFF4EF] border border-[#FFE5D9] rounded-md p-2.5 text-[11px] text-[#29343A]">
                    <span className="font-semibold block mb-0.5">Relationship Evidence:</span>
                    {selectedNode.data.evidence}
                  </div>

                  <div className="qg-surface p-2.5 space-y-1 max-h-56 overflow-y-auto">
                    {Object.entries(selectedNode.data.record || {}).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 text-[11px]">
                        <span className="text-[#556068] capitalize">{k.replace(/_/g, " ")}</span>
                        <span className="font-mono-tech text-[#29343A] text-right truncate max-w-[170px]">
                          {Array.isArray(v) ? v.join(" → ") : String(v)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[#E8E3DF] bg-[#FAF9F7] flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#29343A] flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-[#9E4F36]" /> Downstream Affected Batch Traceability
              </h2>
              <span className="text-xs font-mono-tech text-[#556068]">Source: {data.source.code}</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2.5 px-3">Batch ID</th>
                    <th className="py-2.5 px-3">Suspected Source</th>
                    <th className="py-2.5 px-3">Linked</th>
                    <th className="py-2.5 px-3">Defects</th>
                    <th className="py-2.5 px-3">Cleared</th>
                    <th className="py-2.5 px-3">Uninspected</th>
                    <th className="py-2.5 px-3">Dispatched</th>
                    <th className="py-2.5 px-3">Explicit Status</th>
                    <th className="py-2.5 px-3">Inclusion Evidence</th>
                  </tr>
                </thead>
                <tbody>
                  {data.affected_batches.map((b) => (
                    <tr key={b.batch_id} className="qg-table-row">
                      <td className="py-2.5 px-3 font-mono-tech font-semibold text-[#29343A]">
                        {b.batch_code}
                        <div className="text-[10px] font-normal text-[#556068]">
                          {b.material_lot_code} · {b.machine_code}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#4B5860]">{b.connected_suspected_source}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#29343A]">{b.linked_products_count}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#9E4F36] font-semibold">
                        {b.confirmed_defective_product_count}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#2E6F56]">
                        {b.inspected_and_cleared_quantity}
                      </td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#426B82]">{b.uninspected_quantity}</td>
                      <td className="py-2.5 px-3 font-mono-tech text-[#9C5E14]">{b.dispatched_quantity}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-[10px] font-mono-tech font-medium border rounded whitespace-nowrap ${
                            STATUS_BADGE_CLS[b.explicit_status] || "bg-[#F3F1ED] text-[#4B5860] border-[#E8E3DF]"
                          }`}
                        >
                          {b.explicit_status}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-[11px] text-[#556068] max-w-xs">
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
