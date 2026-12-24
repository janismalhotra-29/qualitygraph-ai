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
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-muted">
        <Link href={sectionHref} className="font-medium text-link hover:underline">
          {sectionLabel}
        </Link>
        <ChevronRight className="w-3.5 h-3.5 text-muted" />
        <span className="font-semibold text-ink">{currentLabel}</span>
      </nav>

      <Link
        href={sectionHref}
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-white border border-line hover:bg-wash text-ink font-medium transition-colors"
      >
        <ArrowLeft className="w-3.5 h-3.5 text-link" />
        {backLabel || `Back to ${sectionLabel}`}
      </Link>
    </div>
  );
}

interface FeatureOptionHubProps {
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
          <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
            <h1 className="text-ink">{title}</h1>
            {summaryBadge && (
              <span className="px-2.5 py-0.5 text-2xs font-data font-medium rounded bg-white text-muted border border-line">
                {summaryBadge}
              </span>
            )}
          </div>
          <p className="text-xs text-muted mt-1">{description}</p>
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
              className="qg-panel group flex items-start justify-between gap-4 border-l-4 p-5 transition-colors hover:border-l-signal hover:bg-surface"
            >
              <div className="flex items-start gap-3.5">
                <div className="w-9 h-9 rounded bg-ink flex items-center justify-center shrink-0">
                  <Icon className="w-4 h-4 text-signal" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="text-base font-semibold text-ink group-hover:text-link transition-colors">
                      {opt.title}
                    </h2>
                    {opt.meta && (
                      <span className="text-2xs font-data text-muted bg-surface border border-line px-2 py-0.5 rounded">
                        {opt.meta}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-muted mt-1.5 leading-relaxed">{opt.description}</p>
                </div>
              </div>
              <ArrowRight className="mt-1 h-4 w-4 shrink-0 text-link" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
    </div>
  );
}
