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
  { ssr: false, loading: () => <div className="h-full flex items-center justify-center text-xs text-[#556068]">Loading graph canvas...</div> }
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
      ? "border-[#E9A184] bg-[#FFF4EF]"
      : data.risk === "elevated"
      ? "border-[#E9A184]/70 bg-white"
      : "border-[#E8E3DF] bg-white";

  const typeColors: Record<string, string> = {
    supplier: "bg-[#29343A] text-white",
    material_lot: "bg-[#FFF4EF] text-[#9A4E36] border border-[#FFE5D9]",
    batch: "bg-[#EDF6F2] text-[#2E6F56] border border-[#C6E3D7]",
    machine: "bg-[#F3F1ED] text-[#29343A]",
    shift: "bg-[#EEF3F6] text-[#426B82] border border-[#D4DFE6]",
    defect: "bg-[#FBF0EF] text-[#9E3A33] border border-[#ECCACA]",
  };

  return (
    <div
      className={`w-56 rounded-lg border px-3 py-2 shadow-xs transition-opacity ${borderCls} ${
        selected ? "ring-2 ring-[#B9684D]" : ""
      } ${data.dimmed ? "opacity-25" : "opacity-100"}`}
    >
      <Handle type="target" position={Position.Left} className="w-2 h-2 !bg-[#9E4F36]" />
      <div className="flex items-center justify-between gap-1 mb-1">
        <span
          className={`px-1.5 py-0.5 text-[10px] font-mono-tech uppercase rounded ${
            typeColors[data.nodeType] || "bg-[#F3F1ED] text-[#29343A]"
          }`}
        >
          {data.nodeType.replace("_", " ")}
        </span>
        <span
          className={`text-[10px] font-mono-tech font-semibold ${
            data.risk === "high" || data.risk === "elevated" ? "text-[#9A4E36]" : "text-[#2E6F56]"
          }`}
        >
          {data.defectRatePct}% ({data.defective}/{data.inspected})
        </span>
      </div>
      <div className="text-xs font-semibold text-[#29343A] truncate">{data.label}</div>
      <div className="text-[10px] text-[#556068] truncate mt-0.5">{data.subtitle}</div>
      <Handle type="source" position={Position.Right} className="w-2 h-2 !bg-[#9E4F36]" />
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
          labelStyle: { fontSize: 9, fill: "#4D565E", fontWeight: 500 },
          labelBgStyle: { fill: "#FFFFFF", fillOpacity: 0.92 },
          labelBgPadding: [4, 2] as [number, number],
          labelBgBorderRadius: 3,
          style: {
            stroke:
              e.data?.risk === "high" || e.data?.risk === "elevated" ? "#B9684D" : "#78838A",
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
          <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068]">
            Multi-Layer Lineage Topology
          </div>
          <h1 className="text-xl font-semibold text-[#29343A] tracking-tight flex items-center gap-2 mt-0.5">
            <GitFork className="w-5 h-5 text-[#9E4F36]" /> Production Relationship Graph
          </h1>
          <p className="text-xs text-[#556068] mt-0.5">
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
                ? "bg-[#FFE5D9] text-[#29343A] border-[#E9A184] font-semibold"
                : "bg-white text-[#29343A] border-[#E8E3DF] hover:bg-[#FFF4EF]"
            }`}
          >
            <Filter className="w-3.5 h-3.5 text-[#9E4F36]" />
            {onlySuspicious ? "Showing Suspicious Paths" : "Filter Suspicious Only"}
          </button>

          {focusNodeId && (
            <button
              type="button"
              onClick={() => {
                setFocusNodeId(null);
                setSelectedNode(null);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-[#29343A] hover:bg-[#38474F] text-white rounded-md cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Clear Focus
            </button>
          )}
        </div>
      </div>

      {/* Legend */}
      <div className="qg-panel px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[11px] text-[#556068]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-[#FFF4EF] border-2 border-[#E9A184] inline-block rounded-xs" /> High / Elevated Defect Rate (≥8%)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 bg-white border border-[#E8E3DF] inline-block rounded-xs" /> Normal Baseline (&lt;8%)
          </span>
        </div>
        <span className="font-mono-tech">Click any node to isolate upstream &amp; downstream lineage</span>
      </div>

      {error && (
        <div role="alert" className="qg-panel border-[#ECCACA] bg-[#FBF0EF] text-[#9E3A33] px-4 py-3 text-xs">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div
          role="region"
          aria-label={`Production relationship lineage graph with ${nodes.length} nodes and ${edges.length} edges`}
          className="lg:col-span-9 h-[620px] bg-[#FAF9F7] border border-[#E8E3DF] rounded-lg overflow-hidden relative"
        >
          {loading && (
            <div role="status" aria-live="polite" className="absolute inset-0 z-10 bg-white/80 flex items-center justify-center text-xs font-mono-tech text-[#29343A]">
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
            <Background gap={22} size={1} color="#DDD8D2" />
            <Controls />
            <MiniMap
              pannable
              zoomable
              maskColor="rgba(41, 52, 58, 0.08)"
              style={{ backgroundColor: "#FFFFFF", border: "1px solid #E8E3DF" }}
              nodeColor="#E9A184"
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
          <h2 className="text-sm font-semibold text-[#29343A] border-b border-[#E8E3DF] pb-2">
            Node Lineage Inspector
          </h2>
          {!selectedNode ? (
            <p className="text-xs text-[#556068] leading-relaxed">
              Select any Supplier, Material Lot, Production Batch, Machine, Shift, or Defect Cluster node in the graph to
              isolate connected paths and inspect telemetry.
            </p>
          ) : (
            <div className="space-y-3 text-xs">
              <div>
                <div className="text-[10px] font-mono-tech uppercase text-[#9E4F36]">
                  {selectedNode.data.nodeType.replace("_", " ")} · {selectedNode.data.code}
                </div>
                <div className="text-sm font-semibold text-[#29343A] mt-0.5">
                  {selectedNode.data.label}
                </div>
                <div className="text-[11px] text-[#556068] mt-0.5">{selectedNode.data.subtitle}</div>
              </div>

              <div className="flex items-center justify-between qg-surface p-2.5">
                <span className="text-[#4B5860]">Observed Rate</span>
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
                <div className="space-y-1.5 border-t border-[#E8E3DF] pt-2">
                  <div className="text-[11px] font-semibold text-[#29343A]">Metadata</div>
                  {Object.entries(selectedNode.data.meta).map(([k, v]) => (
                    <div key={k} className="flex justify-between gap-2 text-[11px]">
                      <span className="text-[#556068] capitalize">{k.replace(/_/g, " ")}</span>
                      <span className="font-mono-tech text-[#29343A] text-right">
                        {Array.isArray(v) ? v.join(", ") : String(v)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              <div className="pt-2 border-t border-[#E8E3DF] space-y-2">
                <Link
                  href="/batches"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] rounded-md"
                >
                  Open Production Batches <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/root-cause"
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E8E3DF] text-[#29343A] rounded-md hover:bg-[#FFF4EF]"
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
