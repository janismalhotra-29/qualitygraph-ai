"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { ArrowDown, ArrowRight, Camera, Microscope } from "lucide-react";
import { FactoryCinemaCanvas } from "./FactoryCinemaCanvas";
import { useFactory } from "@/context/FactoryContext";

export interface HeroStoryProps {
  factoryName: string;
  industry: string;
  location: string;
  isDemo: boolean;
  totalInspected: number;
  defectiveProducts: number;
  defectRatePct: number;
  flaggedBatches: number;
  exposedInventory: number;
  nodeCount?: number;
  edgeCount?: number;
  topFactorLabel?: string | null;
  topFactorDetail?: string | null;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const envelope = (p: number, a: number, b: number, c: number, d: number) => {
  if (p <= a || p >= d) return 0;
  if (p < b) return (p - a) / Math.max(0.001, b - a);
  if (p > c) return (d - p) / Math.max(0.001, d - c);
  return 1;
};

/**
 * Scroll-driven 5-scene industrial journey:
 * 1. Engineer walks toward realistic factory exterior as camera tracks behind & doors part
 * 2. Camera enters CNC/robotics manufacturing aisle with moving machinery & conveyors
 * 3. Optical inspection gantry scans machined alloy part and flags a defect
 * 4. Technical lineage & root-cause connection traces supplier/lot/machine -> batch impact
 * 5. Smooth transition into "Explore QualityGraph AI" -> functional Executive Dashboard
 */
export function FactoryHeroStory(props: HeroStoryProps) {
  const { setIntroCompleted } = useFactory();
  const runwayRef = useRef<HTMLDivElement | null>(null);
  const progressRef = useRef(0);
  const lastQuantizedProgressRef = useRef(-1);
  const skippingRef = useRef(false);
  const [progress, setProgress] = useState(0);
  const [stageInView, setStageInView] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);

