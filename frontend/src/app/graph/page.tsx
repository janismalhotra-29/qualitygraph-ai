"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  Edge,
  Handle,
  Node,
  NodeProps,
  Position,
  type ReactFlowProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";

const ReactFlow = dynamic<ReactFlowProps<Node<GraphNodeData>, Edge>>(
  () => import("@xyflow/react").then((m) => m.ReactFlow as React.ComponentType<ReactFlowProps<Node<GraphNodeData>, Edge>>),
  { ssr: false, loading: () => <div className="h-full flex items-center justify-center text-xs text-muted">Loading graph canvas...</div> }
);
const Background = dynamic(() => import("@xyflow/react").then((m) => m.Background), { ssr: false });
const Controls = dynamic(() => import("@xyflow/react").then((m) => m.Controls), { ssr: false });
const MiniMap = dynamic(() => import("@xyflow/react").then((m) => m.MiniMap), { ssr: false });
import { ArrowRight, Filter, GitFork, RotateCcw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";
import { FeatureBreadcrumb } from "@/components/FeatureHub";

interface GraphNodeData extends Record<string, unknown> {
  id: string;
  nodeType: string;
  code: string;
  label: string;
  subtitle: string;
  risk: "high" | "elevated" | "normal";
  defectRatePct: number;
  inspected: number;
  defective: number;
  highlighted?: boolean;
  dimmed?: boolean;
  meta: Record<string, unknown>;
}

function ProductionNodeComponent({ data, selected }: NodeProps<Node<GraphNodeData>>) {
  const borderCls =
    data.risk === "high"
      ? "border-fault bg-fault-wash"
      : data.risk === "elevated"
      ? "border-fault-line bg-white"
      : "border-line bg-white";

  const typeColors: Record<string, string> = {
    supplier: "bg-ink text-white",
    material_lot: "bg-wash text-link border border-signal",
    batch: "bg-ok-wash text-ok border border-ok-line",
    machine: "bg-surface text-ink",
    shift: "bg-wash text-link border border-line",
    defect: "bg-fault-wash text-fault border border-fault-line",
  };

  return (
    <div
      className={`w-56 rounded-lg border px-3 py-2 shadow-xs transition-opacity ${borderCls} ${
        selected ? "ring-2 ring-link" : ""
      } ${data.dimmed ? "opacity-25" : "opacity-100"}`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-link" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span
          className={`px-1.5 py-0.5 text-2xs font-data rounded ${
            typeColors[data.nodeType] || "bg-surface text-ink"
          }`}
        >
          {data.nodeType.replace("_", " ")}
        </span>
        <span
          className={`text-2xs font-data font-semibold ${
            data.risk === "high" || data.risk === "elevated" ? "text-fault" : "text-ok"
          }`}
        >
          {data.defectRatePct}% ({data.defective}/{data.inspected})
        </span>
      </div>
      <div className="text-xs font-semibold text-ink truncate">{data.label}</div>
      <div className="text-2xs text-muted truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-link" />
    </div>
  );
}

const nodeTypes = { productionNode: ProductionNodeComponent };

export default function ProductionGraphPage() {
  const { factoryId, refreshTick } = useFactory();
  const [nodes, setNodes] = useState<Node<GraphNodeData>[]>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [onlySuspicious, setOnlySuspicious] = useState(false);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<Node<GraphNodeData> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadGraph = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({
        factory_id: factoryId,
        only_suspicious: String(onlySuspicious),
      });
      if (focusNodeId) qs.set("focus_node_id", focusNodeId);

      const res = await apiFetch<{
        nodes: Node<GraphNodeData>[];
        edges: Array<{ id: string; source: string; target: string; label?: string; animated?: boolean; data?: { risk?: string; highlighted?: boolean } }>;
      }>(`/api/graph/production?${qs.toString()}`);

      setNodes(
        res.nodes.map((n) => ({
          ...n,
          ariaLabel: `${n.data.nodeType.replace(/_/g, " ")}: ${n.data.label}, ${n.data.defectRatePct}% defect rate (${n.data.defective}/${n.data.inspected}), ${n.data.subtitle}`,
        }))
      );
      setEdges(
        res.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: Boolean(e.animated),
          labelStyle: { fontSize: 9, fill: "var(--color-muted)", fontWeight: 500 },
          labelBgStyle: { fill: "#FFFFFF", fillOpacity: 0.92 },
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 3,
          style: {
            stroke:
              e.data?.risk === "high" || e.data?.risk === "elevated" ? "var(--color-fault)" : "var(--color-muted)",
            strokeWidth: e.data?.highlighted ? 2.4 : e.data?.risk === "high" ? 2 : 1.2,
            opacity: focusNodeId && !e.data?.highlighted ? 0.25 : 0.9,
          },
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load production graph.");
    } finally {
      setLoading(false);
    }
  }, [factoryId, onlySuspicious, focusNodeId]);

  useEffect(() => {
    setFocusNodeId(null);
    setSelectedNode(null);
  }, [factoryId]);

  useEffect(() => {
    void loadGraph();
  }, [loadGraph, refreshTick]);

  return (
    <div className="space-y-4">
      <FeatureBreadcrumb
        sectionLabel="Production"
        sectionHref="/batches"
        currentLabel="Production Lineage"
      />
      <div className="qg-page-header flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-ink flex items-center gap-2 mt-0.5">
            <GitFork className="w-5 h-5 text-link" /> Production Relationship Graph
          </h1>
          <p className="text-xs text-muted mt-0.5">
            Trace Suppliers → Material Lots → Production Batches → Machines &amp; Shifts → Defect Clusters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={onlySuspicious}
            onClick={() => setOnlySuspicious((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md border cursor-pointer transition-colors ${
              onlySuspicious
                ? "bg-signal text-ink border-signal-line font-semibold"
                : "bg-white text-ink border-line hover:bg-wash"
            }`}
          >
            <Filter className="w-3.5 h-3.5 text-link" />
            {onlySuspicious ? "Showing Suspicious Paths" : "Filter Suspicious Only"}
          </button>

          {focusNodeId && (
            <button
              type="button"
              onClick={() => {
                setFocusNodeId(null);
                setSelectedNode(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-ink hover:bg-steel-800 text-white rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Focus
            </button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="qg-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-2xs text-muted">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-fault-wash border-2 border-fault inline-block rounded-xs" /> High / Elevated Defect Rate (≥8%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-white border border-line inline-block rounded-xs" /> Normal Baseline (&lt;8%)
          </span>
        </div>
        <span className="font-data">Click any node to isolate upstream &amp; downstream lineage</span>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-fault-line bg-fault-wash text-fault px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          role="region"
          aria-label={`Production relationship lineage graph with ${nodes.length} nodes and ${edges.length} edges`}
          className="lg:col-span-9 h-[620px] bg-surface border border-line rounded-lg overflow-hidden relative"
        >
          {loading && (
            <div role="status" aria-live="polite" className="absolute inset-0 z-10 bg-white/80 flex items-center justify-center text-xs font-data text-ink">
              Constructing Production Relationship Graph...
            </div>
          )}
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            fitView
            onNodeClick={(_evt, node) => {
              setSelectedNode(node);
              setFocusNodeId(node.id);
            }}
          >
            <Background gap={22} size={1} color="var(--color-line)" />
            <Controls />
            <MiniMap
              pannable
              zoomable
              maskColor="rgba(41, 52, 58, 0.08)"
              style={{ backgroundColor: "#FFFFFF", border: "1px solid #E8E3DF" }}
              nodeColor="var(--color-line-strong)"
            />
          </ReactFlow>
          <div className="sr-only">
            Production graph summary: {nodes.length} nodes and {edges.length} edges.
            <ul>
              {nodes.slice(0, 25).map((n) => (
                <li key={n.id}>
                  {n.data.nodeType}: {n.data.label} ({n.data.defectRatePct}% defect rate)
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Node Detail Inspector */}
        <div className="lg:col-span-3 qg-panel p-4 space-y-4">
          <h2 className="text-sm font-semibold text-ink border-b border-line pb-2">
            Node Lineage Inspector
          </h2>
          {!selectedNode ? (
            <p className="text-xs text-muted leading-relaxed">
              Select any Supplier, Material Lot, Production Batch, Machine, Shift, or Defect Cluster node in the graph to
              isolate connected paths and inspect telemetry.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-2xs font-data text-link">
                  {selectedNode.data.nodeType.replace("_", " ")} · {selectedNode.data.code}
                </div>
                <div className="text-sm font-semibold text-ink mt-0.5">
                  {selectedNode.data.label}
                </div>
                <div className="text-2xs text-muted mt-0.5">{selectedNode.data.subtitle}</div>
              </div>

              <div className="flex items-center justify-between qg-surface p-2.5">
                <span className="text-muted">Observed Rate</span>
                <StatusBadge
                  value={
                    selectedNode.data.risk === "high"
                      ? "critical"
                      : selectedNode.data.risk === "elevated"
                      ? "high"
                      : "cleared_after_inspection"
                  }
                  label={`${selectedNode.data.defectRatePct}% (${selectedNode.data.defective}/${selectedNode.data.inspected})`}
                />
              </div>

              {Object.keys(selectedNode.data.meta || {}).length > 0 && (
                <div className="space-y-1.5 border-t border-line pt-2">
                  <div className="text-2xs font-semibold text-ink">Metadata</div>
                  {Object.entries(selectedNode.data.meta).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2 text-2xs">
                      <span className="text-muted capitalize">{k.replace(/_/g, " ")}</span>
                      <span className="font-data text-ink text-right">
                        {Array.isArray(v) ? v.join(", ") : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-line space-y-2">
                <Link
                  href="/batches"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-signal hover:bg-signal-hover text-ink border border-signal-line rounded-md"
                >
                  Open Production Batches <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/root-cause"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-line text-ink rounded-md hover:bg-wash"
                >
                  Inspect Statistical Evidence
                </Link>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
