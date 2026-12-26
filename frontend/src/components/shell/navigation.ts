import type { ComponentType } from "react";
import {
  Boxes,
  Building2,
  Camera,
  CheckCircle2,
  Cpu,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  FlaskConical,
  Gauge,
  GitFork,
  History,
  IndianRupee,
  Layers,
  ListChecks,
  Mail,
  Microscope,
  Package,
  Radar,
  Sliders,
  Tags,
  Truck,
  Undo2,
  Wrench,
} from "lucide-react";

interface NavItem {
  href: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
}

export interface NavGroup {
  id: string;
  label: string;
  /** Pages on which this menu is marked as the current one. */
  routes: string[];
  /** A menu without items is a plain link. */
  href?: string;
  items: NavItem[];
}

/** Named after what people come to do. Fewer than half a dozen choices per menu. */
export const NAV_GROUPS: NavGroup[] = [
  { id: "dashboard", label: "Dashboard", routes: ["/"], href: "/#dashboard", items: [] },
  {
    id: "inspect",
    label: "Inspect",
    routes: ["/studio", "/how-many", "/inspections", "/defect-types", "/import"],
    items: [
      { href: "/studio", label: "Check a part", description: "Upload a photo and see if it has a defect", icon: Camera },
      { href: "/how-many", label: "How many to check", description: "The right sample size for a batch", icon: ListChecks },
      {
        href: "/inspections",
        label: "Past inspections",
        description: "Every part checked so far, with its photo",
        icon: History,
      },
      {
        href: "/defect-types",
        label: "Defect types",
        description: "Cracks, pitting, scratches and how often they occur",
        icon: Tags,
      },
      { href: "/import", label: "Import your data", description: "Bring in Excel or CSV factory records", icon: FileSpreadsheet },
    ],
  },
  {
    id: "cause",
    label: "Find the cause",
    routes: ["/root-cause", "/experiments", "/graph", "/similar-defects", "/machine-settings"],
    items: [
      {
        href: "/root-cause",
        label: "What bad parts share",
        description: "Compare lots, machines, suppliers and shifts",
        icon: Microscope,
      },
      {
        href: "/machine-settings",
        label: "Machine settings",
        description: "Is it the speed, the heat or the pressure?",
        icon: Gauge,
      },
      { href: "/graph", label: "Production map", description: "See how suppliers, lots, machines and batches connect", icon: GitFork },
      {
        href: "/similar-defects",
        label: "Similar defects",
        description: "Find past defects that look like this one",
        icon: Fingerprint,
      },
      { href: "/experiments", label: "Test a theory", description: "Plan a small trial to confirm the real cause", icon: FlaskConical },
    ],
  },
  {
    id: "contain",
    label: "Limit the damage",
    routes: ["/impact", "/trace", "/what-if", "/savings"],
    items: [
      { href: "/impact", label: "Affected batches", description: "What to hold, re-check or recall", icon: Layers },
      { href: "/trace", label: "Trace the spread", description: "Follow one bad lot or machine downstream", icon: Radar },
      {
        href: "/what-if",
        label: "What-if planner",
        description: "Compare the workload and cost of each response",
        icon: Sliders,
      },
      { href: "/savings", label: "What bad parts cost", description: "Your own loss in rupees, and what you could save", icon: IndianRupee },
    ],
  },
  {
    id: "fix",
    label: "Fix and report",
    routes: ["/actions", "/reports", "/supplier-letter", "/history"],
    items: [
      { href: "/actions", label: "Actions", description: "Who fixes what, and by when", icon: CheckCircle2 },
      { href: "/reports", label: "Reports", description: "Download the investigation as PDF or CSV", icon: FileText },
      { href: "/supplier-letter", label: "Supplier letter", description: "Complain about a bad lot, with the evidence", icon: Mail },
      { href: "/history", label: "History and backup", description: "Every change, with undo and a backup file", icon: Undo2 },
    ],
  },
  {
    id: "records",
    label: "Records",
    routes: ["/batches", "/machines", "/maintenance", "/materials", "/suppliers", "/factories"],
    items: [
      { href: "/batches", label: "Batches", description: "Production runs and their status", icon: Boxes },
      { href: "/machines", label: "Machines", description: "Equipment, calibration and performance", icon: Cpu },
      { href: "/maintenance", label: "Maintenance", description: "Service logs and downtime", icon: Wrench },
      { href: "/materials", label: "Materials", description: "Material lots and their certificates", icon: Package },
      { href: "/suppliers", label: "Suppliers", description: "Who supplies what, and how well", icon: Truck },
      { href: "/factories", label: "Plants", description: "Your factories", icon: Building2 },
    ],
  },
];