  const telemetry = useMemo(
    () => ({
      factoryName: props.factoryName,
      flaggedBatches: props.flaggedBatches,
      exposedInventory: props.exposedInventory,
      defectiveProducts: props.defectiveProducts,
      totalInspected: props.totalInspected,
      defectRatePct: props.defectRatePct,
      topFactorLabel: props.topFactorLabel,
    }),
    [
      props.defectRatePct,
      props.defectiveProducts,
      props.exposedInventory,
      props.factoryName,
      props.flaggedBatches,
      props.topFactorLabel,
      props.totalInspected,
    ]
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updateRM = () => setReducedMotion(mq.matches);
    updateRM();
    mq.addEventListener?.("change", updateRM);

    const syncIntroVisibility = (scrollProgress?: number) => {
      if (skippingRef.current) return;
      const ws = document.getElementById("dashboard-workspace");
      const pastWorkspaceTop = ws ? ws.getBoundingClientRect().top <= 110 : false;
      if (pastWorkspaceTop || (scrollProgress !== undefined && scrollProgress >= 0.96)) {
        setIntroCompleted(true);
      } else if ((scrollProgress === undefined || scrollProgress < 0.88) && !pastWorkspaceTop) {
        setIntroCompleted(false);
      }
    };

    syncIntroVisibility(window.scrollY > 100 ? undefined : 0);

    const onScroll = () => syncIntroVisibility(progressRef.current);
    window.addEventListener("scroll", onScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => entries.forEach((entry) => setStageInView(entry.isIntersecting)),
      { threshold: 0.01 }
    );
    if (runwayRef.current) observer.observe(runwayRef.current);

    let ctx: gsap.Context | null = null;
    if (!mq.matches && runwayRef.current) {
      try {
        gsap.registerPlugin(ScrollTrigger);
        ctx = gsap.context(() => {
          ScrollTrigger.create({
            trigger: runwayRef.current,
            start: "top top",
            end: "bottom bottom",
            scrub: 0.55,
            onUpdate: (self) => {
              const nextP = clamp01(self.progress);
              progressRef.current = nextP;
              const quantized = Math.round(nextP * 25) / 25;
              if (quantized !== lastQuantizedProgressRef.current) {
                lastQuantizedProgressRef.current = quantized;
                setProgress(quantized);
              }
              syncIntroVisibility(nextP);
            },
          });
        }, runwayRef);
      } catch {
        // fallback if ScrollTrigger fails to initialize
      }
    }

    return () => {
      mq.removeEventListener?.("change", updateRM);
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
      ctx?.revert();
    };
  }, [setIntroCompleted]);

  const scrollToDashboard = () => {
    skippingRef.current = true;
    setIntroCompleted(true);
    const el = document.getElementById("dashboard-workspace");
    if (el) el.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth", block: "start" });
    window.setTimeout(() => {
      skippingRef.current = false;
    }, 1100);
  };

  const jumpToStage = (targetP: number) => {
    if (reducedMotion) {
      progressRef.current = targetP;
      setProgress(targetP);
      if (targetP >= 0.96) setIntroCompleted(true);
      return;
    }
    const el = runwayRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const docTop = window.scrollY + rect.top;
    const scrollable = Math.max(1, el.offsetHeight - window.innerHeight);
    window.scrollTo({
      top: Math.max(0, docTop + scrollable * targetP),
      behavior: "smooth",
    });
  };

  const p = progress;

  // Camera follow transforms and crossfades synced to scroll progress
  const s1Opacity = reducedMotion ? (p < 0.25 ? 1 : 0) : clamp01(1 - (p - 0.19) / 0.10);
  const s1Scale = reducedMotion ? 1 : 1 + clamp01(p / 0.27) * 1.15;

  // Factory bay door panels aligned to centered doorway in scene1-exterior.webp (fade/slide cleanly into interior)
  const doorProgress = clamp01((p - 0.08) / 0.16);
  const doorSlidePct = reducedMotion ? 0 : doorProgress * 92;

  const s2Opacity = reducedMotion
    ? p >= 0.25 && p < 0.5 ? 1 : 0
    : envelope(p, 0.17, 0.27, 0.49, 0.57);
  const s2Scale = reducedMotion ? 1 : 1 + clamp01((p - 0.17) / 0.38) * 0.58;

  const s3Opacity = reducedMotion
    ? p >= 0.5 && p < 0.75 ? 1 : 0
    : envelope(p, 0.48, 0.55, 0.72, 0.80);
  const s3Scale = reducedMotion ? 1 : 1 + clamp01((p - 0.48) / 0.30) * 0.22;

  const activeCaption =
    p < 0.24
      ? {
          step: "01",
          label: "Facility Exterior Approach",
          detail: `${props.factoryName} · Follow inspection engineering onto the shop floor.`,
        }
      : p < 0.50
      ? {
          step: "02",
          label: "Manufacturing & Machining Floor",
          detail: "CNC cells, automated robotic arms, and steel components along synchronous conveyor lines.",
        }
      : p < 0.75
      ? {
          step: "03",
          label: "Optical Quality Inspection",
          detail: "Inline optical vision station scanning machined components and isolating surface defects.",
        }
      : {
          step: "04",
          label: "Root Cause & Production Lineage",
          detail: "Detected defects connect upstream to specific material lots, machines, batches, and inventory scope.",
        };

  return (
    <div className="-mx-4 lg:-mx-6 mb-6">
      {/* Scroll-Driven Sticky Factory Cinema Stage (Full 100vh without reserved navbar gap) */}
      <section
        ref={runwayRef}
        aria-label="Interactive Factory Walkthrough"
        className={`relative bg-[#1F2428] ${reducedMotion ? "min-h-[85vh]" : "h-[440vh]"}`}
      >
        <div
          className={`${
            reducedMotion ? "relative min-h-[85vh]" : "sticky top-0 h-screen"
          } w-full overflow-hidden bg-[#1F2428] border-b border-[#1A1E22]`}
        >
          {/* SCENE 1: Empty Realistic Exterior Plate + Split Steel Bay Door Rig */}
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              opacity: s1Opacity,
              transform: `scale(${s1Scale.toFixed(4)}) translate3d(0, 0, 0)`,
              transformOrigin: "50% 56%",
              pointerEvents: s1Opacity > 0.2 ? "auto" : "none",
            }}
          >
            <img
              src="/cinema/scene1-exterior.webp"
              alt="Industrial manufacturing plant concrete entrance walkway and steel loading bay"
              className="w-full h-full object-cover object-center select-none"
              loading="eager"
            />

            {/* Synchronized Doorway Preview: Interior lights & bay opening behind parting doors */}
            {doorProgress > 0.02 && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute left-[42.4%] top-[42.8%] w-[15.2%] h-[25.5%] overflow-hidden bg-[#1D2226]"
              >
                <img
                  src="/cinema/scene2-interior.webp"
                  alt=""
                  className="w-full h-full object-cover object-center opacity-95"
                />
                {/* Left Sliding Industrial Door Panel */}
                <div
                  className="absolute inset-y-0 left-0 w-1/2 bg-[#7A838A] border-r-2 border-[#E9A184] shadow-md"
                  style={{ transform: `translate3d(-${doorSlidePct.toFixed(1)}%, 0, 0)` }}
                />
                {/* Right Sliding Industrial Door Panel */}
                <div
                  className="absolute inset-y-0 right-0 w-1/2 bg-[#7A838A] border-l-2 border-[#E9A184] shadow-md"
                  style={{ transform: `translate3d(${doorSlidePct.toFixed(1)}%, 0, 0)` }}
                />
              </div>
            )}

            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#1F2428]/75 via-transparent to-[#1F2428]/55"
            />
          </div>

          {/* SCENE 2: Realistic CNC & Robotics Manufacturing Hall */}
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              opacity: s2Opacity,
              transform: `scale(${s2Scale.toFixed(4)}) translate3d(0, 0, 0)`,
              transformOrigin: "50% 52%",
              pointerEvents: "none",
            }}
          >
            <img
              src="/cinema/scene2-interior.webp"
              alt="Inside precision CNC manufacturing plant with robotic arms and roller conveyors"
              className="w-full h-full object-cover object-center select-none"
              loading="lazy"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#1F2428]/70 via-transparent to-[#1F2428]/35"
            />
          </div>

          {/* SCENE 3: Realistic Optical Inspection Station */}
          <div
            className="absolute inset-0 will-change-transform"
            style={{
              opacity: s3Opacity,
              transform: `scale(${s3Scale.toFixed(4)}) translate3d(0, 0, 0)`,
              transformOrigin: "50% 56%",
              pointerEvents: "none",
            }}
          >
            <img
              src="/cinema/scene3-inspection.webp"
              alt="Optical inspection camera gantry scanning machined metal housings along roller conveyor"
              className="w-full h-full object-cover object-center select-none"
              loading="lazy"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-[#1F2428]/75 via-transparent to-[#1F2428]/35"
            />
          </div>

          {/* LIVE ARTICULATED ENGINEER, CONVEYORS, OPTICAL SWEEP & LINEAGE OVERLAY */}
          <FactoryCinemaCanvas
            progressRef={progressRef}
            active={stageInView}
            reducedMotion={reducedMotion}
            telemetry={telemetry}
          />

          {/* Clean Restrained Industrial Framing Overlays (Zero Noisy Telemetry Badges) */}
          <div className="relative z-30 h-full max-w-[1440px] mx-auto px-5 sm:px-8 lg:px-10 py-4 flex flex-col justify-between pointer-events-none">
            {/* Compact Top-Edge Title Strip in Scene 1 (Keeps Factory & Walking Engineer Unobstructed) */}
            <div className="flex items-center justify-between gap-3">
              <div
                className="transition-opacity duration-200 pointer-events-auto flex flex-wrap items-center gap-x-4 gap-y-2 bg-[#29343A]/72 backdrop-blur-sm border border-white/12 rounded-md px-3.5 py-2 text-white shadow-sm"
                style={{ opacity: s1Opacity > 0.15 ? s1Opacity : 0, pointerEvents: s1Opacity > 0.15 ? "auto" : "none" }}
              >
                <div className="flex items-baseline gap-2.5 min-w-0">
                  <h1 className="text-sm sm:text-base font-semibold tracking-tight text-white whitespace-nowrap">
                    QUALITYGRAPH AI
                  </h1>
                  <span className="hidden lg:inline text-xs text-[#D8DEE2] truncate max-w-md">
                    Scroll to enter {props.factoryName} — optical inspection &amp; root-cause tracing
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={scrollToDashboard}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold rounded bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] transition-colors cursor-pointer"
                  >
                    Open Dashboard
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => jumpToStage(0.28)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium rounded bg-white/10 hover:bg-white/18 text-white border border-white/15 transition-colors cursor-pointer"
                  >
                    Enter Plant
                    <ArrowRight className="w-3 h-3 text-[#FFE5D9]" />
                  </button>
                </div>
              </div>

              {/* Clean Reduced-Motion / Quick Stage Stepper Pill on Right Edge */}
              <div
                role="group"
                aria-label="Walkthrough stages"
                className="pointer-events-auto hidden md:flex items-center gap-1 bg-[#29343A]/88 border border-white/15 rounded-md px-2 py-1 text-[11px] font-mono-tech text-[#C7CFD5] shrink-0"
              >
                {[
                  { label: "01", title: "Facility Exterior Approach", target: 0.04, active: p < 0.24 },
                  { label: "02", title: "Manufacturing & Machining Floor", target: 0.34, active: p >= 0.24 && p < 0.50 },
                  { label: "03", title: "Optical Quality Inspection", target: 0.62, active: p >= 0.50 && p < 0.75 },
                  { label: "04", title: "Root Cause & Production Lineage", target: 0.88, active: p >= 0.75 },
                ].map((s) => (
                  <button
                    key={s.label}
                    type="button"
                    aria-pressed={s.active}
                    aria-label={`Stage ${s.label}: ${s.title}`}
                    onClick={() => jumpToStage(s.target)}
                    className={`px-2 py-0.5 rounded transition-colors cursor-pointer ${
                      s.active ? "bg-[#FFE5D9] text-[#29343A] font-semibold" : "hover:bg-white/10"
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Bottom Scene Caption Bar (Compact on mobile so engineer remains clearly visible) */}
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div className="bg-[#29343A]/88 border border-white/15 rounded-md px-3 py-1.5 sm:px-4 sm:py-2.5 text-white max-w-xl shadow-md">
                <div className="flex items-center gap-2 text-[10px] font-mono-tech uppercase tracking-wider text-[#FFE5D9]">
                  <span>Stage {activeCaption.step} / 04</span>
                  <span className="text-[#C7CFD5]" aria-hidden="true">·</span>
                  <span className="text-[#D8DEE2]">{activeCaption.label}</span>
                </div>
                <p className="hidden sm:block text-xs text-[#E8ECEF] mt-0.5 leading-snug">{activeCaption.detail}</p>
              </div>

              <div className="text-[11px] font-mono-tech text-[#D8DEE2] bg-[#29343A]/88 border border-white/15 rounded-md px-3 py-1.5">
                {Math.round(p * 100)}% SCROLL
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SCENE 5: Transition Bar into the Functional QUALITYGRAPH AI Platform */}
      <section className="bg-[#29343A] text-white border-b border-[#1E272B] px-4 lg:px-6 py-8">
        <div className="max-w-[1440px] mx-auto flex flex-col lg:flex-row lg:items-center justify-between gap-5">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-white">Explore QualityGraph AI</h2>
            <p className="text-xs sm:text-sm text-[#CBD3D8] mt-1">
              Proceed to the live executive operations dashboard or open specialized inspection and root-cause tools
              directly.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={scrollToDashboard}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-md bg-[#FFE5D9] hover:bg-[#FBD7C7] text-[#29343A] border border-[#E9A184] transition-colors cursor-pointer"
            >
              Open Dashboard
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-md bg-[#344148] hover:bg-[#3F4E56] text-white border border-white/15 transition-colors"
            >
              <Camera className="w-3.5 h-3.5 text-[#FFE5D9]" />
              Defect Studio
            </Link>
            <Link
              href="/root-cause"
              className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium rounded-md bg-[#344148] hover:bg-[#3F4E56] text-white border border-white/15 transition-colors"
            >
              <Microscope className="w-3.5 h-3.5 text-[#9FD5BE]" />
              Root Cause Lab
            </Link>
            <Link
              href="/inspections"
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#D8DEE2] hover:text-white transition-colors"
            >
              Inspection History <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
