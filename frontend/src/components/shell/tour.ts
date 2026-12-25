interface TourStep {
  title: string;
  route: string;
  instruction: string;
}

/** The two-minute story for a visitor: a problem, its source, the stock it touched, and the fix. */
export const TOUR_STEPS: TourStep[] = [
  {
    title: "See what is wrong",
    route: "/#dashboard",
    instruction: "The top of the dashboard names the one thing to check first. Press “Replay” to see which day the data first pointed at it.",
  },
  {
    title: "Check a part",
    route: "/studio",
    instruction: "Pick a sample photo. The detector marks the flaw on this device. Choose a batch and save the result to its record.",
  },
  {
    title: "Find what bad parts share",
    route: "/root-cause",
    instruction: "Lots, machines, suppliers and shifts are compared with a statistical test. The top row fails far more often than the rest.",
  },
  {
    title: "Limit the damage",
    route: "/impact",
    instruction: "Every batch that shares the suspected lot or machine is listed, with where it is now and what to check first.",
  },
  {
    title: "Prove it",
    route: "/experiments",
    instruction: "Plan a small swap test, then enter how many parts failed. The result says whether the material or the machine is to blame.",
  },
  {
    title: "Tell the supplier",
    route: "/supplier-letter",
    instruction: "The complaint is already written from the evidence. Add your name, then send it by WhatsApp or email.",
  },
  {
    title: "Report it",
    route: "/reports",
    instruction: "Everything is in one report for a manager, customer or supplier. Save it as PDF or CSV.",
  },
];
