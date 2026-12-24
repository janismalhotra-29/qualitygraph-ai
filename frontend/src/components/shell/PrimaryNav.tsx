"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { NAV_GROUPS } from "./navigation";

/** Drop-down menus on wide screens, a full-height drawer on small ones. */
export function PrimaryNav({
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
    const [baseHref, queryPart] = href.split("#")[0].split("?");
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
      {/* Menus */}
      <nav aria-label="Primary feature navigation" className="hidden xl:flex items-center gap-0.5 xl:gap-1">
        {NAV_GROUPS.map((group) => {
          const isActive = group.routes.includes(pathname);
          const isOpen = openMenu === group.id;
          const barStyle = `inline-flex items-center gap-1 px-3 text-sm font-medium h-14 border-b-[3px] border-t-[3px] border-t-transparent transition-colors whitespace-nowrap cursor-pointer ${
            isActive
              ? "border-b-signal text-white font-semibold"
              : "border-b-transparent text-steel-100 hover:text-white hover:bg-steel-700"
          }`;
          if (group.href) {
            return (
              <Link key={group.id} href={group.href} aria-current={isActive ? "page" : undefined} className={barStyle}>
                {group.label}
              </Link>
            );
          }
          return (
            <div key={group.id} className="relative">
              <button
                type="button"
                onClick={() => setOpenMenu(isOpen ? null : group.id)}
                aria-expanded={isOpen}
                className={barStyle}
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`w-3 h-3 text-steel-300 transition-transform duration-150 ${
                    isOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isOpen && (
                <div className="absolute left-0 top-full w-80 bg-white text-ink border border-line rounded-b-md shadow-xl p-1.5 space-y-0.5 z-50">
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
                            ? "bg-wash border-transparent text-ink"
                            : "border-transparent hover:bg-wash text-ink"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-link shrink-0 mt-0.5" />
                        <div className="min-w-0">
                          <div className="text-sm font-semibold leading-tight">{item.label}</div>
                          <div className="text-xs text-muted mt-0.5 leading-snug">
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
          className="xl:hidden fixed inset-x-0 top-14 bg-white border-t border-b border-line px-4 py-4 shadow-xl max-h-[80vh] overflow-y-auto z-50"
        >
          <div className="space-y-4">
            {NAV_GROUPS.map((group) => (
              <div key={group.id}>
                {group.href ? (
                  <Link href={group.href} onClick={() => setMobileOpen(false)} className="block text-sm font-semibold text-link">
                    {group.label}
                  </Link>
                ) : (
                  <div className="mb-1.5 text-sm font-semibold">{group.label}</div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const itemActive = isItemActive(item.href);
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMobileOpen(false)}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-sm border ${
                          itemActive
                            ? "bg-signal border-signal-line text-ink font-semibold"
                            : "bg-surface border-line text-ink hover:bg-wash"
                        }`}
                      >
                        <Icon className="w-4 h-4 text-link shrink-0" />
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
