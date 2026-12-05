"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, ChevronRight } from "lucide-react";

export interface FeatureOptionCard {
  id: string;
  title: string;
  description: string;
  href: string;
  meta?: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface FeatureBreadcrumbProps {
  sectionLabel: string;
  sectionHref: string;
  currentLabel: string;
  backLabel?: string;
}

/**
 * Clean breadcrumb and back button for progressively disclosed database modules.
 */
export function FeatureBreadcrumb({
  sectionLabel,
  sectionHref,
  currentLabel,
  backLabel,
}: FeatureBreadcrumbProps) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[#78838A]">
        <Link href={sectionHref} className="font-medium text-[#B9684D] hover:underline">
          {sectionLabel}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-[#78838A]" />
        <span className="font-semibold text-[#29343A]">{currentLabel}</span>
      </nav>

      <Link
        href={sectionHref}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-[#E8E3DF] hover:bg-[#FFF4EF] text-[#29343A] font-medium transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5 text-[#B9684D]" />
        {backLabel || `Back to ${sectionLabel}`}
      </Link>
    </div>
  );
}

interface FeatureOptionHubProps {
  categoryTag?: string;
  title: string;
  description: string;
  summaryBadge?: string;
  options: FeatureOptionCard[];
  footerNote?: React.ReactNode;
}

/**
 * Feature-first landing view showing organized capabilities before opening raw data tables.
 */
export function FeatureOptionHub({
  categoryTag,
  title,
  description,
  summaryBadge,
  options,
  footerNote,
}: FeatureOptionHubProps) {
  return (
    <div className="space-y-5">
      <div className="qg-page-header flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          {categoryTag && (
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#78838A]">
              {categoryTag}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
            <h1 className="text-xl font-semibold text-[#29343A] tracking-tight">{title}</h1>
            {summaryBadge && (
              <span className="px-2.5 py-0.5 text-[11px] font-mono-tech font-medium rounded-full bg-[#FFE5D9] text-[#29343A] border border-[#E9A184]">
                {summaryBadge}
              </span>
            )}
          </div>
          <p className="text-xs text-[#78838A] mt-1">{description}</p>
        </div>
        {footerNote && <div className="shrink-0">{footerNote}</div>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {options.map((opt) => {
          const Icon = opt.icon;
          return (
            <Link
              key={opt.id}
              href={opt.href}
              className="qg-panel p-5 flex flex-col justify-between gap-4 hover:border-[#E9A184] hover:bg-[#FFF4EF]/35 transition-colors group"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded-lg bg-[#FFF4EF] border border-[#FFE5D9] flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-[#B9684D]" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-sm font-semibold text-[#29343A] group-hover:text-[#B9684D] transition-colors">
                      {opt.title}
                    </h2>
                    {opt.meta && (
                      <span className="text-[11px] font-mono-tech text-[#78838A] bg-[#FAF9F7] border border-[#E8E3DF] px-2 py-0.5 rounded">
                        {opt.meta}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#78838A] mt-1.5 leading-relaxed">{opt.description}</p>
                </div>
              </div>

              <div className="flex items-center justify-end border-t border-[#EFECE8] pt-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md bg-[#FFE5D9] text-[#29343A] border border-[#E9A184] group-hover:bg-[#FBD7C7] transition-colors">
                  Explore <ArrowRight className="w-3.5 h-3.5 text-[#B9684D]" />
                </span>
              </div>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
