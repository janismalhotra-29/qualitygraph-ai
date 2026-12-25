import { canHold } from "./changes";
import { addDays, longDate, shortDate } from "./dates";
import { roughRupees, rupees } from "./money";
import { indexPlant, tally } from "./plantIndex";
import { analyzeRootCause } from "./rootCause";
import { percent } from "./stats";
import { batchesFrom, findSuspect, unitsAndValue } from "./suspect";
import type { Batch, Plant } from "./types";

/** Texts that leave the app. They state what was counted and never claim a proven cause. */

const REPLY_DAYS = 7;
const count = (n: number) => n.toLocaleString("en-IN");
const plural = (n: number, one: string, many = `${one}s`) => `${count(n)} ${n === 1 ? one : many}`;
const words = (code: string) => code.replace(/_/g, " ");
/** "MCH-2 (Mazak Mill)" becomes "MCH-2". */
const code = (label: string) => label.replace(/\s*\(.*\)$/, "");

/** A few lines for the owner or the next shift, short enough to read on a phone. */
export function dailySummary(plant: Plant, today: string): string {
  const all = tally(plant.inspections);
  const suspect = findSuspect(analyzeRootCause(plant).ranked_factors);
  const lines = [
    `Quality summary, ${plant.factory.name}`,
    `${longDate(today)}${plant.factory.is_demo ? " (demo data)" : ""}`,
    "",
    `Inspected so far: ${count(all.total)}. Defective: ${count(all.defective)} (${percent(all.defective, all.total)}%).`,
  ];
  if (suspect) {
    const stock = batchesFrom(plant, suspect);
    const waiting = unitsAndValue(stock.filter(canHold));
    const shipped = unitsAndValue(stock.filter((b) => b.dispatch_status === "dispatched"));
    lines.push(
      "",
      `Check first: ${words(suspect.dimension)} ${code(suspect.factor_label)}. ${suspect.defective_count} of ${suspect.sample_size} inspected parts failed.`
    );
    if (waiting.batches > 0) {
      lines.push(`Do not ship: ${plural(waiting.batches, "batch", "batches")}, ${count(waiting.units)} parts (${roughRupees(waiting.value)}).`);
    } else {
      lines.push("Nothing from it is waiting to ship.");
    }
    if (shipped.batches > 0) lines.push(`Already shipped: ${count(shipped.units)} parts. The customer needs to know.`);
  } else {
    lines.push("", "No lot, machine or supplier stands out.");
  }

  const open = plant.actions.filter((a) => a.status !== "verified");
  if (open.length > 0) {
    lines.push("", "To do:");
    for (const a of open) {
      lines.push(`- ${a.title} (${a.owner}, ${a.due_date < today ? "overdue since" : "due"} ${shortDate(a.due_date)})`);
    }
  }
  return lines.join("\n");
}

export interface LotEvidence {
  lotId: string;
  lotCode: string;
  supplierName: string;
  inspected: number;
  defective: number;
  ratePct: number;
  /** False when chance alone could explain the difference. */
  standsOut: boolean;
}

/** Lots with at least one failed part, worst first. */
export function lotsWithDefects(plant: Plant): LotEvidence[] {
  const index = indexPlant(plant);
  const factors = analyzeRootCause(plant).ranked_factors.filter((f) => f.dimension === "material_lot");
  return plant.lots
    .flatMap((lot) => {
      const { total, defective } = tally(batchesOf(plant, lot.id).flatMap(index.inspectionsOf));
      if (defective === 0) return [];
      return [
        {
          lotId: lot.id,
          lotCode: lot.lot_code,
          supplierName: index.suppliers.get(lot.supplier_id)?.name ?? "Unknown supplier",
          inspected: total,
          defective,
          ratePct: percent(defective, total),
          standsOut: findSuspect(factors.filter((f) => f.factor_id === lot.id)) !== undefined,
        },
      ];
    })
    .sort((a, b) => Number(b.standsOut) - Number(a.standsOut) || b.ratePct - a.ratePct);
}

const batchesOf = (plant: Plant, lotId: string): Batch[] => plant.batches.filter((b) => b.material_lot_id === lotId);

export interface Letter {
  subject: string;
  body: string;
}

/** A complaint to the supplier of one lot, with the evidence and what is asked of them. */
export function supplierLetter(plant: Plant, evidence: LotEvidence, sender: string, today: string): Letter {
  const index = indexPlant(plant);
  const lot = index.lots.get(evidence.lotId);
  const batches = batchesOf(plant, evidence.lotId);
  const { units, value } = unitsAndValue(batches);
  const failed = batches.flatMap(index.inspectionsOf).filter((i) => i.is_defective);
  const types = new Map<string, number>();
  for (const { defect_category: type } of failed) types.set(type, (types.get(type) ?? 0) + 1);
  const defects = [...types].sort((a, b) => b[1] - a[1]).map(([type, n]) => `${words(type)} (${n})`);

  const all = tally(plant.inspections);
  const restRate = percent(all.defective - evidence.defective, all.total - evidence.inspected);
  const comparison =
    all.total > evidence.inspected ? ` Parts from our other material fail at ${restRate}%.` : "";
  const isKnown = (text: string | undefined) => text !== undefined && text !== "Not recorded";
  const material = [lot?.material_type, lot?.grade].filter(isKnown).join(", ");

  const body = [
    `Dear ${evidence.supplierName} team,`,
    "",
    `We are finding an unusual number of defects in parts made from your material lot ${evidence.lotCode}${material ? ` (${material})` : ""}${isKnown(lot?.received_date) ? `, received on ${longDate(lot!.received_date)}` : ""}. We need your help to find out why.`,
    "",
    "What we found",
    `- ${evidence.defective} of ${evidence.inspected} inspected parts failed (${evidence.ratePct}%).${comparison}`,
    `- Types of defect: ${defects.join(", ")}.`,
    `- Batches made from this lot: ${batches.map((b) => b.batch_code).join(", ")}.`,
    `- In total ${plural(units, "part")}${value > 0 ? `, worth ${rupees(value)} at our cost` : ""}.`,
    "",
    "The cause is not proven yet. We are checking our own machines as well.",
    "",
    `What we ask of you, by ${longDate(addDays(today, REPLY_DAYS))}`,
    "1. Send the test certificate for this lot, with hardness and composition.",
    "2. Tell us whether other customers reported problems with the same melt.",
    "3. Keep your retained sample, and do not send us more from this lot.",
    "4. Tell us how you will replace or credit the material if it is found to be at fault.",
    "",
    "We can send photos and sample parts on request.",
    "",
    "Regards,",
    sender.trim() || "[Your name]",
    plant.factory.name,
  ].join("\n");
  return { subject: `Quality problem with material lot ${evidence.lotCode}`, body };
}
