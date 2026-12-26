"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import { plantLabels, stageCaption, type PlantFacts } from "./copy";
import { PlantCanvas } from "./PlantCanvas";
import { PlantLabels, type PlantLabelsHandle } from "./PlantLabels";
import { STAGES } from "./timeline";
import { useCanRender3d } from "./useCanRender3d";
import { useScrollRunway } from "./useScrollRunway";

/** Places in the scene that can carry a machine tag (MACHINE_TAGS in scene/vision.ts). */
const MACHINE_TAG_COUNT = 4;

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
  const veilRef = useRef<HTMLDivElement>(null);
  const labelsRef = useRef<PlantLabelsHandle>(null);
  const headlineRef = useRef<HTMLDivElement>(null);
  const canRender3d = useCanRender3d();
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const live = canRender3d && !failed;
  const { progress, isTravelling, stageIndex, underway, travelTo, startTour } = useScrollRunway(runwayRef, veilRef, live);

  useEffect(() => {
    const runway = runwayRef.current;
    if (!runway) return;
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting));
    observer.observe(runway);
    return () => observer.disconnect();
  }, []);

  /** Measures the wrapped lines and buttons themselves; the blocks around them are wider. */
  const getHeadlineRight = () => {
    const contents = document.createRange();
    const rights = Array.from(headlineRef.current?.children ?? [], (child) => {
      contents.selectNodeContents(child);
      return contents.getBoundingClientRect().right;
    });
    return Math.max(0, ...rights);
  };
  const openDashboard = () => document.getElementById(dashboardId)?.scrollIntoView({ behavior: "instant" });
  const caption = stageCaption(stageIndex, facts);
  const labels = useMemo(() => plantLabels(facts, MACHINE_TAG_COUNT), [facts]);

  return (
    <section
      ref={runwayRef}
      aria-label="Plant walkthrough"
      className={`relative scroll-mt-(--header-height) bg-steel-950 ${live ? "h-[300vh]" : ""}`}
    >
      <div className="sticky top-(--header-height) h-[calc(100svh-var(--header-height))] min-h-[30rem] overflow-hidden">
        {STAGES.map((stage, i) => (
          <picture key={stage.id}>
            <source media="(orientation: portrait)" srcSet={`/walkthrough/${stage.id}-phone.webp`} />
            <img
              src={`/walkthrough/${stage.id}.webp`}
              alt=""
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : "auto"}
              className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 ${
                i === stageIndex ? "opacity-100" : "opacity-0"
              }`}
            />
          </picture>
        ))}
        {live && (
          <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
            <PlantCanvas
              progress={progress}
              isTravelling={isTravelling}
              sign={plantName}
              defectRatePct={facts.defectRatePct}
              visible={onScreen}
              getHeadlineRight={getHeadlineRight}
              onAnchors={(anchors, at) => labelsRef.current?.place(anchors, at)}
              onReady={() => setReady(true)}
              onUnavailable={() => setFailed(true)}
            />
          </div>
        )}

        <div ref={veilRef} aria-hidden="true" className="pointer-events-none absolute inset-0 bg-steel-950 opacity-0" />
        <div aria-hidden="true" className="qg-walk-scrim pointer-events-none absolute inset-0" />

        {live && <PlantLabels ref={labelsRef} labels={labels} />}

        {underway && (
          <button
            type="button"
            onClick={openDashboard}
            className={`absolute right-4 top-4 z-10 inline-flex cursor-pointer items-center gap-2 rounded-md px-4 py-2.5 text-sm font-semibold transition-colors lg:right-6 ${
              stageIndex === STAGES.length - 1
                ? "bg-signal text-ink hover:bg-signal-hover"
                : "border border-white/40 bg-steel-950/70 text-white hover:bg-steel-950"
            }`}
          >
            {stageIndex === STAGES.length - 1 ? "See it in the dashboard" : "Skip to dashboard"}
            <ArrowDown className="h-4 w-4" aria-hidden="true" />
          </button>
        )}

        <div className="pointer-events-none relative mx-auto flex h-full max-w-[1440px] flex-col justify-between px-4 pb-5 pt-8 lg:px-6 lg:pt-[13vh]">
          <div
            ref={headlineRef}
            inert={underway}
            className={`max-w-sm text-white xl:max-w-md 2xl:max-w-[31rem] transition-opacity duration-150 ${
              underway ? "opacity-0" : "opacity-100"
            }`}
          >
            <h1 className="qg-display text-4xl leading-[1.04] xl:text-5xl 2xl:text-6xl">
              Follow a defect back through the plant
            </h1>
            <p className="mt-4 max-w-sm text-base 2xl:max-w-md leading-relaxed text-steel-100">
              QualityGraph AI inspects metal parts, then shows which lot, machine and shift the bad ones share.
            </p>
            <div className="pointer-events-auto mt-6 flex flex-wrap gap-3">
              <button type="button" onClick={startTour} className="qg-btn-signal px-5 py-3 text-sm">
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
