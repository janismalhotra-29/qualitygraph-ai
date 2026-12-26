"use client";

import { useMemo } from "react";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column } from "@/components/RecordTable";
import { displayDate } from "@/engine/dates";
import { groupBy, indexPlant } from "@/engine/plantIndex";
import { percent } from "@/engine/stats";
import type { Plant } from "@/engine/types";
import { readable } from "@/features/overview/summary";
import { usePlant } from "@/lib/usePlant";

function defectTypesOf(plant: Plant) {
  const { batches } = indexPlant(plant);
  const failed = plant.inspections.filter((i) => i.is_defective);
  return [...groupBy(failed, (i) => i.defect_category)].map(([type, found]) => ({
    type,
    name: readable(type).replace(/^./, (letter) => letter.toUpperCase()),
    count: found.length,
    share: percent(found.length, failed.length),
    latest: found.reduce((max, i) => (i.inspection_date > max ? i.inspection_date : max), ""),
    batches: [...groupBy(found, (i) => batches.get(i.batch_id)?.batch_code ?? "Unknown batch")]
      .map(([batch, parts]) => ({ batch, count: parts.length }))
      .sort((a, b) => b.count - a.count),
  }));
}
type Row = ReturnType<typeof defectTypesOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "name", label: "Defect", value: (d) => d.name },
  { id: "count", label: "Bad parts", value: (d) => d.count },
  { id: "share", label: "Share of all defects", value: (d) => d.share, cell: (d) => `${d.share}%` },
  { id: "worst", label: "Most in batch", value: (d) => d.batches[0].batch, cell: (d) => `${d.batches[0].batch} (${d.batches[0].count})` },
  { id: "latest", label: "Last seen", value: (d) => d.latest, cell: (d) => displayDate(d.latest) },
];

export default function DefectTypesPage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && defectTypesOf(plant), [plant]);
  return (
    <RecordTable
      title="Defect types"
      description="What goes wrong most often, and in which batches."
      noun={["type", "types"]}
      rows={rows}
      error={error}
      rowId={(d) => d.type}
      columns={COLUMNS}
      sort={{ column: "count", descending: true }}
      emptyText="No defects on record."
      details={(d) => ({
        title: d.name,
        subtitle: `${d.count} bad parts, ${d.share}% of all defects`,
        content: (
          <DetailSection title="Found in">
            {d.batches.map((b) => (
              <DetailRow key={b.batch} label={b.batch} value={`${b.count} bad ${b.count === 1 ? "part" : "parts"}`} />
            ))}
          </DetailSection>
        ),
      })}
    />
  );
}
