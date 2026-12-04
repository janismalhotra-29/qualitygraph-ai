"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Background,
  Controls,
  Edge,
  Handle,
  MiniMap,
  Node,
  NodeProps,
  Position,
  ReactFlow,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { ArrowRight, Filter, GitFork, RotateCcw } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { StatusBadge } from "@/components/StatusBadge";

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
      ? "border-red-500 bg-red-50/90"
      : data.risk === "elevated"
      ? "border-amber-500 bg-amber-50/90"
      : "border-slate-300 bg-white";

  const typeColors: Record<string, string> = {
    supplier: "bg-slate-800 text-white",
    material_lot: "bg-[#0e6ba8] text-white",
    batch: "bg-[#0b7a75] text-white",
    machine: "bg-slate-700 text-white",
    shift: "bg-indigo-700 text-white",
    defect: "bg-red-700 text-white",
  };

  return (
    <div
      className={`w-56 rounded-sm border-2 px-3 py-2 shadow-xs transition-opacity ${borderCls} ${
        selected ? "ring-2 ring-[#0e6ba8]" : ""
      } ${data.dimmed ? "opacity-30" : "opacity-100"}`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-slate-500" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span
          className={`px-1.5 py-0.5 text-[9px] font-mono-tech uppercase rounded-sm ${
            typeColors[data.nodeType] || "bg-slate-600 text-white"
          }`}
        >
          {data.nodeType.replace("_", " ")}
        </span>
        <span
          className={`text-[10px] font-mono-tech font-semibold ${
            data.risk === "high"
              ? "text-red-700"
              : data.risk === "elevated"
              ? "text-amber-700"
              : "text-emerald-700"
          }`}
        >
          {data.defectRatePct}% ({data.defective}/{data.inspected})
        </span>
      </div>
      <div className="text-xs font-semibold text-slate-900 truncate">{data.label}</div>
      <div className="text-[10px] text-slate-600 truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-slate-500" />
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

      setNodes(res.nodes);
      setEdges(
        res.edges.map((e) => ({
          id: e.id,
          source: e.source,
          target: e.target,
          label: e.label,
          animated: Boolean(e.animated),
          labelStyle: { fontSize: 9, fill: "#475569" },
          style: {
            stroke:
              e.data?.risk === "high"
                ? "#dc2626"
                : e.data?.risk === "elevated"
                ? "#d97706"
                : "#94a3b8",
            strokeWidth: e.data?.highlighted ? 2.5 : e.data?.risk === "high" ? 2 : 1.2,
            opacity: focusNodeId && !e.data?.highlighted ? 0.2 : 0.9,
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
      <div className="bg-white border border-[#dde2e8] px-5 py-4 rounded-sm flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-900 tracking-tight flex items-center gap-2">
            <GitFork className="w-5 h-5 text-[#0e6ba8]" /> Production Relationship Graph
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Interactive multi-layer lineage connecting Suppliers → Material Lots → Production Batches → Machines & Shifts → Defect Clusters.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setOnlySuspicious((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border ${
              onlySuspicious
                ? "bg-red-700 text-white border-red-700"
                : "bg-white text-slate-800 border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            {onlySuspicious ? "Showing Suspicious Paths" : "Filter Suspicious Only"}
          </button>

          {focusNodeId && (
            <button
              type="button"
              onClick={() => {
                setFocusNodeId(null);
                setSelectedNode(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-sm"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Focus
            </button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="bg-white border border-[#dde2e8] px-4 py-2 rounded-sm flex flex-wrap items-center justify-between gap-3 text-[11px] text-slate-600">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-red-100 border-2 border-red-500 inline-block rounded-xs" /> High Defect Concentration (≥18%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-amber-100 border-2 border-amber-500 inline-block rounded-xs" /> Elevated / Watch (8–18%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-white border-2 border-slate-300 inline-block rounded-xs" /> Normal Baseline (&lt;8%)
          </span>
        </div>
        <span>Click any node to highlight upstream & downstream lineage</span>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-800 px-4 py-3 rounded-sm text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-9 h-[620px] bg-white border border-[#dde2e8] rounded-sm overflow-hidden relative">
          {loading && (
            <div className="absolute inset-0 z-10 bg-white/70 flex items-center justify-center text-xs text-slate-600">
              Constructing NetworkX Production Graph...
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
            <Background gap={20} size={1} color="#e2e8f0" />
            <Controls />
            <MiniMap pannable zoomable />
          </ReactFlow>
        </div>

        {/* Node Detail Inspector */}
        <div className="lg:col-span-3 bg-white border border-[#dde2e8] rounded-sm p-4 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-200 pb-2">
            Node Lineage Inspector
          </h2>
          {!selectedNode ? (
            <p className="text-xs text-slate-500 leading-relaxed">
              Select any Supplier, Material Lot, Production Batch, Machine, Shift, or Defect Cluster node in the graph to isolate its connected paths and inspect metrics.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-[10px] font-mono-tech uppercase text-slate-500">
                  {selectedNode.data.nodeType.replace("_", " ")} • {selectedNode.data.code}
                </div>
                <div className="text-sm font-semibold text-slate-900 mt-0.5">
                  {selectedNode.data.label}
                </div>
                <div className="text-[11px] text-slate-600 mt-0.5">{selectedNode.data.subtitle}</div>
              </div>

              <div className="flex items-center justify-between bg-[#f8fafc] border border-slate-200 p-2.5 rounded-sm">
                <span className="text-slate-600">Observed Defect Rate</span>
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
                <div className="space-y-1.5 border-t border-slate-200 pt-2">
                  <div className="text-[11px] font-semibold text-slate-700">Metadata</div>
                  {Object.entries(selectedNode.data.meta).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2 text-[11px]">
                      <span className="text-slate-500 capitalize">{k.replace(/_/g, " ")}</span>
                      <span className="font-mono-tech text-slate-800 text-right">
                        {Array.isArray(v) ? v.join(", ") : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <Link
                  href="/impact"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#0b7a75] text-white rounded-sm hover:bg-[#09635f]"
                >
                  Trace Affected Batches <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/root-cause"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-slate-300 text-slate-800 rounded-sm hover:bg-slate-50"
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
