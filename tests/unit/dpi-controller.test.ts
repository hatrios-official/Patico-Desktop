import { describe, expect, it, vi } from "vitest";
import { DpiController } from "../../packages/platform/src/dpi-controller";

describe("DpiController", () => {
  it("starts without an accepted scale", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    expect(controller.current).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });

  it.each([
    0.75,
    1,
    1.25,
    1.5,
    1.75,
    2,
    2.25,
    2.5,
    3,
    4,
  ])("accepts scale %s", (scale) => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    expect(controller.update(scale)).toBe("applied");
    expect(controller.current).toBe(scale);
    expect(apply).toHaveBeenCalledExactlyOnceWith(scale);
  });

  it.each([
    0,
    -1,
    -0.25,
    NaN,
    Infinity,
    -Infinity,
  ])("rejects invalid scale %s", (scale) => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    expect(() => controller.update(scale)).toThrow(RangeError);
    expect(controller.current).toBeNull();
    expect(apply).not.toHaveBeenCalled();
  });

  it("deduplicates repeated DPI observations", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    controller.update(1.25);

    for (let i = 0; i < 256; i++) {
      expect(controller.update(1.25)).toBe("unchanged");
    }

    expect(apply).toHaveBeenCalledTimes(1);
    expect(controller.current).toBe(1.25);
  });

  it("handles transitions in both directions", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    const scales = [1, 1.25, 2, 1.5, 1];

    for (const scale of scales) {
      expect(controller.update(scale)).toBe("applied");
    }

    expect(apply.mock.calls.map(([scale]) => scale))
      .toEqual(scales);

    expect(controller.current).toBe(1);
  });

  it("preserves the accepted scale after invalid input", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    controller.update(1.5);

    expect(() => controller.update(NaN)).toThrow(RangeError);
    expect(controller.current).toBe(1.5);
    expect(apply).toHaveBeenCalledTimes(1);
  });

  it("does not commit a failed initial update", () => {
    const apply = vi.fn(() => {
      throw new Error("Consumer failed");
    });

    const controller = new DpiController(apply);

    expect(() => controller.update(2)).toThrow("Consumer failed");
    expect(controller.current).toBeNull();
  });

  it("preserves state and allows retry after consumer failure", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    controller.update(1);

    apply.mockImplementationOnce(() => {
      throw new Error("Consumer failed");
    });

    expect(() => controller.update(2)).toThrow("Consumer failed");
    expect(controller.current).toBe(1);

    expect(controller.update(2)).toBe("applied");
    expect(controller.current).toBe(2);
  });

  it("rejects reentrant updates", () => {
    const controller = new DpiController(() => {
      controller.update(2);
    });

    expect(() => controller.update(1)).toThrow(
      "DPI update already in progress"
    );

    expect(controller.current).toBeNull();
  });

  it("recovers after a reentrant update fails", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    apply.mockImplementationOnce(() => {
      controller.update(2);
    });

    expect(() => controller.update(1)).toThrow();
    expect(controller.update(1)).toBe("applied");
    expect(controller.current).toBe(1);
  });

  it("keeps independent controller states", () => {
    const first = new DpiController(vi.fn());
    const second = new DpiController(vi.fn());

    first.update(1.25);
    second.update(2);

    expect(first.current).toBe(1.25);
    expect(second.current).toBe(2);
  });

  it("handles 512 observations without duplicate applications", () => {
    const apply = vi.fn();
    const controller = new DpiController(apply);

    for (let i = 0; i < 256; i++) {
      const scale = i % 2 === 0 ? 1.25 : 2;

      expect(controller.update(scale)).toBe("applied");
      expect(controller.update(scale)).toBe("unchanged");
    }

    expect(apply).toHaveBeenCalledTimes(256);
    expect(controller.current).toBe(2);
  });
});