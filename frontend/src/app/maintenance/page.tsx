"use client";

import { useMemo } from "react";
import Link from "next/link";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { displayDate } from "@/engine/dates";
import { indexPlant } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

function servicesOf(plant: Plant) {
  const { machines } = indexPlant(plant);
  return plant.maintenance.map((m) => ({ ...m, machine: machines.get(m.machine_id)?.machine_code ?? "Unknown machine" }));
}
type Row = ReturnType<typeof servicesOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "type", label: "Work done", value: (s) => s.maintenance_type },
  { id: "machine", label: "Machine", value: (s) => s.machine },
  { id: "date", label: "Date", value: (s) => s.maintenance_date, cell: (s) => displayDate(s.maintenance_date) },
  { id: "downtime", label: "Hours stopped", value: (s) => s.downtime_hours },
  { id: "technician", label: "Technician", value: (s) => s.technician },
];
const FILTERS: Filter<Row>[] = [{ id: "machine", allLabel: "All machines", value: (s) => s.machine }];

export default function MaintenancePage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && servicesOf(plant), [plant]);
  return (
    <RecordTable
      title="Maintenance"
      description="Every service visit, what was found and how long the machine stood still."
      noun={["service", "services"]}
      rows={rows}
      error={error}
      rowId={(s) => s.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "date", descending: true }}
      emptyText="No service visits yet. You can import them from Excel."
      actions={
        <Link href="/import" className="qg-btn-quiet px-4 py-2 text-sm">
          Import from Excel
        </Link>
      }
      details={(s) => ({
        title: s.maintenance_type,
        subtitle: s.machine,
        content: (
          <>
            <DetailSection title="Visit">
              <DetailRow label="Date" value={displayDate(s.maintenance_date)} />
              <DetailRow label="Technician" value={s.technician} />
              <DetailRow label="Hours stopped" value={s.downtime_hours} />
            </DetailSection>
            <DetailSection title="Notes">
              <p className="leading-relaxed">{s.notes}</p>
            </DetailSection>
          </>
        ),
      })}
    />
  );
}
