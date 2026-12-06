"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { X } from "lucide-react";

export interface DrawerTab {
  id: string;
  label: string;
  content: React.ReactNode;
}

interface RecordDetailDrawerProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  badge?: React.ReactNode;
  tabs?: DrawerTab[];
  children?: React.ReactNode;
  footer?: React.ReactNode;
}

/**
 * Clean right-side detail drawer for inspecting, editing, and navigating related manufacturing records.
 */
export function RecordDetailDrawer({
  open,
  onClose,
  title,
  subtitle,
  badge,
  tabs,
  children,
  footer,
}: RecordDetailDrawerProps) {
  const [activeTab, setActiveTab] = useState<string>(tabs?.[0]?.id ?? "");
  const headingId = useId();
  const drawerRef = useRef<HTMLElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (tabs && tabs.length > 0) {
      setActiveTab(tabs[0].id);
    }
    // Reset only when the inspected record title changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title]);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key === "Tab" && drawerRef.current) {
        const focusables = drawerRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), textarea:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        );
        if (focusables.length === 0) return;
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const currentTab = tabs?.find((t) => t.id === activeTab) || tabs?.[0];

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        aria-hidden="true"
        onClick={onClose}
        className="fixed inset-0 bg-[#29343A]/35 backdrop-blur-[1px]"
      />
      <aside
        ref={drawerRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={headingId}
        className="relative z-10 w-full max-w-lg bg-white border-l border-[#E8E3DF] shadow-2xl flex flex-col h-full"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E8E3DF] bg-[#FAF9F7] flex items-start justify-between gap-3">
          <div className="min-w-0">
            {subtitle && (
              <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#9E4F36]">
                {subtitle}
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2 mt-0.5">
              <h2 id={headingId} className="text-base font-semibold text-[#29343A] truncate">{title}</h2>
              {badge}
            </div>
          </div>
          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close detail view"
            className="p-1.5 rounded text-[#556068] hover:text-[#29343A] hover:bg-[#FFE5D9]/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Optional Tabs */}
        {tabs && tabs.length > 1 && (
          <div role="tablist" aria-label="Record detail sections" className="px-5 pt-2.5 border-b border-[#E8E3DF] flex items-center gap-1.5 bg-white">
            {tabs.map((tab) => {
              const isSel = tab.id === currentTab?.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isSel}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-t-md border-b-2 transition-colors cursor-pointer ${
                    isSel
                      ? "bg-[#FFF4EF] text-[#29343A] border-[#9E4F36]"
                      : "text-[#556068] border-transparent hover:text-[#29343A]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        )}

        {/* Body */}
        <div role="tabpanel" className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {tabs ? currentTab?.content : children}
        </div>

        {/* Footer Actions */}
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E8E3DF] bg-[#FAF9F7] flex flex-wrap items-center justify-end gap-2">
            {footer}
          </div>
        )}
      </aside>
    </div>
  );
}

export function DetailSection({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-2">
      <h3 className="text-[11px] font-mono-tech uppercase tracking-wider text-[#556068] border-b border-[#E8E3DF] pb-1">
        {title}
      </h3>
      <div className="space-y-1.5 text-xs">{children}</div>
    </section>
  );
}

export function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-1">
      <span className="text-[#556068] shrink-0">{label}</span>
      <span className="text-[#29343A] font-medium text-right break-words">{value}</span>
    </div>
  );
}
