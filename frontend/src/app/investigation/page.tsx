"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Fingerprint, FlaskConical, GitFork, Microscope, Radar } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useFactory } from "@/context/FactoryContext";
import { FeatureOptionHub } from "@/components/FeatureHub";

export default function InvestigationHubPage() {
  const { factoryId, activeFactory, refreshTick } = useFactory();
  const [counts, setCounts] = useState<{ investigations: number; experiments: number; factors: number } | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [invs, exps, rca] = await Promise.all([
          apiFetch<Array<{ id: string }>>(`/api/investigations?factory_id=${encodeURIComponent(factoryId)}`),
          apiFetch<Array<{ id: string }>>(`/api/experiments?factory_id=${encodeURIComponent(factoryId)}`),
          apiFetch<{ ranked_factors: Array<{ factor_id: string }> }>(
            `/api/analytics/root-cause?factory_id=${encodeURIComponent(factoryId)}&defect_category=all`
          ).catch(() => null),
        ]);
        if (!cancelled) {
          setCounts({
            investigations: invs.length,
            experiments: exps.length,
            factors: rca?.ranked_factors?.length ?? 0,
          });
        }
      } catch {
        if (!cancelled) setCounts(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [factoryId, refreshTick]);

  return (
    <FeatureOptionHub
      categoryTag="Investigation Workspace"
      title="Root Cause Overview"
      description={`Select an investigation module for ${activeFactory?.name ?? "selected plant"} to explore statistical findings, Defect DNA, or verification tests.`}
      summaryBadge={counts ? `${counts.investigations} investigations` : undefined}
      footerNote={
        <Link href="/graph" className="qg-btn-peach px-3.5 py-2 text-xs inline-flex items-center gap-1.5">
          <GitFork className="w-3.5 h-3.5 text-[#B9684D]" /> Production Graph
        </Link>
      }
      options={[
        {
          id: "rca",
          title: "Root Cause Investigations",
          description:
            "Fisher exact statistical tests, relative risk comparisons, and confounder analysis across lots, suppliers, machines, and shifts.",
          href: "/root-cause",
          meta: counts ? `${counts.factors} ranked factors` : undefined,
          icon: Microscope,
        },
        {
          id: "dna",
          title: "Defect DNA",
          description:
            "Compare morphological defect fingerprints and surface similarity descriptors across production batches and machines.",
          href: "/intelligence?tab=dna",
          meta: "Optical Matching",
          icon: Fingerprint,
        },
        {
          id: "evidence",
          title: "Evidence and Findings",
          description:
            "Design 2x2 factorial shop-floor verification protocols, log test outcomes, and inspect confirmed investigation findings.",
          href: "/experiments",
          meta: counts ? `${counts.experiments} protocols` : undefined,
          icon: FlaskConical,
        },
        {
          id: "blast",
          title: "Blast Radius & Simulator",
          description:
            "Trace multi-hop downstream lot/machine exposure, uninspected inventory scope, and What-If containment scenarios.",
          href: "/intelligence?tab=blast",
          meta: "Exposure Trace",
          icon: Radar,
        },
      ]}
    />
  );
}
