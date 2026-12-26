"use client";

import { useMemo } from "react";
import Link from "next/link";
import { RateCell, rateOf } from "@/components/RateCell";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { StatusBadge, statusLabel } from "@/components/StatusBadge";
import { canHold, holdBatches, setBatchStatus } from "@/engine/changes";
import { displayDate } from "@/engine/dates";
import { rupees } from "@/engine/money";
import { indexPlant, tally } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { ClearBatchDialog } from "@/features/overview/ClearBatchDialog";
import { usePlant } from "@/lib/usePlant";

function batchesOf(plant: Plant) {
  const index = indexPlant(plant);
  return plant.batches.map((batch) => {
    const { lot, supplier, machine } = index.originOf(batch);
    return {
      batch,
      lot: lot?.lot_code ?? "Not recorded",
      supplier: supplier?.name ?? "Not recorded",
      machine: machine?.machine_code ?? "Not recorded",
      tally: tally(index.inspectionsOf(batch)),
    };
  });
}
type Row = ReturnType<typeof batchesOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "code", label: "Batch", value: (b) => b.batch.batch_code },
  { id: "product", label: "Product", value: (b) => b.batch.product_name },
  { id: "made", label: "Made on", value: (b) => b.batch.production_date, cell: (b) => displayDate(b.batch.production_date) },
  { id: "units", label: "Parts", value: (b) => b.batch.quantity_produced },
  { id: "lot", label: "Material lot", value: (b) => b.lot },
  { id: "rate", label: "Defect rate", value: (b) => rateOf(b.tally), cell: (b) => <RateCell tally={b.tally} /> },
  {
    id: "where",
    label: "Where it is",
    value: (b) => statusLabel(b.batch.dispatch_status),
    cell: (b) => <StatusBadge value={b.batch.dispatch_status} />,
  },
  {
    id: "status",
    label: "Check",
    value: (b) => statusLabel(b.batch.investigation_status),
    cell: (b) => <StatusBadge value={b.batch.investigation_status} />,
  },
];
const FILTERS: Filter<Row>[] = [
  { id: "where", allLabel: "Anywhere", value: (b) => b.batch.dispatch_status, label: statusLabel },
  { id: "status", allLabel: "All checks", value: (b) => b.batch.investigation_status, label: statusLabel },
  { id: "lot", allLabel: "All lots", value: (b) => b.lot },
];

export default function BatchesPage() {
  const { plant, error, change } = usePlant();
  const rows = useMemo(() => plant && batchesOf(plant), [plant]);
  return (
    <RecordTable
      title="Batches"
      description="Every production run: what it was made from, where it is now and how it turned out."
      noun={["batch", "batches"]}
      rows={rows}
      error={error}
      rowId={(b) => b.batch.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "made", descending: true }}
      emptyText="No batches yet. They are added when you import an inspection log."
      details={({ batch, lot, supplier, machine, tally: results }) => ({
        title: batch.batch_code,
        subtitle: batch.product_name,
        badge: <StatusBadge value={batch.dispatch_status} />,
        content: (
          <>
            <DetailSection title="Batch">
              <DetailRow label="Made on" value={`${displayDate(batch.production_date)}, ${batch.shift} shift`} />
              <DetailRow label="Parts" value={batch.quantity_produced.toLocaleString("en-IN")} />
              {batch.unit_cost > 0 && <DetailRow label="Cost of one part" value={rupees(batch.unit_cost)} />}
              <DetailRow label="Defect rate" value={<RateCell tally={results} />} />
              <DetailRow label="Check" value={statusLabel(batch.investigation_status)} />
            </DetailSection>
            <DetailSection title="Where it came from">
              <DetailRow label="Material lot" value={lot} />
              <DetailRow label="Supplier" value={supplier} />
              <DetailRow label="Machine" value={machine} />
            </DetailSection>
          </>
        ),
        footer: (
          <>
            <Link href="/studio" className="qg-btn-quiet px-4 py-2 text-sm">
              Check a part
            </Link>
            {batch.investigation_status !== "verified_defect" && batch.dispatch_status !== "dispatched" && (
              <button
                type="button"
                onClick={() => void change(setBatchStatus(batch.id, "verified_defect"))}
                className="qg-btn-quiet px-4 py-2 text-sm"
              >
                Mark as defective
              </button>
            )}
            {canHold(batch) && (
              <button type="button" onClick={() => void change(holdBatches([batch.id]))} className="qg-btn-signal px-4 py-2 text-sm">
                Hold this batch
              </button>
            )}
            {plant && batch.dispatch_status === "quarantined" && <ClearBatchDialog plant={plant} batch={batch} onChange={change} />}
          </>
        ),
      })}
    />
  );
}
