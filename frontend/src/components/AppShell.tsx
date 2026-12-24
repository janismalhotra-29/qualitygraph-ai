"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, PlayCircle, RefreshCw, X } from "lucide-react";
import { PrimaryNav } from "@/components/shell/PrimaryNav";
import { ServerStatusBanner } from "@/components/shell/ServerStatusBanner";
import { SiteFooter } from "@/components/shell/SiteFooter";
import { TourPanel } from "@/components/shell/TourPanel";
import { useFactory } from "@/context/FactoryContext";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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
  } = useFactory();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const headerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const onMouseDown = (e: MouseEvent) => {
      if (!headerRef.current?.contains(e.target as Node)) setOpenMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpenMenu(null);
      setMobileOpen(false);
      setDemoTourOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [setDemoTourOpen]);

  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() =>
      document.documentElement.style.setProperty("--header-height", `${header.offsetHeight}px`)
    );
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-canvas text-ink">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:rounded-md focus:bg-signal focus:px-3 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink"
      >
        Skip to main content
      </a>

      <header ref={headerRef} className="no-print sticky top-0 z-40">
        <div className="qg-on-dark h-14 bg-ink text-white">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-2 px-3 xl:px-6">
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-expanded={mobileOpen}
              aria-label="Toggle navigation menu"
              className="cursor-pointer rounded p-1.5 hover:bg-steel-700 xl:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link href="/" aria-label="QualityGraph AI home" className="qg-display whitespace-nowrap text-lg">
              QualityGraph AI
            </Link>
          </div>

          <Suspense fallback={null}>
            <PrimaryNav
              pathname={pathname}
              openMenu={openMenu}
              setOpenMenu={setOpenMenu}
              mobileOpen={mobileOpen}
              setMobileOpen={setMobileOpen}
            />
          </Suspense>

          <div className="flex shrink-0 items-center gap-1">
            <label htmlFor="factory-select" className="sr-only">
              Select plant
            </label>
            <select
              id="factory-select"
              value={factoryId}
              onChange={(e) => setFactoryId(e.target.value)}
              className="max-w-[8.5rem] cursor-pointer truncate rounded-md border border-steel-300/50 bg-steel-800 px-2 py-1.5 text-xs font-medium text-white sm:max-w-[10rem]"
            >
              {factories.length === 0 && <option value={factoryId}>PrecisionForge MSME — Plant A</option>}
              {factories.map((factory) => (
                <option key={factory.id} value={factory.id}>
                  {factory.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setDemoTourOpen(!demoTourOpen)}
              aria-pressed={demoTourOpen}
              aria-label="Guided tour"
              title="Guided tour"
              className={`hidden cursor-pointer rounded-md p-2 transition-colors md:inline-flex ${
                demoTourOpen ? "bg-signal text-ink" : "text-steel-100 hover:bg-steel-700 hover:text-white"
              }`}
            >
              <PlayCircle className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => void resetDemoData()}
              disabled={resettingDemo}
              aria-label="Reload demo dataset"
              title="Reload demo dataset"
              className="inline-flex cursor-pointer rounded-md p-2 text-steel-100 transition-colors hover:bg-steel-700 hover:text-white disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${resettingDemo ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>
          </div>
        </div>
        </div>
        <ServerStatusBanner />
      </header>

      {resetDemoError && (
        <div
          role="alert"
          className="no-print flex items-center justify-between gap-3 border-b border-fault-line bg-fault-wash px-4 py-2.5 text-sm text-fault lg:px-6"
        >
          <span>{resetDemoError}</span>
          <button
            type="button"
            onClick={clearResetDemoError}
            aria-label="Dismiss reset error"
            className="cursor-pointer rounded px-2 py-1 font-medium hover:bg-white"
          >
            Dismiss
          </button>
        </div>
      )}

      <main
        id="main-content"
        tabIndex={-1}
        className={pathname === "/" ? "min-w-0 flex-1" : "mx-auto w-full min-w-0 max-w-[1440px] flex-1 px-4 py-5 lg:px-6"}
      >
        {children}
      </main>

      <SiteFooter />
      {demoTourOpen && <TourPanel />}
    </div>
  );
}
