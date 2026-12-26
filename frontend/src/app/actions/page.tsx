"use client";

import { useMemo, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { DetailRow, DetailSection } from "@/components/RecordDetailDrawer";
import { RecordTable, type Column, type Filter } from "@/components/RecordTable";
import { StatusBadge, statusLabel } from "@/components/StatusBadge";
import { ACTION_TYPES, actionTypeLabel } from "@/engine/actionTypes";
import { addAction, updateAction, type Change } from "@/engine/changes";
import { addDays, displayDate, today } from "@/engine/dates";
import { rankInvestigations } from "@/engine/plantIndex";
import type { Action, Plant } from "@/engine/types";
import { newId } from "@/lib/plantStore";
import { usePlant } from "@/lib/usePlant";

const STATUSES = ["pending", "in_progress", "verified"];
const isLate = (a: Action) => a.status !== "verified" && a.due_date < today();

const COLUMNS: Column<Action>[] = [
  { id: "title", label: "Action", value: (a) => a.title },
  { id: "owner", label: "Who", value: (a) => a.owner },
  {
    id: "due",
    label: "Due",
    value: (a) => a.due_date,
    cell: (a) => (
      <span className={`whitespace-nowrap ${isLate(a) ? "font-semibold text-fault" : ""}`}>
        {displayDate(a.due_date)}
        {isLate(a) && ", late"}
      </span>
    ),
  },
  { id: "type", label: "Type", value: (a) => actionTypeLabel(a.action_type) },
  { id: "status", label: "Status", value: (a) => statusLabel(a.status), cell: (a) => <StatusBadge value={a.status} /> },
];
const FILTERS: Filter<Action>[] = [
  { id: "status", allLabel: "All statuses", value: (a) => a.status, label: statusLabel },
  { id: "owner", allLabel: "Everyone", value: (a) => a.owner },
];

export default function ActionsPage() {
  const { plant, error, change } = usePlant();
  return (
    <RecordTable
      title="Actions"
      description="Who fixes what, and by when."
      noun={["action", "actions"]}
      rows={plant && plant.actions}
      error={error}
      rowId={(a) => a.id}
      columns={COLUMNS}
      filters={FILTERS}
      sort={{ column: "due" }}
      emptyText="Nothing to do yet. Add the first action."
      actions={plant && <AddActionDialog plant={plant} onAdd={change} />}
      details={(a) => ({
        title: a.title,
        subtitle: actionTypeLabel(a.action_type),
        content: (
          <>
            <DetailSection title="Action">
              <DetailRow label="Who" value={a.owner} />
              <DetailRow label="Due" value={displayDate(a.due_date)} />
            </DetailSection>
            <DetailSection title="Notes">
              <p className="leading-relaxed">{a.notes}</p>
            </DetailSection>
            <fieldset>
              <legend className="mb-2 text-sm font-semibold">Status</legend>
              <div className="flex flex-wrap gap-2">
                {STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    aria-pressed={a.status === status}
                    disabled={a.status === status}
                    onClick={() => void change(updateAction(a.id, { status }))}
                    className={`px-4 py-2 text-sm ${a.status === status ? "qg-btn-primary" : "qg-btn-quiet"}`}
                  >
                    {statusLabel(status)}
                  </button>
                ))}
              </div>
            </fieldset>
          </>
        ),
      })}
    />
  );
}

function AddActionDialog({ plant, onAdd }: { plant: Plant; onAdd: (change: Change) => Promise<unknown> }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [due] = useState(() => addDays(today(), 5));
  const investigations = useMemo(() => rankInvestigations(plant), [plant]);

  const add = async (form: HTMLFormElement) => {
    const data = new FormData(form);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    if (!text("title") || !text("owner")) return;
    await onAdd(
      addAction({
        id: newId("act"),
        investigation_id: text("investigation"),
        title: text("title"),
        owner: text("owner"),
        due_date: text("due"),
        action_type: text("type"),
        notes: text("notes") || "No notes.",
        status: "pending",
      })
    );
    form.reset();
    dialog.current?.close();
  };

  const input = "qg-input mt-1 w-full px-3 py-2 text-sm";
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className="qg-btn-signal inline-flex items-center gap-2 px-4 py-2 text-sm"
      >
        <Plus className="h-4 w-4" aria-hidden="true" />
        Add an action
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="add-action-heading"
        className="m-auto w-[32rem] max-w-[calc(100vw-2rem)] rounded-md bg-white p-6 text-ink shadow-2xl backdrop:bg-ink/60"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void add(e.currentTarget);
          }}
          className="space-y-4"
        >
          <h2 id="add-action-heading" className="qg-display text-xl">
            Add an action
          </h2>
          <label className="block text-sm font-medium">
            What needs to be done
            <input name="title" required maxLength={140} className={input} />
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium">
              Who does it
              <input name="owner" required maxLength={60} className={input} />
            </label>
            <label className="block text-sm font-medium">
              By when
              <input name="due" type="date" required defaultValue={due} className={input} />
            </label>
            <label className="block text-sm font-medium">
              Type
              <select name="type" className={input}>
                {Object.keys(ACTION_TYPES).map((type) => (
                  <option key={type} value={type}>
                    {actionTypeLabel(type)}
                  </option>
                ))}
              </select>
            </label>
            <label className="block text-sm font-medium">
              For which problem
              <select name="investigation" className={input}>
                {investigations.map((i) => (
                  <option key={i.id} value={i.id}>
                    {i.title}
                  </option>
                ))}
                <option value="">Something else</option>
              </select>
            </label>
          </div>
          <label className="block text-sm font-medium">
            Notes <span className="font-normal text-muted">Optional</span>
            <textarea name="notes" rows={3} maxLength={500} className={input} />
          </label>
          <div className="flex justify-end gap-3">
            <button type="button" onClick={() => dialog.current?.close()} className="qg-btn-quiet px-4 py-2 text-sm">
              Cancel
            </button>
            <button type="submit" className="qg-btn-signal px-4 py-2 text-sm">
              Add action
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
