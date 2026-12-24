import type { ComponentType } from "react";
import {
  Activity,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  FlaskConical,
  GitFork,
  History,
  Layers,
  LayoutDashboard,
  ListChecks,
  Microscope,
  Package,
  Radar,
  Route,
  ShieldCheck,
  Sliders,
  Tags,
  Truck,
  Wrench,
} from "lucide-react";

interface NavDropdownItem {
  href: string;
  label: string;
  description: string;
  icon: ComponentType<{ className?: string }>;
}

export interface NavGroup {
  id: string;
  label: string;
  routes: string[];
  items: NavDropdownItem[];
}

export const NAV_GROUPS: NavGroup[] = [
  {
    id: "factory",
    label: "Factory",
    routes: ["/", "/factories"],
    items: [
      {
        href: "/#dashboard",
        label: "Factory Overview",
        description: "Executive overview, plant health summary, and key risks",
        icon: LayoutDashboard,
      },
      {
        href: "/factories",
        label: "Production Plants",
        description: "Registered manufacturing facilities and active plant switch",
        icon: Building2,
      },
    ],
  },
  {
    id: "suppliers",
    label: "Suppliers",
    routes: ["/suppliers"],
    items: [
      {
        href: "/suppliers",
        label: "Supplier Overview",
        description: "Explore supplier database, performance, and risk options",
        icon: LayoutDashboard,
      },
      {
        href: "/suppliers?view=database",
        label: "Supplier Database",
        description: "Approved vendor directory, specialties & supplied lots",
        icon: Truck,
      },
      {
        href: "/suppliers?view=performance",
        label: "Supplier Performance",
        description: "Ranked defect rates, inspection counts & quality metrics",
        icon: BarChart3,
      },
      {
        href: "/suppliers?view=risk",
        label: "Supplier Risk Analysis",
        description: "High-risk vendor concentration and lot exposure review",
        icon: ShieldCheck,
      },
    ],
  },
  {
    id: "materials",
    label: "Materials",
    routes: ["/materials"],
    items: [
      {
        href: "/materials",
        label: "Material Lot Overview",
        description: "Explore material lots, traceability, and COA compliance",
        icon: LayoutDashboard,
      },
      {
        href: "/materials?view=database",
        label: "Material Lot Database",
        description: "Alloy grades, stock quantities & COA verification records",
        icon: Package,
      },
      {
        href: "/materials?view=traceability",
        label: "Material Traceability",
        description: "Upstream supplier to downstream batch lot consumption",
        icon: Route,
      },
      {
        href: "/materials?view=risk",
        label: "Material Risk Analysis",
        description: "Pending re-assay lots and exposed downstream runs",
        icon: Radar,
      },
    ],
  },
  {
    id: "machines",
    label: "Machines",
    routes: ["/machines"],
    items: [
      {
        href: "/machines",
        label: "Machine Overview",
        description: "Explore machine registry, maintenance logs & performance",
        icon: LayoutDashboard,
      },
      {
        href: "/machines?view=registry",
        label: "Machine Registry",
        description: "Shop-floor machines, lines & calibration ledger",
        icon: Wrench,
      },
      {
        href: "/machines?view=maintenance",
        label: "Maintenance Records",
        description: "Preventive maintenance logs, technicians & downtime",
        icon: Activity,
      },
      {
        href: "/machines?view=performance",
        label: "Machine Performance",
        description: "Observed equipment defect rates and inspection telemetry",
        icon: BarChart3,
      },
    ],
  },
  {
    id: "production",
    label: "Production",
    routes: ["/batches", "/graph", "/impact"],
    items: [
      {
        href: "/batches",
        label: "Production Overview",
        description: "Explore production batches, history, and lineage",
        icon: LayoutDashboard,
      },
      {
        href: "/batches?view=batches",
        label: "Production Batches",
        description: "Active batch runs, dispatch state & QC disposition",
        icon: Layers,
      },
      {
        href: "/batches?view=history",
        label: "Batch History",
        description: "Chronological production runs & historical hold status",
        icon: History,
      },
      {
        href: "/graph",
        label: "Production Lineage",
        description: "Multi-layer supplier, lot, CNC, and batch topology",
        icon: GitFork,
      },
    ],
  },
  {
    id: "inspection",
    label: "Inspection",
    routes: ["/inspections", "/studio", "/import"],
    items: [
      {
        href: "/inspections",
        label: "Inspection Overview",
        description: "Explore inspection history, categories & optical studio",
        icon: LayoutDashboard,
      },
      {
        href: "/inspections?view=history",
        label: "Inspection History",
        description: "Chronological surface inspection captures & verdicts",
        icon: History,
      },
      {
        href: "/inspections?view=categories",
        label: "Defect Categories",
        description: "Category breakdown across scratches, cracks & pitting",
        icon: Tags,
      },
      {
        href: "/inspections?view=records",
        label: "Inspection Records",
        description: "Paginated, searchable, sortable QC record table",
        icon: ListChecks,
      },
      {
        href: "/studio",
        label: "Defect Detection Studio",
        description: "Live optical defect classification & overlay capture",
        icon: Camera,
      },
      {
        href: "/import",
        label: "Production Data Import",
        description: "CSV/Excel upload, mapping & validation checks",
        icon: FileSpreadsheet,
      },
    ],
  },
  {
    id: "investigation",
    label: "Investigation",
    routes: ["/investigation", "/root-cause", "/intelligence", "/experiments"],
    items: [
      {
        href: "/investigation",
        label: "Root Cause Overview",
        description: "Explore root causes, Defect DNA & verification tests",
        icon: LayoutDashboard,
      },
      {
        href: "/root-cause",
        label: "Root Cause Investigations",
        description: "Fisher exact factor ranking and confounder isolation",
        icon: Microscope,
      },
      {
        href: "/intelligence?tab=dna",
        label: "Defect DNA",
        description: "Morphological fingerprint similarity across batches",
        icon: Fingerprint,
      },
      {
        href: "/experiments",
        label: "Evidence and Findings",
        description: "Controlled verification protocols & logged evidence",
        icon: FlaskConical,
      },
      {
        href: "/intelligence?tab=blast",
        label: "Blast Radius & Simulator",
        description: "Downstream exposure trace & What-If containment",
        icon: Radar,
      },
    ],
  },
  {
    id: "actions",
    label: "Corrective Actions",
    routes: ["/actions", "/reports"],
    items: [
      {
        href: "/actions",
        label: "Action Overview",
        description: "Explore action register, tracking & verified closures",
        icon: LayoutDashboard,
      },
      {
        href: "/actions?view=register",
        label: "Action Register",
        description: "Containment & corrective action directory & creation",
        icon: CheckCircle2,
      },
      {
        href: "/actions?view=tracking",
        label: "Action Tracking",
        description: "Open owner follow-ups, due dates & status advancement",
        icon: Sliders,
      },
      {
        href: "/actions?view=completed",
        label: "Completed Actions",
        description: "Verified corrective closures & effectiveness log",
        icon: ShieldCheck,
      },
      {
        href: "/reports",
        label: "Audit Reports & Exports",
        description: "Investigation dossiers with PDF & CSV exports",
        icon: FileText,
      },
    ],
  },
];
