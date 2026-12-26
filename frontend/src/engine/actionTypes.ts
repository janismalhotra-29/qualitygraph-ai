/** The stored value, and the words for it. Stored values stay as they are, so older records keep working. */
export const ACTION_TYPES: Record<string, string> = {
  "Containment & Inspection": "Hold and inspect",
  "Machine Maintenance": "Machine service",
  "Supplier Corrective Action (SCAR)": "Supplier complaint",
  "Process Parameter Update": "Change how we work",
  Training: "Training",
};

export const actionTypeLabel = (type: string): string => ACTION_TYPES[type] ?? type;
