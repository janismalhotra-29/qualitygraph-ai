"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
import { MAX_ON_MAP } from "@/engine/blastRadius";
import { displayDate } from "@/engine/dates";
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

const KIND_WORDS: Record<string, string> = { material_lot: "lot", production_batch: "batch", inventory: "stock" };

function BlastNodeComponent({ data, selected }: NodeProps<Node<BlastNodeData>>) {
  const statusBorder = data.isSource
    ? "border-signal-line bg-signal/55"
    : data.status === "Confirmed Defect"
    ? "border-fault-line bg-fault-wash"
    : data.status === "Dispatched — Review Required" || data.status === "Under Investigation"
    ? "border-link/30 bg-wash"
    : data.status === "Cleared"
    ? "border-ok-line bg-ok-wash"
    : "border-line bg-white";

  return (
    <div
      className={`w-56 rounded-lg border px-3 py-2 shadow-xs ${statusBorder} ${
        selected ? "ring-2 ring-link" : ""
      }`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-link" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span className="px-1.5 py-0.5 text-2xs font-data bg-ink text-white rounded">
          {KIND_WORDS[data.kind] ?? data.kind}
        </span>
        <span className="text-2xs font-data font-medium text-muted truncate">
          {statusWords(data.status)}
        </span>
      </div>
      <div className="text-xs font-semibold text-ink truncate">{data.title}</div>
      <div className="text-2xs text-muted truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-link" />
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

/** The words shown for the trace's own statuses and record fields. Fields without a label stay hidden. */
const STATUS_WORDS: Record<string, string> = {
  "Suspected Source": "Start here",
  "Upstream Supplier": "Supplier",
  "Material Lot": "Material lot",
  "Production Machine": "Machine",
  "Confirmed Defect": "Defective",
  "Under Investigation": "Under investigation",
  "Dispatched — Review Required": "Shipped, tell customer",
  "Awaiting Inspection": "Needs inspection",
  "Potentially Exposed": "Possibly affected",
};
const statusWords = (status: string) => STATUS_WORDS[status] ?? status;

const FIELD_LABELS: Record<string, string> = {
  region: "Region",
  tier: "Rating",
  specialty: "Supplies",
  material_type: "Material",
  grade: "Grade",
  received_date: "Received",
  certificate_status: "Certificate",
  machine_type: "Type",
  last_calibrated_at: "Last calibrated",
  maintenance_events: "Services on record",
  production_date: "Made on",
  shift: "Shift",
  material_lot_code: "Material lot",
  supplier_name: "Supplier",
  machine_code: "Machine",
  linked_products_count: "Parts made",
  confirmed_defective_product_count: "Defective",
  confirmed_defective: "Defective",
  inspected_and_cleared_quantity: "Passed",
  inspected_and_cleared: "Passed",
  uninspected_quantity: "Not inspected",
  dispatched_quantity: "Shipped",
};

const STATUS_BADGE_CLS: Record<string, string> = {
  "Confirmed Defect": "bg-fault-wash text-fault border-fault-line",
  "Under Investigation": "bg-wash text-link border-signal",
  "Dispatched — Review Required": "bg-warn-wash text-warn border-warn-line",
  "Awaiting Inspection": "bg-warn-wash text-warn border-warn-line",
  "Potentially Exposed": "bg-wash text-link border-signal",
  Cleared: "bg-ok-wash text-ok border-ok-line",
};

const named = (code: string, name: string) => (code === name || name === "Not recorded" ? code : `${code} (${name})`);

export function BlastRadiusTab() {
  const { factoryId, refreshTick } = useFactory();
  /** What the user picked. Forgotten when another plant is selected. */
  const [picked, setPicked] = useState<{ plantId: string; type: string; id: string } | null>(null);
  const [loaded, setContext] = useState<{
    plantId: string;
    suspect: { type: string; id: string } | null;
    shifts: string[];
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
    setSelectedNode(null);
    setData(null);
  }, [factoryId]);

  const request = useRef(0);
  const loadContext = useCallback(async () => {
    const mine = ++request.current;
    try {
      const ctx = await apiFetch<{
        suspect: { type: string; id: string } | null;
        shifts: string[];
        suppliers: Array<{ id: string; supplier_code: string; name: string }>;
        material_lots: Array<{ id: string; lot_code: string; grade: string }>;
        batches: Array<{ id: string; batch_code: string; product_name: string }>;
        machines: Array<{ id: string; machine_code: string; name: string }>;
      }>(`/api/factory/${encodeURIComponent(factoryId)}/context`);
      // Another plant or filter was chosen while this one loaded.
      if (mine !== request.current) return;
      setContext({ ...ctx, plantId: factoryId });
    } catch (err) {
      setError(err instanceof Error ? err.message : "The plant records could not be loaded.");
    }
  }, [factoryId]);

  useEffect(() => {
    void loadContext();
  }, [loadContext, refreshTick]);

  const context = loaded?.plantId === factoryId ? loaded : null;
  const own = picked?.plantId === factoryId ? picked : null;
  // Starts from the suspect. Without one, from a lot, or from a machine when no lots are on record.
  const sourceType = own?.type ?? context?.suspect?.type ?? (context?.material_lots.length === 0 ? "machine" : "material_lot");

  const entityOptions = React.useMemo(() => {
    if (!context) return [];
    if (sourceType === "supplier") {
      return context.suppliers.map((s) => ({ id: s.id, label: named(s.supplier_code, s.name) }));
    }
    if (sourceType === "material_lot") {
      return context.material_lots.map((l) => ({ id: l.id, label: named(l.lot_code, l.grade) }));
    }
    if (sourceType === "production_batch") {
      return context.batches.map((b) => ({ id: b.id, label: `${b.batch_code} (${b.product_name})` }));
    }
    if (sourceType === "machine") {
      return context.machines.map((m) => ({ id: m.id, label: named(m.machine_code, m.name) }));
    }
    return context.shifts.map((shift) => ({ id: shift, label: `${shift} shift` }));
  }, [context, sourceType]);

  const isOption = (id: string | undefined) => entityOptions.some((o) => o.id === id);
  const suspectId = context?.suspect?.type === sourceType ? context.suspect.id : undefined;
  const sourceId = [own?.id, suspectId].find(isOption) ?? entityOptions[0]?.id ?? "";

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
          setError(err instanceof Error ? err.message : "The trail could not be followed.");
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
        <Network className="w-4 h-4 text-link" />
        <label htmlFor="blast-source-type" className="text-xs font-semibold text-ink">Start from a</label>
        <select
          id="blast-source-type"
          value={sourceType}
          onChange={(e) => setPicked({ plantId: factoryId, type: e.target.value, id: "" })}
          className="qg-input text-xs px-2.5 py-1.5"
        >
          <option value="material_lot">Material lot</option>
          <option value="supplier">Supplier</option>
          <option value="machine">Machine</option>
          <option value="production_batch">Batch</option>
          <option value="shift">Shift</option>
        </select>

        <label htmlFor="blast-source-id" className="text-xs font-semibold text-ink">Which one?</label>
        <select
          id="blast-source-id"
          value={sourceId}
          onChange={(e) => setPicked({ plantId: factoryId, type: sourceType, id: e.target.value })}
          className="qg-input text-xs font-data px-2.5 py-1.5 min-w-[230px]"
        >
          {entityOptions.map((o) => (
            <option key={o.id} value={o.id}>
              {o.label}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="bg-wash border border-link/30 rounded-lg px-4 py-2.5 text-xs text-ink flex items-start gap-2">
            <Info className="w-4 h-4 shrink-0 mt-0.5 text-link" />
            <div>
              <span className="font-semibold">Good to know: </span>
              {data.uncertainty_report.note} Not inspected yet:{" "}
              <span className="font-data font-semibold text-ink">
                {data.uncertainty_report.uninspected_units_total}
              </span>
              {data.uncertainty_report.missing_links.length > 0 && (
                <span className="block mt-1 text-link font-medium">
                  Missing from the records: {data.uncertainty_report.missing_links.join(", ")}.
                </span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            <div className="qg-panel p-3">
              <div className="text-2xs font-data text-muted">Affected batches</div>
              <div className="text-xl font-data font-semibold text-ink mt-1">
                {data.summary.affected_batches_count}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-2xs font-data text-muted">Parts made</div>
              <div className="text-xl font-data font-semibold text-ink mt-1">
                {data.summary.linked_products_count}
              </div>
            </div>
            <div className="qg-panel border-l-4 border-l-signal-line p-3">
              <div className="text-2xs font-data text-fault">Defective</div>
              <div className="text-xl font-data font-semibold text-fault mt-1">
                {data.summary.confirmed_defective_count}
              </div>
            </div>
            <div className="qg-panel border-l-4 border-l-ok p-3">
              <div className="text-2xs font-data text-ok">Passed</div>
              <div className="text-xl font-data font-semibold text-ok mt-1">
                {data.summary.inspected_and_cleared_quantity}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-2xs font-data text-link">Not inspected</div>
              <div className="text-xl font-data font-semibold text-link mt-1">
                {data.summary.uninspected_quantity}
              </div>
            </div>
            <div className="qg-panel p-3">
              <div className="text-2xs font-data text-muted">Shipped</div>
              <div className="text-xl font-data font-semibold text-warn mt-1">
                {data.summary.dispatched_quantity}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div
              role="region"
              aria-label="Map from the source to every batch it touched"
              className="lg:col-span-8 h-[460px] bg-surface border border-line rounded-lg overflow-hidden relative"
            >
              {loading && (
                <div role="status" aria-live="polite" className="absolute inset-0 z-10 bg-white/80 flex items-center justify-center text-xs font-data text-ink">
                  Following the trail
                </div>
              )}
              <ReactFlow
                nodes={data.graph.nodes}
                edges={data.graph.edges.map((e) => ({
                  // Without the labels, which overlap where many lines meet. The boxes already say what they are.
                  id: e.id,
                  source: e.source,
                  target: e.target,
                  animated: e.animated,
                  style: { stroke: e.animated ? "var(--color-link)" : "var(--color-muted)", strokeWidth: e.animated ? 1.8 : 1.2 },
                }))}
                nodeTypes={nodeTypes}
                key={`${factoryId}:${data.source.code}`}
                fitView
                minZoom={0.1}
                onNodeClick={(_evt, node) => setSelectedNode(node)}
              >
                <Background gap={18} size={1} color="var(--color-line)" />
                <Controls />
              </ReactFlow>
            </div>

            <div className="lg:col-span-4 qg-panel p-4 space-y-3">
              <h2 className="text-sm font-semibold text-ink border-b border-line pb-2">
                Details
              </h2>
              {!selectedNode ? (
                <p className="text-xs text-muted">
                  Click a box on the map to see its details.
                </p>
              ) : (
                <div className="space-y-3 text-xs">
                  <div>
                    <div className="text-2xs font-data text-link">
                      {statusWords(selectedNode.data.status)}
                    </div>
                    <div className="text-sm font-semibold text-ink mt-0.5">
                      {selectedNode.data.title}
                    </div>
                    <div className="text-2xs text-muted">{selectedNode.data.subtitle}</div>
                  </div>

                  <div className="bg-wash border border-signal rounded-md p-2.5 text-2xs text-ink">
                    <span className="font-semibold block mb-0.5">Why it is here:</span>
                    {selectedNode.data.evidence.split(" | ").map((line) => (
                      <span key={line} className="block">{line}</span>
                    ))}
                  </div>

                  <div className="qg-surface p-2.5 space-y-1 max-h-56 overflow-y-auto">
                    {Object.entries(selectedNode.data.record).filter(([k]) => FIELD_LABELS[k]).map(([k, v]) => (
                      <div key={k} className="flex justify-between gap-2 text-2xs">
                        <span className="text-muted">{FIELD_LABELS[k]}</span>
                        <span className="font-data text-ink text-right truncate max-w-[170px]">
                          {displayDate(String(v))}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="qg-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-line bg-surface flex items-center justify-between">
              <h2 className="text-sm font-semibold text-ink flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-link" /> Batches it touched
              </h2>
              <span className="text-xs text-muted">
                {data.affected_batches.length > MAX_ON_MAP && `The map shows the ${MAX_ON_MAP} most urgent. `}
                Source: {data.source.code}
              </span>
            </div>
            <div className="max-h-[36rem] overflow-auto" tabIndex={0} role="group" aria-label="Table of batches">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="qg-table-head">
                    <th className="py-2.5 px-3">Batch</th>
                    <th className="py-2.5 px-3">Parts</th>
                    <th className="py-2.5 px-3">Defects</th>
                    <th className="py-2.5 px-3">Cleared</th>
                    <th className="py-2.5 px-3">Not inspected</th>
                    <th className="py-2.5 px-3">Shipped</th>
                    <th className="py-2.5 px-3">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {data.affected_batches.map((b) => (
                    <tr key={b.batch_id} className="qg-table-row">
                      <td className="py-2.5 px-3 font-data font-semibold text-ink">
                        {b.batch_code}
                        <div className="text-2xs font-normal text-muted">
                          {b.material_lot_code} · {b.machine_code}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 font-data text-ink">{b.linked_products_count}</td>
                      <td className="py-2.5 px-3 font-data text-link font-semibold">
                        {b.confirmed_defective_product_count}
                      </td>
                      <td className="py-2.5 px-3 font-data text-ok">
                        {b.inspected_and_cleared_quantity}
                      </td>
                      <td className="py-2.5 px-3 font-data text-link">{b.uninspected_quantity}</td>
                      <td className="py-2.5 px-3 font-data text-warn">{b.dispatched_quantity}</td>
                      <td className="py-2.5 px-3">
                        <span
                          className={`inline-flex px-2 py-0.5 text-2xs font-data font-medium border rounded whitespace-nowrap ${
                            STATUS_BADGE_CLS[b.explicit_status] || "bg-surface text-muted border-line"
                          }`}
                        >
                          {statusWords(b.explicit_status)}
                        </span>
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
