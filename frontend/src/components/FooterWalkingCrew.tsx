"use client";

import React, { useEffect, useRef } from "react";

interface WorkerSpec {
  id: number;
  depth: 0 | 1 | 2;
  dir: 1 | -1;
  initialFraction: number;
  speed: number;
  scale: number;
  baseY: number;
  parallax: number;
  phaseOffset: number;
  variant: "inspector" | "tech" | "lead";
  opacity: number;
  hatColor: string;
  vestColor: string;
  bodyColor: string;
  strokeColor: string;
}

const WORKER_SPECS: WorkerSpec[] = [
  // Far depth lane (subtle silhouette horizon — higher on floor plane)
  {
    id: 0,
    depth: 0,
    dir: 1,
    initialFraction: 0.08,
    speed: 20,
    scale: 0.62,
    baseY: 10,
    parallax: 8,
    phaseOffset: 0.4,
    variant: "tech",
    opacity: 0.55,
    hatColor: "#B7C0CE",
    vestColor: "#9A6C5C",
    bodyColor: "#1D2432",
    strokeColor: "rgba(199, 210, 254, 0.18)",
  },
  {
    id: 1,
    depth: 0,
    dir: -1,
    initialFraction: 0.34,
    speed: 23,
    scale: 0.6,
    baseY: 11,
    parallax: 8,
    phaseOffset: 2.1,
    variant: "inspector",
    opacity: 0.52,
    hatColor: "#CBD5E1",
    vestColor: "#A37261",
    bodyColor: "#1B2230",
    strokeColor: "rgba(199, 210, 254, 0.18)",
  },
  {
    id: 2,
    depth: 0,
    dir: 1,
    initialFraction: 0.61,
    speed: 19,
    scale: 0.64,
    baseY: 9,
    parallax: 8,
    phaseOffset: 4.0,
    variant: "lead",
    opacity: 0.58,
    hatColor: "#D9C3BA",
    vestColor: "#9F6E5D",
    bodyColor: "#1E2534",
    strokeColor: "rgba(255, 229, 217, 0.2)",
  },
  {
    id: 3,
    depth: 0,
    dir: -1,
    initialFraction: 0.87,
    speed: 22,
    scale: 0.61,
    baseY: 10,
    parallax: 8,
    phaseOffset: 5.3,
    variant: "tech",
    opacity: 0.54,
    hatColor: "#BFC7D5",
    vestColor: "#946859",
    bodyColor: "#1C2331",
    strokeColor: "rgba(199, 210, 254, 0.16)",
  },

  // Mid depth lane
  {
    id: 4,
    depth: 1,
    dir: -1,
    initialFraction: 0.15,
    speed: 33,
    scale: 0.82,
    baseY: 22,
    parallax: 16,
    phaseOffset: 1.2,
    variant: "inspector",
    opacity: 0.8,
    hatColor: "#F2CFC0",
    vestColor: "#C88269",
    bodyColor: "#19202D",
    strokeColor: "rgba(255, 229, 217, 0.26)",
  },
  {
    id: 5,
    depth: 1,
    dir: 1,
    initialFraction: 0.42,
    speed: 36,
    scale: 0.84,
    baseY: 21,
    parallax: 16,
    phaseOffset: 3.1,
    variant: "tech",
    opacity: 0.82,
    hatColor: "#FFE5D9",
    vestColor: "#D48C72",
    bodyColor: "#1A2230",
    strokeColor: "rgba(255, 229, 217, 0.28)",
  },
  {
    id: 6,
    depth: 1,
    dir: -1,
    initialFraction: 0.72,
    speed: 31,
    scale: 0.8,
    baseY: 23,
    parallax: 16,
    phaseOffset: 4.8,
    variant: "lead",
    opacity: 0.78,
    hatColor: "#E6C7BA",
    vestColor: "#BE7961",
    bodyColor: "#181F2C",
    strokeColor: "rgba(199, 210, 254, 0.22)",
  },
  {
    id: 7,
    depth: 1,
    dir: 1,
    initialFraction: 0.94,
    speed: 35,
    scale: 0.83,
    baseY: 22,
    parallax: 16,
    phaseOffset: 0.9,
    variant: "inspector",
    opacity: 0.8,
    hatColor: "#F5D7CA",
    vestColor: "#CC856C",
    bodyColor: "#19202E",
    strokeColor: "rgba(255, 229, 217, 0.26)",
  },

  // Foreground plane (sharp Peach Industrial safety helmets & PPE — lowest near front floor edge)
  {
    id: 8,
    depth: 2,
    dir: 1,
    initialFraction: 0.04,
    speed: 48,
    scale: 1.0,
    baseY: 36,
    parallax: 26,
    phaseOffset: 0.0,
    variant: "lead",
    opacity: 0.96,
    hatColor: "#FFE5D9",
    vestColor: "#E9A184",
    bodyColor: "#151A26",
    strokeColor: "rgba(255, 229, 217, 0.4)",
  },
  {
    id: 9,
    depth: 2,
    dir: -1,
    initialFraction: 0.28,
    speed: 52,
    scale: 1.03,
    baseY: 35,
    parallax: 26,
    phaseOffset: 1.8,
    variant: "inspector",
    opacity: 0.98,
    hatColor: "#FFE5D9",
    vestColor: "#E9A184",
    bodyColor: "#141925",
    strokeColor: "rgba(255, 229, 217, 0.42)",
  },
  {
    id: 10,
    depth: 2,
    dir: 1,
    initialFraction: 0.53,
    speed: 46,
    scale: 0.98,
    baseY: 37,
    parallax: 26,
    phaseOffset: 3.4,
    variant: "tech",
    opacity: 0.95,
    hatColor: "#FFE5D9",
    vestColor: "#D98E72",
    bodyColor: "#161B28",
    strokeColor: "rgba(255, 229, 217, 0.36)",
  },
  {
    id: 11,
    depth: 2,
    dir: -1,
    initialFraction: 0.79,
    speed: 50,
    scale: 1.01,
    baseY: 36,
    parallax: 26,
    phaseOffset: 5.1,
    variant: "lead",
    opacity: 0.96,
    hatColor: "#FFE5D9",
    vestColor: "#E9A184",
    bodyColor: "#151A26",
    strokeColor: "rgba(255, 229, 217, 0.38)",
  },
];

