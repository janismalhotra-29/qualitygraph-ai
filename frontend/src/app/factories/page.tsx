"use client";

import Link from "next/link";
import { AddPlantDialog } from "@/components/AddPlantDialog";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column } from "@/components/RecordTable";
import { useFactory } from "@/context/FactoryContext";
import type { Factory } from "@/engine/types";
import { isBuiltIn, removeChanges } from "@/lib/plantStore";

const dataLabel = (f: Factory) => (f.source ? "Real data" : f.is_demo ? "Demo data" : "Your data");

const COLUMNS: Column<Factory>[] = [
  { id: "name", label: "Plant", value: (f) => f.name },
  { id: "makes", label: "Makes", value: (f) => f.industry },
  { id: "location", label: "Location", value: (f) => f.location },
  { id: "data", label: "Data", value: dataLabel },
];

export default function PlantsPage() {
  const { factories, factoryId, setFactoryId, loadingFactories } = useFactory();

  const remove = (factory: Factory, close: () => void) => {
    if (!window.confirm(`Delete ${factory.name} and all its records? This cannot be undone.`)) return;
    close();
    void removeChanges(factory.id);
  };

  return (
    <RecordTable
      title="Plants"
      description="The factories on this device. Every page shows the one selected at the top."
      noun={["plant", "plants"]}
      rows={loadingFactories ? null : factories}
      rowId={(f) => f.id}
      columns={COLUMNS}
      sort={{ column: "name" }}
      emptyText="No plants yet."
      actions={<AddPlantDialog className="qg-btn-signal px-4 py-2 text-sm" />}
      details={(f, close) => ({
        title: f.name,
        subtitle: dataLabel(f),
        content: (
          <DetailSection title="Plant">
            <DetailRow label="Makes" value={f.industry} />
            <DetailRow label="Location" value={f.location} />
            {f.source && <DetailRow label="Recorded" value={f.source.period} />}
            {f.source && (
              <DetailRow
                label="Source"
                value={
                  <a href={f.source.url} target="_blank" rel="noreferrer" className="text-link hover:underline">
                    {f.source.credit}
                  </a>
                }
              />
            )}
            <DetailRow label="Selected now" value={f.id === factoryId ? "Yes" : "No"} />
          </DetailSection>
        ),
        footer: (
          <>
            {!isBuiltIn(f.id) && (
              <button
                type="button"
                onClick={() => remove(f, close)}
                className="cursor-pointer px-4 py-2 text-sm font-medium text-fault hover:underline"
              >
                Delete plant
              </button>
            )}
            <Link href="/#dashboard" onClick={() => setFactoryId(f.id)} className="qg-btn-signal px-4 py-2 text-sm">
              Open its dashboard
            </Link>
          </>
        ),
      })}
    />
  );
}
