"use client";

import { useMemo } from "react";
import { RateCell, rateOf } from "@/components/RateCell";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { withResults } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

const suppliersOf = (plant: Plant) =>
  withResults(plant, plant.suppliers, (_batch, supplier, origin) => origin.supplier?.id === supplier.id).map((supplier) => ({
    ...supplier,
    lots: plant.lots.filter((l) => l.supplier_id === supplier.id),
  }));
type Row = ReturnType<typeof suppliersOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "name", label: "Supplier", value: (s) => s.name },
  { id: "supplies", label: "Supplies", value: (s) => s.material_specialty },
  { id: "rate", label: "Defect rate", value: (s) => rateOf(s.tally), cell: (s) => <RateCell tally={s.tally} /> },
  { id: "lots", label: "Lots", value: (s) => s.lots.length },
  { id: "region", label: "Region", value: (s) => s.region },
  { id: "tier", label: "Rating", value: (s) => s.quality_tier },
];
const FILTERS: Filter<Row>[] = [{ id: "tier", allLabel: "All ratings", value: (s) => s.quality_tier }];

export default function SuppliersPage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && suppliersOf(plant), [plant]);
  return (
    <RecordTable
      title="Suppliers"
      description="Who sells you material, and how the parts made from it turned out."
      noun={["supplier", "suppliers"]}
      rows={rows}
      error={error}
      rowId={(s) => s.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "rate", descending: true }}
      emptyText="No suppliers yet. They are added when you import an inspection log."
      details={(s) => ({
        title: s.name,
        subtitle: s.supplier_code,
        content: (
          <>
            <DetailSection title="Supplier">
              <DetailRow label="Supplies" value={s.material_specialty} />
              <DetailRow label="Region" value={s.region} />
              <DetailRow label="Rating" value={s.quality_tier} />
              <DetailRow label="Defect rate" value={<RateCell tally={s.tally} />} />
            </DetailSection>
            <DetailSection title={`Material lots (${s.lots.length})`}>
              <p>{s.lots.map((l) => l.lot_code).join(", ") || "None yet."}</p>
            </DetailSection>
          </>
        ),
      })}
    />
  );
}
