import { fisherDiffers } from "./stats";
import type { Experiment, Plant } from "./types";

export interface ExperimentRequest {
  investigation_id?: string | null;
  hypothesis_a?: string | null;
  hypothesis_b?: string | null;
  focus_lot_id?: string | null;
  focus_machine_id?: string | null;
}

/** Plans a swap test: suspect lot on a good machine, and a good lot on the suspect machine. */
export function planExperiment(plant: Plant, request: ExperimentRequest, id: string, now: string): Experiment {
  const investigation = request.investigation_id
    ? plant.investigations.find((i) => i.id === request.investigation_id)
    : plant.investigations.at(-1);
  if (!investigation) throw new Error("Open an investigation first, then plan a test for it.");

  const { lots, machines } = plant;
  const lot = lots.find((l) => l.id === (request.focus_lot_id || investigation.suspected_factor_id)) ?? lots[0];
  const machine =
    machines.find((m) => m.id === (request.focus_machine_id || investigation.suspected_factor_id)) ??
    machines.find((m) => m.status !== "Operational") ??
    machines[0];
  if (!lot || !machine) throw new Error("Add at least one material lot and one machine before planning a test.");
  const goodLot = (lots.find((l) => l.id !== lot.id) ?? lot).lot_code;
  const goodMachine = (machines.find((m) => m.id !== machine.id) ?? machine).machine_code;
  const [suspectLot, suspectMachine] = [lot.lot_code, machine.machine_code];

  return {
    id,
    investigation_id: investigation.id,
    title: `Is it ${suspectLot} or ${suspectMachine}?`,
    hypothesis_a: request.hypothesis_a || `The material is to blame: ${suspectLot} causes defects on any machine.`,
    hypothesis_b: request.hypothesis_b || `The machine is to blame: ${suspectMachine} causes defects even with good material.`,
    test_protocol: [
      `1. Group A: make 15 parts from ${suspectLot} on ${goodMachine}, with standard tooling.`,
      `2. Group B: make 15 parts from ${goodLot} on ${suspectMachine}, on the same shift.`,
      "3. Inspect all 30 parts the same way. Do not change feeds or speeds.",
      "4. Enter how many parts failed in each group.",
    ],
    purpose: `Find out whether ${suspectLot} or ${suspectMachine} is the cause, before returning stock or stripping down a machine.`,
    required_resources: `15 blanks from ${suspectLot}, 15 from ${goodLot}, about 90 minutes on ${goodMachine} and ${suspectMachine}, 1 inspector.`,
    expected_observation:
      `If only Group A fails, the material is the likely cause. If only Group B fails, the machine is. ` +
      "If neither fails, test them together on the night shift.",
    status: "proposed",
    is_verified_evidence: false,
    outcome_notes: null,
    group_a_tested: null,
    group_a_defects: null,
    group_b_tested: null,
    group_b_defects: null,
    conclusion: null,
    created_at: now,
    completed_at: null,
  };
}

export interface ExperimentOutcome {
  group_a_tested: number;
  group_a_defects: number;
  group_b_tested: number;
  group_b_defects: number;
  outcome_notes?: string;
}

const MIN_RATE = 0.15;
const MIN_LIFT = 1.8;

export function concludeExperiment(experiment: Experiment, outcome: ExperimentOutcome, now: string): Experiment {
  const { group_a_tested: aTotal, group_a_defects: aBad, group_b_tested: bTotal, group_b_defects: bBad } = outcome;
  if (!(aTotal > 0 && bTotal > 0)) throw new Error("Test at least one part in each group.");
  if (aBad < 0 || bBad < 0) throw new Error("The number of failed parts cannot be negative.");
  if (aBad > aTotal || bBad > bTotal) throw new Error("More parts failed than were tested. Check the numbers.");

  const [a, b] = [aBad / aTotal, bBad / bTotal];
  const p = fisherDiffers({ bad: aBad, good: aTotal - aBad }, { bad: bBad, good: bTotal - bBad });
  const rates = `Group A failed ${(a * 100).toFixed(1)}%, Group B ${(b * 100).toFixed(1)}% (Fisher p = ${p.toFixed(4)}).`;
  const standsOut = (x: number, y: number) => x >= MIN_RATE && x > y * MIN_LIFT;

  let verdict: string;
  if (standsOut(a, b) && p < 0.05) verdict = "The material is the likely cause. Quarantine the rest of the lot and raise it with the supplier.";
  else if (standsOut(a, b) && p < 0.25) verdict = "This leans towards the material. Hold the lot and test more parts to be sure.";
  else if (standsOut(b, a) && p < 0.05) verdict = "The machine is the likely cause. Stop it for calibration and release the material lot.";
  else if (standsOut(b, a) && p < 0.25) verdict = "This leans towards the machine. Check its spindle and coolant before restarting.";
  else if (a >= MIN_RATE && b >= MIN_RATE) verdict = "Both groups failed often. Act on the material and the machine together.";
  else verdict = "No clear answer. Test more parts, or test at full production speed on the night shift.";

  return {
    ...experiment,
    ...outcome,
    outcome_notes: outcome.outcome_notes ?? "",
    status: "completed",
    is_verified_evidence: true,
    conclusion: `${verdict} ${rates}`,
    completed_at: now,
  };
}
