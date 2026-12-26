"use client";

import { useMemo } from "react";
import Link from "next/link";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { StatusBadge } from "@/components/StatusBadge";
import { displayDate } from "@/engine/dates";
import { indexPlant } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { readable } from "@/features/overview/summary";
import { mediaUrl } from "@/lib/api";
import { usePlant } from "@/lib/usePlant";

function inspectionsOf(plant: Plant) {
  const { batches } = indexPlant(plant);
  return plant.inspections.map((i) => ({
    ...i,
    batch: batches.get(i.batch_id)?.batch_code ?? "Unknown batch",
    result: i.is_defective ? "Failed" : "Passed",
    defect: i.is_defective ? capitalize(readable(i.defect_category)) : "None",
  }));
}
type Row = ReturnType<typeof inspectionsOf>[number];

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const Result = ({ row }: { row: Row }) => (
  <StatusBadge value={row.is_defective ? "verified_defect" : "cleared_after_inspection"} label={row.result} />
);

const COLUMNS: Column<Row>[] = [
  { id: "part", label: "Part", value: (i) => i.product_code },
  { id: "result", label: "Result", value: (i) => i.result, cell: (i) => <Result row={i} /> },
  { id: "defect", label: "Defect", value: (i) => i.defect },
  { id: "batch", label: "Batch", value: (i) => i.batch },
  { id: "date", label: "Checked on", value: (i) => i.inspection_date, cell: (i) => displayDate(i.inspection_date) },
  { id: "inspector", label: "Inspector", value: (i) => i.inspector_name },
];
const FILTERS: Filter<Row>[] = [
  { id: "result", allLabel: "All results", value: (i) => i.result },
  { id: "defect", allLabel: "All defects", value: (i) => i.defect },
  { id: "batch", allLabel: "All batches", value: (i) => i.batch },
];

export default function InspectionsPage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && inspectionsOf(plant), [plant]);
  return (
    <RecordTable
      title="Past inspections"
      description="Every part checked so far, with its photo when there is one."
      noun={["inspection", "inspections"]}
      rows={rows}
      error={error}
      rowId={(i) => i.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "date", descending: true }}
      emptyText="No parts inspected yet. Check a part or import your inspection log."
      actions={
        <Link href="/studio" className="qg-btn-signal px-4 py-2 text-sm">
          Check a part
        </Link>
      }
      details={(i) => ({
        title: i.product_code,
        subtitle: i.batch,
        badge: <Result row={i} />,
        content: (
          <>
            {(i.overlay_path || i.image_path) && (
              <img
                src={mediaUrl(i.overlay_path || i.image_path)}
                alt={`Part ${i.product_code}`}
                className="max-h-64 w-full rounded bg-ink object-contain"
              />
            )}
            <DetailSection title="Inspection">
              <DetailRow label="Defect" value={i.defect} />
              <DetailRow label="Checked on" value={displayDate(i.inspection_date)} />
              <DetailRow label="Inspector" value={i.inspector_name} />
              <DetailRow label="Product" value={i.product_category} />
              {i.confidence !== null && <DetailRow label="Detector was" value={`${Math.round(i.confidence * 100)}% sure`} />}
            </DetailSection>
            {i.notes && (
              <DetailSection title="Notes">
                <p className="leading-relaxed">{i.notes}</p>
              </DetailSection>
            )}
          </>
        ),
      })}
    />
  );
}
