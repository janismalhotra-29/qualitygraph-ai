import { readable } from "@/features/overview/summary";
import type { PhotoCheck } from "./detector";

/** The checked photo with each finding outlined. Boxes are drawn in SVG so they stay sharp at any size. */
export function PhotoWithBoxes({ url, check }: { url: string; check: PhotoCheck }) {
  const { width, height, detections } = check;
  const unit = Math.max(width, height) / 100;
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={
        detections.length === 0
          ? "Checked photo, nothing marked"
          : `Checked photo with ${detections.length} marked: ${detections.map((d) => readable(d.label)).join(", ")}`
      }
      className="mx-auto block max-h-[26rem] w-full rounded bg-steel-950"
    >
      <image href={url} width={width} height={height} />
      {detections.map((d, i) => (
        <g key={i}>
          <rect x={d.x} y={d.y} width={d.width} height={d.height} fill="none" stroke="#ff5a26" strokeWidth={unit * 0.8} />
          <circle cx={d.x + unit * 2.6} cy={d.y + unit * 2.6} r={unit * 2.6} fill="#ff5a26" />
          <text
            x={d.x + unit * 2.6}
            y={d.y + unit * 3.9}
            textAnchor="middle"
            fontSize={unit * 3.8}
            fontWeight={700}
            fill="#0d151b"
          >
            {i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}
