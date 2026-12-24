import Link from "next/link";
import { StatusBadge } from "@/components/StatusBadge";
import type { PriorityAction } from "./types";

interface ActionListProps {
  actions: PriorityAction[];
  updatingId: string | null;
  onAdvance: (id: string, status: string) => void;
}

const ADVANCE_LABEL: Record<string, string> = {
  pending: "Start",
  in_progress: "Mark verified",
  verified: "Reopen",
};

export function ActionList({ actions, updatingId, onAdvance }: ActionListProps) {
  return (
    <section aria-labelledby="actions-heading" className="qg-panel p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 id="actions-heading" className="qg-display text-xl">
          Actions to close
        </h3>
        <Link href="/actions?view=register" className="text-sm font-medium text-link hover:underline">
          View all actions
        </Link>
      </div>
      {actions.length === 0 ? (
        <p className="py-6 text-sm text-muted">Nothing is waiting. New actions from investigations appear here.</p>
      ) : (
        <ul className="mt-2 divide-y divide-line">
          {actions.map((action) => (
            <li key={action.id} className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{action.title}</p>
                <p className="mt-0.5 text-xs text-muted">
                  {action.owner}, due {action.due_date}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-3">
                <StatusBadge value={action.status} />
                <button
                  type="button"
                  disabled={updatingId === action.id}
                  onClick={() => onAdvance(action.id, action.status)}
                  className="qg-btn-quiet min-w-28 px-3 py-1.5 text-xs disabled:opacity-50"
                >
                  {ADVANCE_LABEL[action.status] ?? "Update status"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
