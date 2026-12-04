"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Activity,
  Camera,
  ChevronLeft,
  ChevronRight,
  Database,
  Factory as FactoryIcon,
  FileSpreadsheet,
  FlaskConical,
  GitFork,
  Layers,
  Menu,
  Microscope,
  PlayCircle,
  Radar,
  RefreshCw,
  ShieldAlert,
  X,
} from "lucide-react";
import { HACKATHON_DEMO_STEPS, useFactory } from "@/context/FactoryContext";

const NAV_GROUPS = [
  {
    heading: "Operations",
    items: [
      { href: "/", label: "Executive Overview", icon: Activity },
      { href: "/studio", label: "Defect Detection Studio", icon: Camera },
      { href: "/import", label: "Data Import Centre", icon: FileSpreadsheet },
    ],
  },
  {
    heading: "Investigation",
    items: [
      { href: "/intelligence", label: "Defect Intelligence", icon: Radar },
      { href: "/root-cause", label: "Root-Cause Lab", icon: Microscope },
      { href: "/graph", label: "Production Graph", icon: GitFork },
      { href: "/impact", label: "Affected Batch Impact", icon: Layers },
    ],
  },
  {
    heading: "Verification & Audit",
    items: [
      { href: "/experiments", label: "AI Experiment Planner", icon: FlaskConical },
      { href: "/reports", label: "Reports & Exports", icon: Database },
    ],
  },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    factories,
    factoryId,
    activeFactory,
    setFactoryId,
    resettingDemo,
    resetDemoData,
    demoTourOpen,
    setDemoTourOpen,
    currentDemoStep,
    setCurrentDemoStep,
  } = useFactory();
  const [mobileOpen, setMobileOpen] = useState(false);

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
    <div className="min-h-screen flex bg-[#f4f6f8] text-[#111827]">
      {/* Mobile Sidebar Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/40 lg:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Left Industrial Graphite Rail */}
      <aside
        className={`no-print fixed lg:static inset-y-0 left-0 z-50 w-64 shrink-0 bg-[#161b22] text-slate-200 flex flex-col border-r border-slate-800 transition-transform duration-150 ${
          mobileOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="h-14 px-4 flex items-center justify-between border-b border-slate-800">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="w-7 h-7 bg-[#0e6ba8] text-white flex items-center justify-center rounded-sm font-mono-tech text-xs font-bold tracking-tight">
              QG
            </div>
            <div>
              <div className="text-sm font-semibold tracking-tight text-white leading-none">
                QUALITYGRAPH AI
              </div>
              <div className="text-[10px] font-mono-tech text-slate-400 mt-0.5 uppercase tracking-wider">
                Quality Intelligence
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden text-slate-400 hover:text-white"
            aria-label="Close navigation"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-6">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <div className="px-2.5 mb-2 text-[10px] font-mono-tech font-semibold uppercase tracking-widest text-slate-500">
                {group.heading}
              </div>
              <div className="space-y-1">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileOpen(false)}
                      className={`flex items-center gap-2.5 px-2.5 py-2 text-[13px] rounded-sm transition-colors ${
                        active
                          ? "bg-[#1f2937] text-white font-medium border-l-2 border-[#38bdf8]"
                          : "text-slate-300 hover:bg-[#1f2630] hover:text-white border-l-2 border-transparent"
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${active ? "text-[#38bdf8]" : "text-slate-400"}`} />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800 bg-[#11151b]">
          <div className="text-[11px] text-slate-400 leading-relaxed">
            <span className="text-slate-200 font-medium block mb-0.5">Traceability Pipeline</span>
            Image → Detection → Production Lineage → Statistical Cause → Batch Impact → Action
          </div>
        </div>
      </aside>

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Industrial Bar */}
        <header className="no-print h-14 bg-white border-b border-[#dde2e8] px-4 lg:px-6 flex items-center justify-between gap-3 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-sm"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>

            <div className="flex items-center gap-2">
              <FactoryIcon className="w-4 h-4 text-[#0e6ba8] shrink-0 hidden sm:block" />
              <label htmlFor="factory-select" className="sr-only">
                Select Factory
              </label>
              <select
                id="factory-select"
                value={factoryId}
                onChange={(e) => setFactoryId(e.target.value)}
                className="text-xs sm:text-sm font-medium bg-[#f8fafc] border border-[#cbd5e1] rounded-sm px-2.5 py-1.5 text-slate-800 focus:outline-none focus:border-[#0e6ba8]"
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

            {activeFactory?.is_demo && (
              <span className="hidden md:inline-flex items-center gap-1.5 px-2 py-0.5 text-[11px] font-mono-tech font-medium bg-amber-50 text-amber-800 border border-amber-200 rounded-sm">
                <ShieldAlert className="w-3.5 h-3.5" />
                SYNTHETIC DEMO DATA
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDemoTourOpen(!demoTourOpen)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-sm border transition-colors ${
                demoTourOpen
                  ? "bg-[#0e6ba8] text-white border-[#0e6ba8]"
                  : "bg-white text-[#0e6ba8] border-[#0e6ba8]/40 hover:bg-sky-50"
              }`}
            >
              <PlayCircle className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Guided Demo</span>
            </button>

            <button
              type="button"
              onClick={() => void resetDemoData()}
              disabled={resettingDemo}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 rounded-sm disabled:opacity-60"
              title="Reset and reload synthetic factory demonstration dataset"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resettingDemo ? "animate-spin" : ""}`} />
              <span className="hidden sm:inline">
                {resettingDemo ? "Resetting..." : "Load / Reset Demo"}
              </span>
            </button>
          </div>
        </header>

        {/* Guided Hackathon Demo Tour Bar */}
        {demoTourOpen && (
          <div className="no-print bg-[#1f2630] text-slate-100 border-b border-slate-700 px-4 lg:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <span className="px-2 py-0.5 text-[11px] font-mono-tech font-semibold bg-[#0e6ba8] text-white rounded-sm shrink-0">
                STEP {activeStepObj.step} / {HACKATHON_DEMO_STEPS.length}
              </span>
              <div className="min-w-0">
                <span className="text-xs font-semibold text-white mr-2">{activeStepObj.title}:</span>
                <span className="text-xs text-slate-300">{activeStepObj.instruction}</span>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => goToStep(currentDemoStep - 1)}
                disabled={currentDemoStep <= 1}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-slate-700 hover:bg-slate-600 rounded-sm disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                onClick={() => goToStep(currentDemoStep + 1)}
                disabled={currentDemoStep >= HACKATHON_DEMO_STEPS.length}
                className="inline-flex items-center gap-1 px-2 py-1 text-xs bg-[#0b7a75] hover:bg-[#09635f] text-white rounded-sm disabled:opacity-40"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setDemoTourOpen(false)}
                className="p-1 text-slate-400 hover:text-white"
                aria-label="Close demo guide"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">{children}</main>
      </div>
    </div>
  );
}
