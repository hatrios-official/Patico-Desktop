import { describe, expect, it } from "vitest";

import { frameAt } from "@patico/animation";

import type {
    AnimationSequence,
} from "@patico/animation";

function sequence(
    overrides: Partial<AnimationSequence> = {},
): AnimationSequence {
    return {
        id: "unit-animation",
        frameCount: 8,
        framesPerSecond: 16,
        loop: true,
        ...overrides,
    };
}

describe("Animation: frame selection", () => {
    it("starts at frame zero", () => {
        expect(frameAt(sequence(), 0)).toBe(0);
    });

    it("retains the first frame before its boundary", () => {
        expect(frameAt(sequence(), 0.01)).toBe(0);
    });

    it("advances at the first frame boundary", () => {
        expect(frameAt(sequence(), 1 / 16)).toBe(1);
    });

    it("selects intermediate frames", () => {
        expect(frameAt(sequence(), 3 / 16)).toBe(3);
    });

    it("selects the final frame before looping", () => {
        expect(frameAt(sequence(), 7 / 16)).toBe(7);
    });

    it("clamps negative elapsed time to zero", () => {
        expect(frameAt(sequence(), -1)).toBe(0);
    });

    it("supports fractional elapsed time", () => {
        expect(frameAt(sequence(), 0.24)).toBe(3);
    });
});

describe("Animation: looping sequences", () => {
    it("returns to zero after one complete cycle", () => {
        expect(frameAt(sequence(), 0.5)).toBe(0);
    });

    it("returns to zero after multiple cycles", () => {
        expect(frameAt(sequence(), 5)).toBe(0);
    });

    it("continues after a complete cycle", () => {
        expect(frameAt(sequence(), 0.625)).toBe(2);
    });

    it("supports single-frame looping sequences", () => {
        expect(
            frameAt(sequence({ frameCount: 1 }), 100),
        ).toBe(0);
    });

    it("keeps frames inside the sequence bounds", () => {
        const animation = sequence();

        for (let index = 0; index < 1200; index++) {
            const frame = frameAt(animation, index / 60);

            expect(Number.isInteger(frame)).toBe(true);
            expect(frame).toBeGreaterThanOrEqual(0);
            expect(frame).toBeLessThan(animation.frameCount);
        }
    });
});

describe("Animation: non-looping sequences", () => {
    const animation = sequence({ loop: false });

    it("starts at zero", () => {
        expect(frameAt(animation, 0)).toBe(0);
    });

    it("advances normally before completion", () => {
        expect(frameAt(animation, 0.25)).toBe(4);
    });

    it("stops at the final frame", () => {
        expect(frameAt(animation, 0.5)).toBe(7);
    });

    it("retains the final frame indefinitely", () => {
        expect(frameAt(animation, 3600)).toBe(7);
    });

    it("supports single-frame non-looping sequences", () => {
        expect(
            frameAt(
                sequence({ frameCount: 1, loop: false }),
                100,
            ),
        ).toBe(0);
    });
});

describe("Animation: frame rates", () => {
    it.each([16, 20, 24])(
        "supports %i animation frames per second",
        (fps) => {
            const animation = sequence({
                frameCount: 120,
                framesPerSecond: fps,
            });

            expect(frameAt(animation, 1)).toBe(fps);
            expect(frameAt(animation, 0.5)).toBe(fps / 2);
        },
    );

    it("supports positive fractional frame rates", () => {
        const animation = sequence({
            framesPerSecond: 2.5,
        });

        expect(frameAt(animation, 2)).toBe(5);
    });
});

describe("Animation: invalid inputs", () => {
    it.each([
        0,
        -1,
        1.5,
        Number.NaN,
        Number.POSITIVE_INFINITY,
    ])("rejects invalid frame count %s", (frameCount) => {
        expect(() => {
            frameAt(sequence({ frameCount }), 0);
        }).toThrow();
    });

    it.each([
        0,
        -1,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ])("rejects invalid frame rate %s", (framesPerSecond) => {
        expect(() => {
            frameAt(sequence({ framesPerSecond }), 0);
        }).toThrow();
    });

    it.each([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ])("rejects invalid elapsed time %s", (elapsed) => {
        expect(() => {
            frameAt(sequence(), elapsed);
        }).toThrow();
    });
});

describe("Animation: deterministic behavior", () => {
    it("does not mutate the animation sequence", () => {
        const animation = Object.freeze(sequence());
        const original = { ...animation };

        frameAt(animation, 0.25);

        expect(animation).toEqual(original);
    });

    it("returns consistent frames for identical inputs", () => {
        const animation = sequence();

        for (let index = 0; index < 100; index++) {
            expect(frameAt(animation, 0.25)).toBe(4);
        }
    });

    it("does not depend on previous frame queries", () => {
        const animation = sequence();

        const first = frameAt(animation, 0.125);

        frameAt(animation, 10);
        frameAt(animation, 0);

        expect(frameAt(animation, 0.125)).toBe(first);
    });
});
