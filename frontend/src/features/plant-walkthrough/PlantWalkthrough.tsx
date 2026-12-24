"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { stageCaption, traceLabels, type PlantFacts } from "./copy";
import { PlantCanvas } from "./PlantCanvas";
import type { ScreenAnchor } from "./scene/createPlantScene";
import type { TraceAnchor } from "./scene/trace";
import { STAGES, traceAt } from "./timeline";
import { useCanRender3d } from "./useCanRender3d";
import { useScrollRunway } from "./useScrollRunway";

interface PlantWalkthroughProps {
  plantName: string;
  facts: PlantFacts;
  /** Element id the "Open the dashboard" button goes to. */
  dashboardId: string;
}

/**
 * Opening scene of the home page: the visitor follows an engineer from the yard,
 * through the plant doors, to the inspection cell where a defect is traced back.
 * It never waits for the API; live figures appear in place when they arrive.
 */
export function PlantWalkthrough({ plantName, facts, dashboardId }: PlantWalkthroughProps) {
  const runwayRef = useRef<HTMLElement>(null);
  const labelRefs = useRef(new Map<TraceAnchor, HTMLElement>());
  const canRender3d = useCanRender3d();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const live = canRender3d && !failed;
  const { progress, stageIndex, travelTo } = useScrollRunway(runwayRef, live);

  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(runway);
    return () => observer.disconnect();
  }, []);

  const placeLabels = useCallback(
    (anchors: Record<TraceAnchor, ScreenAnchor>) => {
      const shown = traceAt(progress.current);
      for (const [name, el] of labelRefs.current) {
        const { x, y, visible } = anchors[name];
        el.style.opacity = visible && shown > 0.9 ? "1" : "0";
        el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, calc(-100% - 14px))`;
      }
    },
    [progress]
  );

  const openDashboard = () => document.getElementById(dashboardId)?.scrollIntoView();
  const caption = stageCaption(stageIndex, facts);
  const labels = traceLabels(facts);

  return (
    <section
      ref={runwayRef}
      aria-label="Plant walkthrough"
      className={`relative bg-steel-950 ${live ? "h-[700vh]" : ""}`}
    >
      <div className="sticky top-14 h-[calc(100svh-3.5rem)] min-h-[30rem] overflow-hidden">
        {STAGES.map((stage, i) => (
          <img
            key={stage.id}
            src={`/walkthrough/${stage.id}.webp`}
            alt=""
            loading={i === 0 ? "eager" : "lazy"}
            fetchPriority={i === 0 ? "high" : "auto"}
            className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
              i === stageIndex ? "opacity-100" : "opacity-0"
            }`}
          />
        ))}
        {live && (
          <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
            <PlantCanvas
              progress={progress}
              sign={plantName}
              visible={onScreen}
              onAnchors={placeLabels}
              onReady={() => setReady(true)}
              onUnavailable={() => setFailed(true)}
            />
          </div>
        )}

        <div aria-hidden="true" className="qg-walk-scrim pointer-events-none absolute inset-0" />

        {live &&
          labels.map((label) => (
            <div
              key={label.anchor}
              ref={(el) => {
                if (el) labelRefs.current.set(label.anchor, el);
                else labelRefs.current.delete(label.anchor);
              }}
              className="qg-trace-label pointer-events-none absolute left-0 top-0 hidden opacity-0 md:block"
            >
              <span className="block text-2xs text-steel-200">{label.kind}</span>
              <span className="block text-sm font-semibold text-white">{label.value}</span>
              <span className="block text-2xs text-steel-200">{label.detail}</span>
            </div>
          ))}

        <div className="pointer-events-none relative mx-auto flex h-full max-w-[1440px] flex-col justify-between px-4 pb-5 pt-8 lg:px-6 lg:pt-[12vh]">
          <div
            inert={stageIndex !== 0}
            className={`max-w-[34rem] text-white transition-opacity duration-300 ${
              stageIndex === 0 ? "opacity-100" : "opacity-0"
            }`}
          >
            <h1 className="qg-display text-4xl leading-[1.04] sm:text-5xl lg:text-6xl">
              Follow a defect back through the plant
            </h1>
            <p className="mt-4 max-w-md text-base leading-relaxed text-steel-100">
              QualityGraph AI inspects metal parts, then shows which lot, machine and shift the bad ones share.
            </p>
            <div className="pointer-events-auto mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={() => travelTo(1)} className="qg-btn-signal px-5 py-3 text-sm">
                Walk into the plant
              </button>
              <button
                type="button"
                onClick={openDashboard}
                className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/40 bg-steel-950/55 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-steel-950/85"
              >
                Open the dashboard <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div aria-live="polite" className="min-h-[4.5rem] max-w-md text-white">
              {stageIndex > 0 && (
                <>
                  <p className="qg-display text-2xl">{STAGES[stageIndex].title}</p>
                  <p className="mt-1 text-sm leading-relaxed text-steel-100">{caption}</p>
                </>
              )}
            </div>
            <div
              role="group"
              aria-label="Walkthrough stages"
              className="pointer-events-auto grid grid-cols-4 gap-1.5 lg:w-[34rem]"
            >
              {STAGES.map((stage, i) => (
                <button
                  key={stage.id}
                  type="button"
                  aria-pressed={i === stageIndex}
                  aria-label={`Stage ${i + 1}: ${stage.label}`}
                  onClick={() => travelTo(i)}
                  className={`cursor-pointer border-t-4 bg-steel-950/60 px-2.5 py-2 text-left text-xs font-medium transition-colors hover:bg-steel-950/90 ${
                    i <= stageIndex ? "border-signal text-white" : "border-white/35 text-steel-100"
                  }`}
                >
                  {stage.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