interface WorkerRuntime {
  x: number;
  phase: number;
}

export function FooterWalkingCrew() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const workerElsRef = useRef<Array<HTMLDivElement | null>>([]);
  const frontLegRefs = useRef<Array<SVGGElement | null>>([]);
  const backLegRefs = useRef<Array<SVGGElement | null>>([]);
  const frontArmRefs = useRef<Array<SVGGElement | null>>([]);
  const backArmRefs = useRef<Array<SVGGElement | null>>([]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const footerEl = container.closest("footer");
    let width = Math.max(container.clientWidth, 320);

    const runtimes: WorkerRuntime[] = WORKER_SPECS.map((spec) => ({
      x: spec.initialFraction * width,
      phase: spec.phaseOffset,
    }));

    let targetParallax = 0;
    let currentParallax = 0;
    let rafId = 0;
    let lastTime = performance.now();

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    let prefersReduced = reducedMotionQuery.matches;

    const applyTransforms = (bobActive: boolean) => {
      for (let i = 0; i < WORKER_SPECS.length; i += 1) {
        const spec = WORKER_SPECS[i];
        const rt = runtimes[i];
        const el = workerElsRef.current[i];
        if (!el) continue;

        const bob = bobActive ? Math.abs(Math.cos(rt.phase)) * -2.2 : 0;
        const px = currentParallax * spec.parallax;
        el.style.transform = `translate3d(${(rt.x + px).toFixed(2)}px, ${(spec.baseY + bob).toFixed(2)}px, 0) scale(${spec.scale})`;

        const legAngle = bobActive ? Math.sin(rt.phase) * 24 : 10 * (i % 2 === 0 ? 1 : -1);
        const armAngle = bobActive ? Math.sin(rt.phase) * 18 : 8 * (i % 2 === 0 ? -1 : 1);

        frontLegRefs.current[i]?.setAttribute("transform", `rotate(${legAngle.toFixed(1)} 22 39)`);
        backLegRefs.current[i]?.setAttribute("transform", `rotate(${(-legAngle).toFixed(1)} 21 39)`);
        frontArmRefs.current[i]?.setAttribute("transform", `rotate(${(-armAngle).toFixed(1)} 22 25)`);
        backArmRefs.current[i]?.setAttribute("transform", `rotate(${armAngle.toFixed(1)} 21 25)`);
      }
    };

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;

      if (!document.hidden) {
        currentParallax += (targetParallax - currentParallax) * Math.min(1, dt * 6);

        for (let i = 0; i < WORKER_SPECS.length; i += 1) {
          const spec = WORKER_SPECS[i];
          const rt = runtimes[i];
          rt.x += spec.dir * spec.speed * dt;
          rt.phase += spec.speed * dt * 0.14;

          if (spec.dir > 0 && rt.x > width + 56) {
            rt.x = -56;
          } else if (spec.dir < 0 && rt.x < -56) {
            rt.x = width + 56;
          }
        }
        applyTransforms(true);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const handleMouseMove = (event: MouseEvent) => {
      if (prefersReduced) return;
      const rect = (footerEl ?? container).getBoundingClientRect();
      if (rect.width <= 0) return;
      const norm = ((event.clientX - rect.left) / rect.width - 0.5) * 2;
      targetParallax = Math.max(-1, Math.min(1, norm));
    };

    const handleMouseLeave = () => {
      targetParallax = 0;
    };

    const handleResize = () => {
      const nextWidth = Math.max(container.clientWidth, 320);
      if (nextWidth !== width && width > 0) {
        const ratio = nextWidth / width;
        for (const rt of runtimes) {
          rt.x *= ratio;
        }
        width = nextWidth;
      }
    };

    const handleMotionChange = (e: MediaQueryListEvent) => {
      prefersReduced = e.matches;
      applyTransforms(!prefersReduced);
      window.cancelAnimationFrame(rafId);
      if (!prefersReduced) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(handleResize) : null;
    resizeObserver?.observe(container);
    window.addEventListener("resize", handleResize);
    (footerEl ?? container).addEventListener("mousemove", handleMouseMove, { passive: true });
    (footerEl ?? container).addEventListener("mouseleave", handleMouseLeave, { passive: true });
    reducedMotionQuery.addEventListener("change", handleMotionChange);

    applyTransforms(!prefersReduced);
    if (!prefersReduced) {
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", handleResize);
      (footerEl ?? container).removeEventListener("mousemove", handleMouseMove);
      (footerEl ?? container).removeEventListener("mouseleave", handleMouseLeave);
      reducedMotionQuery.removeEventListener("change", handleMotionChange);
    };
  }, []);

  return (
    <div
      ref={containerRef}
      aria-hidden="true"
      data-footer-crew="active"
      className="relative w-full h-28 overflow-hidden select-none pointer-events-none"
    >
      {/* Subtle architectural shop-floor haze & faint indigo/peach horizon glow */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse 68% 70% at 50% 100%, rgba(99, 102, 241, 0.09), transparent 72%), radial-gradient(ellipse 42% 60% at 78% 100%, rgba(233, 161, 132, 0.07), transparent 70%)",
        }}
      />

      {/* Minimal factory structural column markers in the deep background */}
      <div className="absolute inset-x-0 bottom-3 top-3 max-w-[1440px] mx-auto px-8 flex justify-between opacity-[0.07]">
        {Array.from({ length: 7 }).map((_, idx) => (
          <div key={idx} className="w-px h-full bg-gradient-to-b from-transparent via-white to-transparent" />
        ))}
      </div>

      {/* Animated Walking PPE Engineer Silhouettes */}
      {WORKER_SPECS.map((spec, idx) => (
        <div
          key={spec.id}
          ref={(el) => {
            workerElsRef.current[idx] = el;
          }}
          data-worker-id={spec.id}
          data-worker-dir={spec.dir === 1 ? "ltr" : "rtl"}
          className="absolute left-0 top-0 will-change-transform"
          style={{
            opacity: spec.opacity,
            zIndex: spec.depth + 1,
            transform: `translate3d(${Math.round(spec.initialFraction * 1280)}px, ${spec.baseY}px, 0) scale(${spec.scale})`,
            transformOrigin: "center bottom",
          }}
        >
          <svg
            width="44"
            height="68"
            viewBox="0 0 44 68"
            fill="none"
            className="block overflow-visible"
          >
            {/* Soft ground contact shadow */}
            <ellipse cx="22" cy="64" rx="10" ry="2.2" fill="rgba(0, 0, 0, 0.55)" />

            <g transform={spec.dir === -1 ? "translate(44 0) scale(-1 1)" : undefined}>
              {/* Back Arm */}
              <g
                ref={(el) => {
                  backArmRefs.current[idx] = el;
                }}
              >
                <path
                  d="M20.5 25 L16 37.5"
                  stroke={spec.bodyColor}
                  strokeWidth="3.6"
                  strokeLinecap="round"
                />
                <path
                  d="M20.5 25 L16 37.5"
                  stroke={spec.strokeColor}
                  strokeWidth="0.9"
                  strokeLinecap="round"
                />
              </g>

              {/* Back Leg + Safety Boot */}
              <g
                ref={(el) => {
                  backLegRefs.current[idx] = el;
                }}
              >
                <path
                  d="M21 39 L17.5 60.5"
                  stroke={spec.bodyColor}
                  strokeWidth="4.4"
                  strokeLinecap="round"
                />
                <path
                  d="M17 61 H21.5"
                  stroke={spec.strokeColor}
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>

              {/* Torso */}
              <path
                d="M17.5 22.5 C17.5 20.5 26.5 20.5 26.5 22.5 L27 39.5 C27 40.5 17 40.5 17 39.5 Z"
                fill={spec.bodyColor}
                stroke={spec.strokeColor}
                strokeWidth="0.9"
              />

              {/* High-Visibility PPE Safety Vest */}
              <path
                d="M18 22.5 L26 22.5 L26.5 36.5 L17.5 36.5 Z"
                fill={spec.vestColor}
                fillOpacity="0.88"
              />
              {/* Reflective PPE Stripe */}
              <rect x="17.6" y="30.5" width="8.8" height="1.8" rx="0.6" fill="#FFE5D9" fillOpacity="0.85" />

              {/* Head */}
              <circle cx="22.4" cy="14.5" r="4.1" fill={spec.bodyColor} stroke={spec.strokeColor} strokeWidth="0.8" />

              {/* Industrial Hard Hat (Safety Helmet) */}
              <path
                d="M17.2 13.4 C17.5 9.2 26.8 9.2 27.3 13.4 Z"
                fill={spec.hatColor}
              />
              <path
                d="M16.5 13.4 H29.5"
                stroke={spec.hatColor}
                strokeWidth="1.9"
                strokeLinecap="round"
              />

              {/* Front Leg + Safety Boot */}
              <g
                ref={(el) => {
                  frontLegRefs.current[idx] = el;
                }}
              >
                <path
                  d="M22.5 39 L26.2 60.5"
                  stroke={spec.bodyColor}
                  strokeWidth="4.6"
                  strokeLinecap="round"
                />
                <path
                  d="M22.5 39 L26.2 60.5"
                  stroke={spec.strokeColor}
                  strokeWidth="0.8"
                  strokeLinecap="round"
                />
                <path
                  d="M25.4 61 H30.2"
                  stroke={spec.hatColor}
                  strokeOpacity="0.45"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </g>

              {/* Front Arm (+ inspection clipboard for inspector variant) */}
              <g
                ref={(el) => {
                  frontArmRefs.current[idx] = el;
                }}
              >
                {spec.variant === "inspector" ? (
                  <>
                    <path
                      d="M23 25 L27.5 32.5 L31 31"
                      stroke={spec.bodyColor}
                      strokeWidth="3.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="29.5"
                      y="27"
                      width="4.5"
                      height="6"
                      rx="0.8"
                      transform="rotate(-14 31 30)"
                      fill="#FFE5D9"
                      fillOpacity="0.82"
                    />
                  </>
                ) : (
                  <>
                    <path
                      d="M22.5 25 L26.5 37.5"
                      stroke={spec.bodyColor}
                      strokeWidth="3.7"
                      strokeLinecap="round"
                    />
                    <path
                      d="M22.5 25 L26.5 37.5"
                      stroke={spec.strokeColor}
                      strokeWidth="0.9"
                      strokeLinecap="round"
                    />
                  </>
                )}
              </g>
            </g>
          </svg>
        </div>
      ))}

      {/* Crisp floor walkway horizon line */}
      <div className="absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-[#E9A184]/30 to-transparent" />
    </div>
  );
}
