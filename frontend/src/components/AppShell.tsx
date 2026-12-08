"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Activity,
  BarChart3,
  Building2,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Factory as FactoryIcon,
  FileSpreadsheet,
  FileText,
  Fingerprint,
  FlaskConical,
  GitFork,
  History,
  Layers,
  LayoutDashboard,
  ListChecks,
  Menu,
  Microscope,
  Package,
  PlayCircle,
  Radar,
  RefreshCw,
  Route,
  ShieldCheck,
  Sliders,
  Tags,
  Truck,
  Wrench,
  X,
} from "lucide-react";
import { HACKATHON_DEMO_STEPS, useFactory } from "@/context/FactoryContext";
import { FooterWalkingCrew } from "@/components/FooterWalkingCrew";

interface NavDropdownItem {
  href: string;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  id: string;
  label: string;
  routes: string[];
  items: NavDropdownItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    id: "factory",
    label: "Factory",
    routes: ["/", "/factories"],
    items: [
      {
        href: "/",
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

function DesktopAndMobileNavItems({
  pathname,
  openMenu,
  setOpenMenu,
  mobileOpen,
  setMobileOpen,
}: {
  pathname: string;
  openMenu: string | null;
  setOpenMenu: React.Dispatch<React.SetStateAction<string | null>>;
  mobileOpen: boolean;
  setMobileOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) {
  const searchParams = useSearchParams();
  const currentQuery = searchParams.toString();

  useEffect(() => {
    setOpenMenu(null);
    setMobileOpen(false);
  }, [pathname, currentQuery, setOpenMenu, setMobileOpen]);

  const isItemActive = (href: string) => {
    const [baseHref, queryPart] = href.split("?");
    if (pathname !== baseHref) return false;
    if (!queryPart) {
      return !searchParams.get("view") && !searchParams.get("tab");
    }
    const targetParams = new URLSearchParams(queryPart);
    for (const [k, v] of targetParams.entries()) {
      if (searchParams.get(k) !== v) return false;
    }
    return true;
  };

  return (
    <>
      {/* Center 8 Feature-Wise Navigation Menus */}
      <nav aria-label="Primary feature navigation" className="hidden lg:flex items-center gap-0.5 xl:gap-1">
        {NAV_GROUPS.map((group) => {
          const isActive = group.routes.includes(pathname);
          const isOpen = openMenu === group.id;
          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(isOpen ? null : group.id)}
                aria-expanded={isOpen}
                className={`inline-flex items-center gap-1 px-2 xl:px-2.5 py-1.5 text-[11px] xl:text-xs font-medium rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                  isActive
                    ? "bg-[#FFE5D9] text-[#29343A] border-[#E9A184] font-semibold"
                    : "bg-transparent text-[#29343A] border-transparent hover:bg-[#FFF4EF]"
                }`}
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`w-3 h-3 text-[#556068] transition-transform duration-150 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="absolute left-0 top-full mt-2 w-72 bg-white text-[#29343A] border border-[#E8E3DF] rounded-lg shadow-xl p-1.5 space-y-0.5 z-50">
                  <div className="px-2.5 py-1 text-[10px] font-mono-tech uppercase tracking-wider text-[#556068] border-b border-[#E8E3DF] mb-1">
                    {group.label}
                  </div>
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const itemActive = isItemActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setOpenMenu(null)}
                        className={`flex items-start gap-2.5 px-2.5 py-2 rounded-md border transition-colors ${
                          itemActive
                            ? "bg-[#FFF4EF] border-[#E9A184] text-[#29343A]"
                            : "border-transparent hover:bg-[#FFF4EF] text-[#29343A]"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-[#9E4F36] shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-xs font-semibold leading-none">{item.label}</div>
                          <div className="text-[11px] text-[#556068] mt-1 leading-snug">
                            {item.description}
                          </div>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <nav
          role="dialog"
          aria-modal="true"
          aria-label="Mobile navigation"
          className="lg:hidden fixed inset-x-0 top-14 bg-white border-t border-b border-[#E8E3DF] px-4 py-4 shadow-xl max-h-[80vh] overflow-y-auto z-50"
        >
          <div className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.id}>
                <div className="text-[10px] font-mono-tech uppercase tracking-wider text-[#556068] mb-1.5">
                  {group.label}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const itemActive = isItemActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs border ${
                          itemActive
                            ? "bg-[#FFE5D9] border-[#E9A184] text-[#29343A] font-semibold"
                            : "bg-[#FAF9F7] border-[#E8E3DF] text-[#29343A] hover:bg-[#FFF4EF]"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-[#9E4F36] shrink-0" />
                        <span>{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </nav>
      )}
    </>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    factories,
    factoryId,
    setFactoryId,
    resettingDemo,
    resetDemoError,
    clearResetDemoError,
    resetDemoData,
    demoTourOpen,
    setDemoTourOpen,
    currentDemoStep,
    setCurrentDemoStep,
    introCompleted,
  } = useFactory();

  const isHome = pathname === "/";
  const showNav = !isHome || introCompleted;

  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!showNav) {
      setOpenMenu(null);
      setMobileOpen(false);
    }
  }, [showNav]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpenMenu(null);
        setMobileOpen(false);
        setDemoTourOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [setDemoTourOpen]);

  const activeStepObj =
    HACKATHON_DEMO_STEPS.find((s) => s.step === currentDemoStep) || HACKATHON_DEMO_STEPS[0];

  const goToStep = (stepNum: number) => {
    const clamped = Math.max(1, Math.min(HACKATHON_DEMO_STEPS.length, stepNum));
    setCurrentDemoStep(clamped);
    const target = HACKATHON_DEMO_STEPS.find((s) => s.step === clamped);
    if (target && target.route !== pathname) {
      router.push(target.route);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F8F7F5] text-[#29343A] overflow-x-clip">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-md focus:bg-[#29343A] focus:text-white focus:text-xs focus:font-semibold"
      >
        Skip to main content
      </a>
      {/* Clean White Top Navigation — Hidden cleanly during Homepage Cinematic Intro */}
      <header
        ref={navRef}
        aria-hidden={!showNav}
        inert={!showNav}
        className={`no-print h-14 bg-white border-b border-[#E8E3DF] z-40 transition-all duration-300 ${
          isHome
            ? showNav
              ? "fixed top-0 inset-x-0 translate-y-0 opacity-100 shadow-xs"
              : "fixed top-0 inset-x-0 -translate-y-full opacity-0 pointer-events-none"
            : "sticky top-0"
        }`}
      >
        <div className="max-w-[1440px] mx-auto h-full px-3 lg:px-5 flex items-center justify-between gap-2">
          {/* Brand Identity */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              className="lg:hidden p-1.5 text-[#29343A] hover:bg-[#FFF4EF] rounded cursor-pointer"
              aria-label="Toggle navigation menu"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>

            <Link href="/" className="flex items-center gap-2">
              <div className="w-7 h-7 bg-[#FFE5D9] border border-[#E9A184] text-[#29343A] flex items-center justify-center rounded-md font-mono-tech text-xs font-bold tracking-tight">
                QG
              </div>
              <span className="hidden xl:inline text-xs 2xl:text-sm font-semibold tracking-tight text-[#29343A] whitespace-nowrap">
                QUALITYGRAPH AI
              </span>
            </Link>
          </div>

          <Suspense fallback={null}>
            <DesktopAndMobileNavItems
              pathname={pathname}
              openMenu={openMenu}
              setOpenMenu={setOpenMenu}
              mobileOpen={mobileOpen}
              setMobileOpen={setMobileOpen}
            />
          </Suspense>

          {/* Right Controls: Plant Selector, Safe Mode, Tour, Reset */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-1.5 bg-[#FAF9F7] border border-[#E8E3DF] rounded-md px-2 py-1">
              <FactoryIcon className="w-3.5 h-3.5 text-[#9E4F36] shrink-0 hidden sm:block" />
              <label htmlFor="factory-select" className="sr-only">
                Select Factory
              </label>
              <select
                id="factory-select"
                value={factoryId}
                onChange={(e) => setFactoryId(e.target.value)}
                className="text-xs font-medium bg-transparent text-[#29343A] focus-visible:ring-2 focus-visible:ring-[#9E4F36] rounded max-w-[125px] sm:max-w-[155px] truncate cursor-pointer"
              >
                {factories.length === 0 ? (
                  <option value="fac_precision_forge">PrecisionForge MSME — Plant A</option>
                ) : (
                  factories.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))
                )}
              </select>
            </div>

            <span
              className="hidden 2xl:inline-flex items-center gap-1 px-2 py-1 text-[10px] font-mono-tech bg-[#EDF6F2] text-[#2E6F56] border border-[#BBD9CC] rounded-md whitespace-nowrap"
              title="Laptop Safe Mode Enabled — No Heavy Model Training"
            >
              <Cpu className="w-3 h-3" />
              Safe Mode
            </span>

            <button
              type="button"
              onClick={() => setDemoTourOpen(!demoTourOpen)}
              className={`hidden md:inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                demoTourOpen
                  ? "bg-[#FFE5D9] text-[#29343A] border-[#E9A184]"
                  : "bg-white text-[#29343A] border-[#E8E3DF] hover:bg-[#FFF4EF]"
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5 text-[#9E4F36]" />
              <span className="hidden xl:inline">Tour</span>
            </button>

            <button
              type="button"
              onClick={() => void resetDemoData()}
              disabled={resettingDemo}
              className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium bg-white hover:bg-[#FFF4EF] text-[#29343A] border border-[#E8E3DF] rounded-md disabled:opacity-60 transition-colors cursor-pointer"
              title="Reload demo dataset"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#556068] ${resettingDemo ? "animate-spin" : ""}`} />
              <span className="hidden 2xl:inline">{resettingDemo ? "Resetting..." : "Reset"}</span>
            </button>
          </div>
        </div>
      </header>

      {resetDemoError && (
        <div
          role="alert"
          className="no-print max-w-[1440px] w-full mx-auto px-4 lg:px-6 pt-3"
        >
          <div className="flex items-center justify-between gap-3 rounded-md border border-[#ECCACA] bg-[#FBF0EF] px-3.5 py-2 text-xs text-[#9E3A33]">
            <span>{resetDemoError}</span>
            <button
              type="button"
              onClick={clearResetDemoError}
              aria-label="Dismiss reset error"
              className="px-2 py-0.5 rounded font-medium hover:bg-[#F5DADA] transition-colors cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main
        id="main-content"
        tabIndex={-1}
        className={`flex-1 min-w-0 max-w-[1440px] w-full mx-auto px-4 lg:px-6 ${
          isHome ? "pt-0 pb-5" : "py-5"
        }`}
      >
        {children}
      </main>

      {/* Obsidian & Peach Industrial Footer */}
      <footer className="no-print relative overflow-hidden bg-[#0A0C10] text-[#8E96A4] border-t border-white/[0.08] mt-16">
        {/* Subtle luminous top rim & sparing blue-purple / peach ambient glow */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-indigo-400/35 to-transparent"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              "radial-gradient(ellipse 62% 52% at 50% 0%, rgba(99, 102, 241, 0.11), transparent 72%), radial-gradient(circle at 86% 24%, rgba(233, 161, 132, 0.06), transparent 52%)",
          }}
        />

        <div className="relative max-w-[1440px] mx-auto px-6 lg:px-8 pt-12 pb-6">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-10 lg:gap-12 pb-8">
            {/* Brand Column */}
            <div className="md:col-span-6 space-y-4">
              <Link href="/" className="inline-flex items-center gap-3 group">
                <span className="w-8 h-8 rounded-lg bg-[#131720] border border-[#E9A184]/35 shadow-[0_0_20px_rgba(99,102,241,0.12)] text-[#FFE5D9] flex items-center justify-center font-mono-tech text-xs font-semibold transition-all duration-200 group-hover:border-[#FFE5D9]/65 group-hover:bg-[#191E2B]">
                  QG
                </span>
                <span className="text-[15px] font-semibold tracking-tight text-white group-hover:text-[#FFE5D9] transition-colors duration-200">
                  QUALITYGRAPH AI
                </span>
              </Link>
              <p className="text-sm text-[#8E96A4] max-w-sm leading-relaxed">
                Manufacturing Quality Intelligence Platform
              </p>
            </div>

            {/* Navigation Columns */}
            <div className="md:col-span-6 grid grid-cols-2 gap-8 sm:gap-14">
              {[
                {
                  heading: "Platform",
                  links: [
                    { label: "Dashboard", href: "/" },
                    { label: "Inspection", href: "/inspections" },
                    { label: "Root Cause Analysis", href: "/root-cause" },
                    { label: "Production Graph", href: "/graph" },
                  ],
                },
                {
                  heading: "Explore",
                  links: [
                    { label: "Defect Intelligence", href: "/intelligence" },
                    { label: "Machine Health", href: "/machines" },
                    { label: "Corrective Actions", href: "/actions" },
                    { label: "Reports", href: "/reports" },
                  ],
                },
              ].map((col) => (
                <div key={col.heading} className="space-y-4">
                  <h2 className="text-[11px] font-mono-tech font-semibold uppercase tracking-[0.14em] text-[#E5E7EB]/90">
                    {col.heading}
                  </h2>
                  <ul className="space-y-2.5">
                    {col.links.map((item) => (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          className="group inline-flex items-center gap-2 text-[13px] text-[#8E96A4] hover:text-white transition-colors duration-200"
                        >
                          <span className="w-1 h-1 rounded-full bg-[#E9A184] opacity-0 group-hover:opacity-100 transition-opacity duration-200" />
                          <span className="group-hover:translate-x-0.5 transition-transform duration-200">
                            {item.label}
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Full-Width Animated Walking PPE Engineer Promenade */}
        <FooterWalkingCrew />

        <div className="relative max-w-[1440px] mx-auto px-6 lg:px-8 pt-6 pb-8">
          {/* Bottom Copyright Bar */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-[#9CA4B0]">
            <span>© 2026 QUALITYGRAPH AI. All rights reserved.</span>
            <span className="inline-flex items-center gap-2 text-[#A7B0BC]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#E9A184]/90 shadow-[0_0_8px_rgba(233,161,132,0.45)]" />
              <span>Built for Smarter Manufacturing</span>
            </span>
          </div>
        </div>
      </footer>

      {/* Guided Tour Drawer */}
      {demoTourOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Workflow Guide"
          className="no-print fixed bottom-4 right-4 z-50 w-[340px] max-w-[calc(100vw-2rem)] bg-[#29343A] text-white border border-[#1F282D] rounded-lg shadow-2xl p-4 space-y-2.5"
        >
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-mono-tech uppercase tracking-wider text-[#FFE5D9]">
              Workflow Guide · Step {activeStepObj.step} / {HACKATHON_DEMO_STEPS.length}
            </span>
            <button
              type="button"
              onClick={() => setDemoTourOpen(false)}
              aria-label="Close workflow guide"
              className="text-xs text-[#D1D7DB] hover:text-white cursor-pointer"
            >
              Close
            </button>
          </div>
          <div className="text-sm font-semibold">{activeStepObj.title}</div>
          <p className="text-xs text-[#D2D8DC] leading-relaxed">{activeStepObj.instruction}</p>
          <div className="flex items-center justify-between pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => goToStep(currentDemoStep - 1)}
              disabled={currentDemoStep <= 1}
              className="inline-flex items-center gap-1 px-2 py-1 text-xs rounded bg-[#36434A] disabled:opacity-40 hover:bg-[#425159] cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" /> Prev
            </button>
            <Link href={activeStepObj.route} className="text-[11px] font-mono-tech text-[#FFE5D9] hover:underline">
              Open {activeStepObj.route}
            </Link>
            <button
              type="button"
              onClick={() => goToStep(currentDemoStep + 1)}
              disabled={currentDemoStep >= HACKATHON_DEMO_STEPS.length}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded bg-[#FFE5D9] text-[#29343A] font-semibold disabled:opacity-40 hover:bg-[#FBD7C7] cursor-pointer"
            >
              Next <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
