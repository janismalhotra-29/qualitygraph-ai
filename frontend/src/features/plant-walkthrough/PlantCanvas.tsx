"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { PlantScene, ScreenAnchors } from "./scene/createPlantScene";

interface PlantCanvasProps {
  progress: RefObject<number>;
  isTravelling: () => boolean;
  sign: string;
  defectRatePct: number | undefined;
  visible: boolean;
  getHeadlineRight: () => number;
  onAnchors: (anchors: ScreenAnchors, progress: number) => void;
  onReady: () => void;
  onUnavailable: () => void;
}

/** Owns the WebGL scene. Three.js is only downloaded when this mounts. */
export function PlantCanvas({ progress, isTravelling, sign, defectRatePct, visible, getHeadlineRight, onAnchors, onReady, onUnavailable }: PlantCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<PlantScene | null>(null);
  const latest = useRef({ sign, defectRatePct, visible, getHeadlineRight, onAnchors, onReady, onUnavailable });
  latest.current = { sign, defectRatePct, visible, getHeadlineRight, onAnchors, onReady, onUnavailable };

  useEffect(() => {
    let cancelled = false;
    import("./scene/createPlantScene")
      .then(({ createPlantScene }) => {
        if (cancelled || !canvasRef.current) return;
        const scene = createPlantScene({
          canvas: canvasRef.current,
          getProgress: () => progress.current,
          isTravelling,
          getHeadlineRight: () => latest.current.getHeadlineRight(),
          onAnchors: (anchors, at) => latest.current.onAnchors(anchors, at),
          onReady: () => latest.current.onReady(),
          onTooSlow: () => latest.current.onUnavailable(),
          lockQuality: new URLSearchParams(window.location.search).get("quality") === "high",
        });
        sceneRef.current = scene;
        scene.setSign(latest.current.sign);
        if (latest.current.defectRatePct !== undefined) scene.setDefectRate(latest.current.defectRatePct);
        scene.setRunning(latest.current.visible);
      })
      .catch(() => {
        if (!cancelled) latest.current.onUnavailable();
      });
    return () => {
      cancelled = true;
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [progress, isTravelling]);

  useEffect(() => sceneRef.current?.setSign(sign), [sign]);
  useEffect(() => {
    if (defectRatePct !== undefined) sceneRef.current?.setDefectRate(defectRatePct);
  }, [defectRatePct]);
  useEffect(() => sceneRef.current?.setRunning(visible), [visible]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block h-full w-full" />;
}
