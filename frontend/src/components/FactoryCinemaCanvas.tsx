"use client";

import React, { useEffect, useRef } from "react";

export interface CinemaTelemetry {
  factoryName: string;
  flaggedBatches: number;
  exposedInventory: number;
  defectiveProducts: number;
  totalInspected: number;
  defectRatePct: number;
  topFactorLabel?: string | null;
}

interface FactoryCinemaCanvasProps {
  progressRef: React.MutableRefObject<number>;
  active: boolean;
  reducedMotion: boolean;
  telemetry: CinemaTelemetry;
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const band = (p: number, a: number, b: number, c: number, d: number) => {
  if (p <= a || p >= d) return 0;
  if (p < b) return (p - a) / Math.max(0.001, b - a);
  if (p > c) return (d - p) / Math.max(0.001, d - c);
  return 1;
};

/**
 * Draws an articulated rear-view industrial engineer wearing authentic PPE:
 * hard hat, #E58A35 high-visibility safety vest with reflective bands, charcoal work jacket,
 * dark trousers, boots, and scroll-synchronized leg/arm walking stride cycle.
 */
function drawWalkingEngineer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  p: number,
  t: number,
  reducedMotion: boolean
) {
  const s1Alpha = clamp01(1 - (p - 0.19) / 0.09);
  if (s1Alpha <= 0.01) return;

  const walkT = clamp01(p / 0.24);
  // Perspective zoom pushes engineer forward toward doorway while shrinking slightly with distance
  const scale = (Math.min(w, h) / 720) * (1.28 - walkT * 0.44);
  const footX = w * 0.5;
  const footY = h * (0.91 - walkT * 0.23);

  // Full 5-step biomechanical stride anchored directly to scroll progress
  const stridePhase = reducedMotion ? 0.4 : walkT * Math.PI * 10 + t * 0.35;
  const stride = Math.sin(stridePhase);
  const bobY = reducedMotion ? 0 : Math.abs(Math.sin(stridePhase)) * 5 * scale;

  ctx.save();
  ctx.globalAlpha = s1Alpha;

  // Ground cast shadow on brushed concrete walkway
  ctx.fillStyle = "rgba(25, 30, 34, 0.42)";
  ctx.beginPath();
  ctx.ellipse(footX, footY + 4 * scale, 26 * scale, 7 * scale, 0, 0, Math.PI * 2);
  ctx.fill();

  const drawLeg = (side: -1 | 1, phaseVal: number) => {
    const hipX = footX + side * 8.5 * scale;
    const hipY = footY - 64 * scale - bobY;
    // Left vs right alternating forward swing, heel lift & knee flex
    const lift = Math.max(0, side * phaseVal) * 10 * scale;
    const stepShiftY = side * phaseVal * 7 * scale;
    const ankleX = footX + side * 9.5 * scale;
    const ankleY = footY - lift - Math.max(0, -stepShiftY * 0.4);

    // Dark charcoal industrial work pants
    ctx.strokeStyle = "#1E2429";
    ctx.lineWidth = 13.5 * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(hipX, hipY);
    ctx.lineTo(ankleX, ankleY - 6 * scale);
    ctx.stroke();

    // Subtle fabric highlight on outside seam
    ctx.strokeStyle = "#323B43";
    ctx.lineWidth = 3 * scale;
    ctx.beginPath();
    ctx.moveTo(hipX + side * 3 * scale, hipY + 4 * scale);
    ctx.lineTo(ankleX + side * 2 * scale, ankleY - 8 * scale);
    ctx.stroke();

    // Heavy safety steel-toe work boot
    ctx.fillStyle = "#15181B";
    ctx.beginPath();
    ctx.roundRect(
      ankleX - 7.5 * scale,
      ankleY - 7 * scale,
      15 * scale,
      10 * scale,
      3 * scale
    );
    ctx.fill();
  };

  // Draw rear-foot first, front-foot second for clean depth overlap
  if (stride >= 0) {
    drawLeg(-1, stride);
    drawLeg(1, stride);
  } else {
    drawLeg(1, stride);
    drawLeg(-1, stride);
  }

  const hipY = footY - 64 * scale - bobY;
  const shoulderY = hipY - 48 * scale;

  // Swinging arms (anti-phase to legs for natural human gait)
  const drawArm = (side: -1 | 1, armSwing: number) => {
    const shX = footX + side * 20 * scale;
    const shY = shoulderY + 5 * scale;
    const handX = footX + side * (24 + armSwing * 3.5) * scale;
    const handY = hipY + (2 + side * armSwing * 9) * scale;

    ctx.strokeStyle = "#2A3138";
    ctx.lineWidth = 10 * scale;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(shX, shY);
    ctx.lineTo(handX, handY);
    ctx.stroke();

    // Reflective cuff stripe
    ctx.strokeStyle = "#D5DCE0";
    ctx.lineWidth = 2.4 * scale;
    ctx.beginPath();
    ctx.moveTo(handX - side * 3 * scale, handY - 5 * scale);
    ctx.lineTo(handX + side * 3 * scale, handY - 5 * scale);
    ctx.stroke();

    // Glove / hand
    ctx.fillStyle = "#383D42";
    ctx.beginPath();
    ctx.arc(handX, handY + 2 * scale, 4.2 * scale, 0, Math.PI * 2);
    ctx.fill();
  };

  drawArm(-1, stride);
  drawArm(1, stride);

  // Jacket torso + high-vis PPE vest (#E58A35 safety orange)
  ctx.fillStyle = "#252B30";
  ctx.beginPath();
  ctx.roundRect(footX - 21 * scale, shoulderY, 42 * scale, 51 * scale, 7 * scale);
  ctx.fill();

  // Safety-orange PPE vest overlay
  ctx.fillStyle = "#E58A35";
  ctx.beginPath();
  ctx.roundRect(footX - 18.5 * scale, shoulderY + 2 * scale, 37 * scale, 44 * scale, 5 * scale);
  ctx.fill();

  // Center rear zipper seam + shoulders cutout
  ctx.strokeStyle = "#B56114";
  ctx.lineWidth = 1.5 * scale;
  ctx.beginPath();
  ctx.moveTo(footX, shoulderY + 3 * scale);
  ctx.lineTo(footX, shoulderY + 45 * scale);
  ctx.stroke();

  // Standard ANSI high-vis silver reflective stripes (horizontal + vertical)
  ctx.fillStyle = "#E9ECEF";
  ctx.fillRect(footX - 18.5 * scale, shoulderY + 28 * scale, 37 * scale, 4 * scale);
  ctx.fillRect(footX - 18.5 * scale, shoulderY + 36 * scale, 37 * scale, 4 * scale);
  ctx.fillRect(footX - 12 * scale, shoulderY + 3 * scale, 3.6 * scale, 26 * scale);
  ctx.fillRect(footX + 8.4 * scale, shoulderY + 3 * scale, 3.6 * scale, 26 * scale);

  // Neck + back of head + industrial safety hard hat
  ctx.fillStyle = "#4A3A31";
  ctx.fillRect(footX - 5.5 * scale, shoulderY - 9 * scale, 11 * scale, 11 * scale);

  // Rear hair / beanie contour
  ctx.fillStyle = "#1E2226";
  ctx.beginPath();
  ctx.arc(footX, shoulderY - 14 * scale, 10.5 * scale, 0, Math.PI * 2);
  ctx.fill();

  // High-contrast industrial hard hat (warm off-white shell + graphite rear retention strap)
  ctx.fillStyle = "#F2F1EC";
  ctx.beginPath();
  ctx.arc(footX, shoulderY - 17 * scale, 12.2 * scale, Math.PI, 0);
  ctx.lineTo(footX + 13.5 * scale, shoulderY - 14 * scale);
  ctx.lineTo(footX - 13.5 * scale, shoulderY - 14 * scale);
  ctx.closePath();
  ctx.fill();

  // Hard hat crown ridge & rear suspension band
  ctx.fillStyle = "#DDDAD0";
  ctx.fillRect(footX - 2.2 * scale, shoulderY - 29 * scale, 4.4 * scale, 14 * scale);
  ctx.strokeStyle = "#252B30";
  ctx.lineWidth = 2.2 * scale;
  ctx.beginPath();
  ctx.moveTo(footX - 10 * scale, shoulderY - 12 * scale);
  ctx.lineTo(footX + 10 * scale, shoulderY - 12 * scale);
  ctx.stroke();

  ctx.restore();
}

