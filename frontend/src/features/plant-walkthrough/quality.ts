/** Decides how much detail a device can draw, from how long its frames take. */

const SLOW_MS = 27;
const UNUSABLE_MS = 90;
/** Browsers cap at 60 or 30 frames a second. Anything slower than this is real load, not a cap. */
const SLOWEST_CAP_MS = 42;
/** A sample ends at whichever comes first, so very slow devices are judged quickly. */
const SAMPLE_FRAMES = 45;
const SAMPLE_MS = 1500;
/** Longer gaps mean the tab was in the background, not that the device is slow. */
const BACKGROUND_GAP_MS = 2500;
/** Dropping a level must cut frame time by this much, or it was not the cause. */
const WORTHWHILE_GAIN = 0.88;

export class QualityController {
  level = 0;
  private time = 0;
  private frames = 0;
  private beforeDrop: number | null = null;
  private settled = false;

  constructor(private readonly levels: number) {}

  /** Feed every frame. Returns "changed" when `level` moved, "unusable" when nothing helps. */
  record(frameMs: number): "steady" | "changed" | "unusable" {
    if (this.settled || frameMs > BACKGROUND_GAP_MS) return "steady";
    this.time += frameMs;
    this.frames++;
    if (this.frames < SAMPLE_FRAMES && this.time < SAMPLE_MS) return "steady";
    const average = this.time / this.frames;
    this.time = this.frames = 0;

    // Browsers cap the frame rate on battery and in small panes. If less detail
    // did not make frames faster, that cap is the limit, so give the detail back.
    if (this.beforeDrop !== null && average < SLOWEST_CAP_MS && average > this.beforeDrop * WORTHWHILE_GAIN) {
      this.level--;
      this.settled = true;
      return "changed";
    }
    this.beforeDrop = null;
    if (average < SLOW_MS) return "steady";
    if (this.level < this.levels - 1) {
      this.beforeDrop = average;
      this.level++;
      return "changed";
    }
    return average > UNUSABLE_MS ? "unusable" : "steady";
  }
}
