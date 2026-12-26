"use client";

import { useMemo } from "react";
import Link from "next/link";
import { RateCell, rateOf } from "@/components/RateCell";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { StatusBadge, statusLabel } from "@/components/StatusBadge";
import { displayDate } from "@/engine/dates";
import { withResults } from "@/engine/plantIndex";
import type { Plant } from "@/engine/types";
import { usePlant } from "@/lib/usePlant";

const machinesOf = (plant: Plant) =>
  withResults(plant, plant.machines, (batch, machine) => batch.machine_id === machine.id).map((machine) => ({
    ...machine,
    services: plant.maintenance
      .filter((m) => m.machine_id === machine.id)
      .sort((a, b) => b.maintenance_date.localeCompare(a.maintenance_date)),
  }));
type Row = ReturnType<typeof machinesOf>[number];

const COLUMNS: Column<Row>[] = [
  { id: "code", label: "Machine", value: (m) => m.machine_code },
  { id: "name", label: "Name", value: (m) => m.name },
  { id: "line", label: "Line", value: (m) => m.line_name },
  { id: "status", label: "Status", value: (m) => statusLabel(m.status), cell: (m) => <StatusBadge value={m.status} /> },
  { id: "rate", label: "Defect rate", value: (m) => rateOf(m.tally), cell: (m) => <RateCell tally={m.tally} /> },
  { id: "calibrated", label: "Last calibrated", value: (m) => m.last_calibrated_at, cell: (m) => displayDate(m.last_calibrated_at) },
];
const FILTERS: Filter<Row>[] = [
  { id: "line", allLabel: "All lines", value: (m) => m.line_name },
  { id: "status", allLabel: "All statuses", value: (m) => m.status, label: statusLabel },
];

export default function MachinesPage() {
  const { plant, error } = usePlant();
  const rows = useMemo(() => plant && machinesOf(plant), [plant]);
  return (
    <RecordTable
      title="Machines"
      description="How each machine is doing, and when it was last calibrated."
      noun={["machine", "machines"]}
      rows={rows}
      error={error}
      rowId={(m) => m.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "rate", descending: true }}
      emptyText="No machines yet. They are added when you import an inspection log."
      details={(m) => ({
        title: m.name,
        subtitle: m.machine_code,
        badge: <StatusBadge value={m.status} />,
        content: (
          <>
            <DetailSection title="Machine">
              <DetailRow label="Type" value={m.machine_type} />
              <DetailRow label="Line" value={m.line_name} />
              <DetailRow label="Last calibrated" value={displayDate(m.last_calibrated_at)} />
              <DetailRow label="Defect rate" value={<RateCell tally={m.tally} />} />
            </DetailSection>
            <DetailSection title={`Batches (${m.batches.length})`}>
              <p>{m.batches.map((b) => b.batch_code).join(", ") || "None yet."}</p>
            </DetailSection>
            <DetailSection title={`Maintenance (${m.services.length})`}>
              {m.services.length === 0 && <p className="text-muted">No service on record.</p>}
              {m.services.map((s) => (
                <div key={s.id} className="border-b border-line py-2 last:border-0">
                  <p className="font-semibold">
                    {s.maintenance_type}, {displayDate(s.maintenance_date)}
                  </p>
                  <p className="mt-0.5">{s.notes}</p>
                  <p className="mt-0.5 text-muted">
                    {s.technician}, {s.downtime_hours} hours stopped
                  </p>
                </div>
              ))}
            </DetailSection>
          </>
        ),
        footer: (
          <Link href="/root-cause" className="qg-btn-signal px-4 py-2 text-sm">
            See what bad parts share
          </Link>
        ),
      })}
    />
  );
}