export function FactoryCinemaCanvas({
  progressRef,
  active,
  reducedMotion,
  telemetry,
}: FactoryCinemaCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    let width = 0;
    let height = 0;

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.75);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener("resize", resize);
    const ro =
      typeof ResizeObserver !== "undefined" && canvas.parentElement
        ? new ResizeObserver(() => resize())
        : null;
    if (ro && canvas.parentElement) ro.observe(canvas.parentElement);

    const drawFrame = (ts: number) => {
      const t = reducedMotion ? 0 : ts * 0.001;
      const p = progressRef.current;
      ctx.clearRect(0, 0, width, height);

      if (width < 10 || height < 10) {
        if (active && !reducedMotion) rafId = window.requestAnimationFrame(drawFrame);
        return;
      }

      // SCENE 1: Articulated Walking PPE Engineer
      drawWalkingEngineer(ctx, width, height, p, t, reducedMotion);

      // SCENE 2: Real Factory Floor Machinery & Conveyor Activity (p: 0.24 - 0.56)
      const s2Alpha = band(p, 0.22, 0.29, 0.49, 0.56);
      if (s2Alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = s2Alpha;
        const vx = width * 0.5;
        const vy = height * 0.53;

        for (const side of [-1, 1]) {
          // Machined component trays gliding smoothly along stainless conveyor lines
          for (let k = 0; k < 4; k++) {
            const flow = (t * 0.24 + k * 0.25 + (side > 0 ? 0.12 : 0)) % 1;
            const depth = 0.2 + flow * 0.78;
            const px = vx + side * width * (0.09 + depth * 0.28);
            const py = vy + depth * height * 0.34;
            const sz = 4 + depth * 7;

            ctx.fillStyle = "rgba(37, 43, 48, 0.85)";
            ctx.fillRect(px - sz, py - sz * 0.45, sz * 2, sz * 0.9);
            ctx.strokeStyle = "#E58A35";
            ctx.lineWidth = 1.2;
            ctx.strokeRect(px - sz, py - sz * 0.45, sz * 2, sz * 0.9);
          }

          // Subtle orange robotic arm linkage articulation at CNC stations
          const swing = Math.sin(t * 1.1 + (side < 0 ? 0 : 1.9)) * 0.18;
          const bx = vx + side * width * 0.23;
          const by = height * 0.54;
          const mx = bx - side * width * 0.04 * Math.cos(swing);
          const my = by - height * 0.08 + Math.sin(swing) * 11;
          const ex = mx - side * width * 0.032;
          const ey = my + height * 0.038 + Math.cos(swing) * 8;

          ctx.strokeStyle = "rgba(229, 138, 53, 0.82)";
          ctx.lineWidth = 3;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(mx, my);
          ctx.lineTo(ex, ey);
          ctx.stroke();

          ctx.fillStyle = "#252B30";
          for (const [jx, jy] of [
            [mx, my],
            [ex, ey],
          ]) {
            ctx.beginPath();
            ctx.arc(jx, jy, 3.2, 0, Math.PI * 2);
            ctx.fill();
          }

          // Subtle CNC stack-light indicators
          const blink = 0.5 + 0.5 * Math.sin(t * 2.5 + (side < 0 ? 0 : 1.2));
          ctx.fillStyle = side < 0 ? `rgba(229, 138, 53, ${0.45 + blink * 0.45})` : `rgba(49, 92, 75, 0.9)`;
          ctx.beginPath();
          ctx.arc(vx + side * width * 0.36, height * 0.36, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      // SCENE 3: Physical Optical Inspection Bar Sweep & Defect Target Lock (p: 0.50 - 0.78)
      const s3Alpha = band(p, 0.49, 0.55, 0.72, 0.79);
      if (s3Alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = s3Alpha;
        const scanSweep = (Math.sin(t * 1.65) + 1) * 0.5;
        const scanX = width * (0.41 + scanSweep * 0.18);
        const topY = height * 0.47;
        const botY = height * 0.77;

        // Clean realistic optical inspection beam bar (warm white + subtle industrial blue edge)
        const grad = ctx.createLinearGradient(scanX - 18, 0, scanX + 18, 0);
        grad.addColorStop(0, "rgba(242, 241, 236, 0)");
        grad.addColorStop(0.5, "rgba(242, 241, 236, 0.35)");
        grad.addColorStop(1, "rgba(242, 241, 236, 0)");
        ctx.fillStyle = grad;
        ctx.fillRect(scanX - 18, topY, 36, botY - topY);

        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(scanX, topY);
        ctx.lineTo(scanX, botY);
        ctx.stroke();

        // Defect detection lock appears naturally as inspection completes (p >= 0.60)
        const lockAlpha = band(p, 0.58, 0.63, 0.73, 0.78);
        if (lockAlpha > 0.02) {
          ctx.globalAlpha = s3Alpha * lockAlpha;
          const bx = width * 0.455;
          const by = height * 0.625;
          const bw = Math.min(132, width * 0.12);
          const bh = Math.min(72, height * 0.10);

          // Safety orange inspection caliper frame
          ctx.strokeStyle = "#E58A35";
          ctx.lineWidth = 2;
          ctx.strokeRect(bx, by, bw, bh);

          // Crisp callout pill directly attached to inspected housing
          ctx.fillStyle = "#252B30";
          ctx.fillRect(bx, by - 22, 168, 20);
          ctx.fillStyle = "#E58A35";
          ctx.fillRect(bx, by - 22, 4, 20);
          ctx.fillStyle = "#FFFFFF";
          ctx.font = "600 10px monospace";
          ctx.fillText("CRACK FLAG · BTH-2026-118", bx + 9, by - 9);
        }
        ctx.restore();
      }

      // SCENE 4: Realistic Industrial Technical Root-Cause & Production Lineage (p: 0.73 - 0.99)
      const s4Alpha = clamp01((p - 0.73) / 0.08);
      if (s4Alpha > 0.02) {
        ctx.save();
        ctx.globalAlpha = s4Alpha;
        // Warm industrial drafting board transition into #F8F7F5 light UI
        ctx.fillStyle = "#29343A";
        ctx.fillRect(0, 0, width, height);

        // Subtle crisp architectural grid lines
        ctx.strokeStyle = "rgba(255, 229, 217, 0.07)";
        ctx.lineWidth = 1;
        const step = 44;
        for (let gx = 0; gx < width; gx += step) {
          ctx.beginPath();
          ctx.moveTo(gx, 0);
          ctx.lineTo(gx, height);
          ctx.stroke();
        }
        for (let gy = 0; gy < height; gy += step) {
          ctx.beginPath();
          ctx.moveTo(0, gy);
          ctx.lineTo(width, gy);
          ctx.stroke();
        }

        const reveal = clamp01((p - 0.76) / 0.18);
        const cy = height * 0.5;
        const nodes = [
          { x: width * 0.14, y: cy - height * 0.11, tag: "SUPPLIER", title: "MetroCast Foundry", sub: "Raw Billet Source", color: "#426B82", at: 0.0 },
          { x: width * 0.34, y: cy - height * 0.11, tag: "MATERIAL LOT", title: "LOT-AL7075-09B", sub: "Suspected High-Risk Lot", color: "#E9A184", at: 0.2 },
          { x: width * 0.34, y: cy + height * 0.14, tag: "CNC MACHINE", title: "MCH-CNC-02", sub: "5-Axis Milling Cell", color: "#B9684D", at: 0.3 },
          { x: width * 0.56, y: cy, tag: "BATCH RUN", title: "BTH-2026-118", sub: "Night Shift Trace", color: "#426B82", at: 0.5 },
          { x: width * 0.78, y: cy, tag: "IMPACT SCOPE", title: `${telemetry.flaggedBatches} Flagged Batches`, sub: `${telemetry.exposedInventory.toLocaleString()} units traced`, color: "#2E6F56", at: 0.75 },
        ];

        const links: Array<[number, number, number]> = [
          [0, 1, 0.15],
          [1, 3, 0.42],
          [2, 3, 0.48],
          [3, 4, 0.68],
        ];

        for (const [aIdx, bIdx, th] of links) {
          const lineProg = clamp01((reveal - th) / 0.2);
          if (lineProg <= 0) continue;
          const a = nodes[aIdx];
          const b = nodes[bIdx];
          const tx = a.x + (b.x - a.x) * lineProg;
          const ty = a.y + (b.y - a.y) * lineProg;

          ctx.strokeStyle = aIdx === 1 || aIdx === 2 ? "#E9A184" : "#8E9AA3";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(tx, ty);
          ctx.stroke();
        }

        const cardW = Math.min(180, width * 0.21);
        const cardH = 68;
        for (const nd of nodes) {
          const cardProg = clamp01((reveal - nd.at) / 0.18);
          if (cardProg <= 0) continue;
          ctx.save();
          ctx.globalAlpha = s4Alpha * cardProg;
          ctx.fillStyle = "#FFFFFF";
          ctx.strokeStyle = nd.color;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.roundRect(nd.x - cardW / 2, nd.y - cardH / 2, cardW, cardH, 6);
          ctx.fill();
          ctx.stroke();

          ctx.fillStyle = nd.color;
          ctx.fillRect(nd.x - cardW / 2, nd.y - cardH / 2, cardW, 4);

          ctx.fillStyle = "#78838A";
          ctx.font = "600 9px monospace";
          ctx.fillText(nd.tag, nd.x - cardW / 2 + 10, nd.y - 12);

          ctx.fillStyle = "#29343A";
          ctx.font = "600 12px sans-serif";
          ctx.fillText(nd.title, nd.x - cardW / 2 + 10, nd.y + 6);

          ctx.fillStyle = "#78838A";
          ctx.font = "10px monospace";
          ctx.fillText(nd.sub.slice(0, 24), nd.x - cardW / 2 + 10, nd.y + 22);
          ctx.restore();
        }
        ctx.restore();
      }

      if (active && !reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    if (active) {
      drawFrame(performance.now());
      if (!reducedMotion) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    }

    return () => {
      window.removeEventListener("resize", resize);
      ro?.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [active, progressRef, reducedMotion, telemetry]);

  return (
    <canvas
      ref={canvasRef}
      width={1280}
      height={720}
      data-stage-canvas={active ? "active" : "paused"}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 w-full h-full z-20 block"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        display: "block",
        zIndex: 20,
        pointerEvents: "none",
      }}
    />
  );
}
