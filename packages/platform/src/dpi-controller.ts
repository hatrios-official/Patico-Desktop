export type DpiUpdateResult = "applied" | "unchanged";

export type DpiConsumer = (
  scaleFactor: number
) => void;

/**
 * Platform-independent DPI transition controller.
 *
 * The accepted scale changes only after the consumer
 * completes successfully.
 */
export class DpiController {
  private acceptedScale: number | null = null;
  private updating = false;

  constructor(
    private readonly apply: DpiConsumer
  ) {}

  get current(): number | null {
    return this.acceptedScale;
  }

  update(scaleFactor: number): DpiUpdateResult {
    if (this.updating) {
      throw new Error("DPI update already in progress");
    }

    if (
      !Number.isFinite(scaleFactor) ||
      scaleFactor <= 0
    ) {
      throw new RangeError("Invalid DPI scale factor");
    }

    if (this.acceptedScale === scaleFactor) {
      return "unchanged";
    }

    this.updating = true;

    try {
      this.apply(scaleFactor);
      this.acceptedScale = scaleFactor;
      return "applied";
    } finally {
      this.updating = false;
    }
  }
}