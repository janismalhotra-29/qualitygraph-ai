"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { PlantScene, ScreenAnchor } from "./scene/createPlantScene";
import type { TraceAnchor } from "./scene/trace";

interface PlantCanvasProps {
  progress: RefObject<number>;
  sign: string;
  visible: boolean;
  onAnchors: (anchors: Record<TraceAnchor, ScreenAnchor>) => void;
  onReady: () => void;
  onUnavailable: () => void;
}

/** Owns the WebGL scene. Three.js is only downloaded when this mounts. */
export function PlantCanvas({ progress, sign, visible, onAnchors, onReady, onUnavailable }: PlantCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<PlantScene | null>(null);
  const latest = useRef({ sign, visible, onAnchors, onReady, onUnavailable });
  latest.current = { sign, visible, onAnchors, onReady, onUnavailable };

  useEffect(() => {
    let cancelled = false;
    import("./scene/createPlantScene")
      .then(({ createPlantScene }) => {
        if (cancelled || !canvasRef.current) return;
        const scene = createPlantScene({
          canvas: canvasRef.current,
          getProgress: () => progress.current,
          onAnchors: (anchors) => latest.current.onAnchors(anchors),
          onReady: () => latest.current.onReady(),
          onTooSlow: () => latest.current.onUnavailable(),
          lockQuality: new URLSearchParams(window.location.search).get("quality") === "high",
        });
        sceneRef.current = scene;
        scene.setSign(latest.current.sign);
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
  }, [progress]);

  useEffect(() => sceneRef.current?.setSign(sign), [sign]);
  useEffect(() => sceneRef.current?.setRunning(visible), [visible]);

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block h-full w-full" />;
}
