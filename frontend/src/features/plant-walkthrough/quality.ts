/**
 * Picks how much detail a device can draw.
 *
 * It judges the measured cost of drawing a frame, never the frame rate. Browsers
 * throttle frames on battery, in small panes and in covered windows, and that
 * says nothing about the device.
 */

/** Leaves headroom within a 30 frames per second budget. */
const SLOW_MS = 24;
const UNUSABLE_MS = 80;
/** So slow that stepping down one level at a time would waste the visitor's time. */
const HOPELESS_MS = 200;
const SAMPLES_PER_VERDICT = 3;

export class QualityController {
  level = 0;
  private samples: number[] = [];

  constructor(private readonly levels: number) {}

  /** Feed measured drawing times. "changed" means `level` moved, "unusable" that nothing helps. */
  record(costMs: number): "steady" | "changed" | "unusable" {
    this.samples.push(costMs);
    if (this.samples.length < SAMPLES_PER_VERDICT) return "steady";
    // The median ignores a single hitch, such as a texture upload.
    const typical = this.samples.sort((a, b) => a - b)[SAMPLES_PER_VERDICT >> 1];
    this.samples = [];

    const lowest = this.levels - 1;
    if (typical <= SLOW_MS) return "steady";
    if (this.level === lowest) return typical > UNUSABLE_MS ? "unusable" : "steady";
    this.level = typical > HOPELESS_MS ? lowest : this.level + 1;
    return "changed";
  }
}
