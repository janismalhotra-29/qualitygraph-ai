"use client";

import { useImperativeHandle, useRef, type Ref } from "react";
import type { PlantLabel } from "./copy";
import type { ScreenAnchors } from "./scene/createPlantScene";
import { crackAt, indoorsAt, traceAt } from "./timeline";

export interface PlantLabelsHandle {
  place: (anchors: ScreenAnchors, progress: number) => void;
}

/** Machine tags appear as you walk up to them and leave before you pass. */
const TAG_RANGE = { near: 7.5, far: 21 } as const;
const EDGE = 90;

function isShown(label: PlantLabel, depth: number, progress: number) {
  const trace = traceAt(progress);
  switch (label.during) {
    case "floor":
      return trace === 0 && indoorsAt(progress) > 0.6 && depth > TAG_RANGE.near && depth < TAG_RANGE.far;
    case "crack":
      return trace === 0 && crackAt(progress) > 0.9;
    case "trace":
      return trace > 0.9;
  }
}

/** Live figures pinned to places in the 3D plant. Moved directly, without React, on every frame. */
export function PlantLabels({ labels, ref }: { labels: PlantLabel[]; ref: Ref<PlantLabelsHandle> }) {
  const elements = useRef(new Map<string, HTMLElement>());

  useImperativeHandle(ref, () => ({
    place(anchors, progress) {
      for (const label of labels) {
        const el = elements.current.get(label.anchor);
        const anchor = anchors.get(label.anchor);
        if (!el || !anchor) continue;
        const inFrame = anchor.x > EDGE && anchor.x < window.innerWidth - EDGE;
        el.style.opacity = anchor.depth > 0 && inFrame && isShown(label, anchor.depth, progress) ? "1" : "0";
        el.style.transform = `translate(${anchor.x.toFixed(1)}px, ${anchor.y.toFixed(1)}px) translate(-50%, calc(-100% - 12px))`;
      }
    },
  }));

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 hidden sm:block">
      {labels.map((label) => (
        <div
          key={label.anchor}
          ref={(el) => {
            if (el) elements.current.set(label.anchor, el);
            else elements.current.delete(label.anchor);
          }}
          className={`qg-plant-label ${label.tone === "alert" ? "border-b-[#ff5a26]" : "border-b-[#2fe08a]"}`}
        >
          <span className="block text-2xs text-steel-200">{label.kind}</span>
          <span className="block text-sm font-semibold text-white">{label.value}</span>
          {label.detail && <span className="block text-2xs text-steel-200">{label.detail}</span>}
        </div>
      ))}
    </div>
  );
}
