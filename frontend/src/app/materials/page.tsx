"use client";

import { useMemo } from "react";
import Link from "next/link";
import { RateCell, rateOf } from "@/components/RateCell";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { displayDate } from "@/engine/dates";
import { indexPlant, withResults } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

function lotsOf(plant: Plant) {
  const { suppliers } = indexPlant(plant);
  return withResults(plant, plant.lots, (batch, lot) => batch.material_lot_id === lot.id).map((lot) => ({
    ...lot,
    supplier: suppliers.get(lot.supplier_id)?.name ?? "Unknown supplier",
  }));
}
type Row = ReturnType<typeof lotsOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "code", label: "Material lot", value: (l) => l.lot_code },
  { id: "supplier", label: "Supplier", value: (l) => l.supplier },
  { id: "grade", label: "Grade", value: (l) => l.grade },
  { id: "rate", label: "Defect rate", value: (l) => rateOf(l.tally), cell: (l) => <RateCell tally={l.tally} /> },
  { id: "received", label: "Received", value: (l) => l.received_date, cell: (l) => displayDate(l.received_date) },
  { id: "certificate", label: "Certificate", value: (l) => l.certificate_status },
];
const FILTERS: Filter<Row>[] = [
  { id: "supplier", allLabel: "All suppliers", value: (l) => l.supplier },
  { id: "certificate", allLabel: "All certificates", value: (l) => l.certificate_status },
];

export default function MaterialsPage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && lotsOf(plant), [plant]);
  return (
    <RecordTable
      title="Material lots"
      description="Each delivery of raw material, and how the parts made from it turned out."
      noun={["lot", "lots"]}
      rows={rows}
      error={error}
      rowId={(l) => l.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "rate", descending: true }}
      emptyText="No material lots yet. They are added when you import an inspection log."
      details={(l) => ({
        title: l.lot_code,
        subtitle: l.supplier,
        content: (
          <>
            <DetailSection title="Material">
              <DetailRow label="Material" value={l.material_type} />
              <DetailRow label="Grade" value={l.grade} />
              <DetailRow label="Weight" value={l.quantity_kg > 0 ? `${l.quantity_kg.toLocaleString("en-IN")} kg` : "Not recorded"} />
              <DetailRow label="Received" value={displayDate(l.received_date)} />
              <DetailRow label="Certificate" value={l.certificate_status} />
              <DetailRow label="Defect rate" value={<RateCell tally={l.tally} />} />
            </DetailSection>
            <DetailSection title={`Batches made from it (${l.batches.length})`}>
              <p>{l.batches.map((b) => b.batch_code).join(", ") || "None yet."}</p>
            </DetailSection>
          </>
        ),
        footer: l.tally.defective > 0 && (
          <Link href="/supplier-letter" className="qg-btn-signal px-4 py-2 text-sm">
            Write to the supplier
          </Link>
        ),
      })}
    />
  );
}
