import { describe, expect, it } from "vitest";

import {
    integratePosition,
    magnitude,
    clamp,
} from "@patico/physics";

import type { Vector2 } from "@patico/physics";

describe("Physics: position integration", () => {
    it("preserves position at zero elapsed time", () => {
        expect(
            integratePosition(
                { x: 10, y: 20 },
                { x: 100, y: 50 },
                0,
            ),
        ).toEqual({ x: 10, y: 20 });
    });

    it("preserves stationary positions", () => {
        expect(
            integratePosition(
                { x: 10, y: 20 },
                { x: 0, y: 0 },
                5,
            ),
        ).toEqual({ x: 10, y: 20 });
    });

    it("integrates positive horizontal movement", () => {
        expect(
            integratePosition(
                { x: 0, y: 0 },
                { x: 120, y: 0 },
                2,
            ),
        ).toEqual({ x: 240, y: 0 });
    });

    it("integrates negative horizontal movement", () => {
        expect(
            integratePosition(
                { x: 100, y: 0 },
                { x: -40, y: 0 },
                2,
            ),
        ).toEqual({ x: 20, y: 0 });
    });

    it("integrates positive vertical movement", () => {
        expect(
            integratePosition(
                { x: 0, y: 10 },
                { x: 0, y: 50 },
                2,
            ),
        ).toEqual({ x: 0, y: 110 });
    });

    it("integrates negative vertical movement", () => {
        expect(
            integratePosition(
                { x: 0, y: 100 },
                { x: 0, y: -30 },
                2,
            ),
        ).toEqual({ x: 0, y: 40 });
    });

    it("integrates diagonal movement", () => {
        expect(
            integratePosition(
                { x: 10, y: 20 },
                { x: 30, y: -10 },
                2,
            ),
        ).toEqual({ x: 70, y: 0 });
    });

    it("supports fractional elapsed time", () => {
        expect(
            integratePosition(
                { x: 0, y: 0 },
                { x: 100, y: 40 },
                0.25,
            ),
        ).toEqual({ x: 25, y: 10 });
    });

    it("supports negative initial coordinates", () => {
        expect(
            integratePosition(
                { x: -100, y: -50 },
                { x: 20, y: 10 },
                2,
            ),
        ).toEqual({ x: -60, y: -30 });
    });

    it("supports a fixed simulation step of 60 Hz", () => {
        expect(
            integratePosition(
                { x: 0, y: 0 },
                { x: 120, y: -60 },
                1 / 60,
            ),
        ).toEqual({ x: 2, y: -1 });
    });
});

describe("Physics: invalid elapsed time", () => {
    it.each([
        -1,
        -0.001,
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ])("rejects invalid delta %s", (delta) => {
        expect(() => {
            integratePosition(
                { x: 0, y: 0 },
                { x: 100, y: 100 },
                delta,
            );
        }).toThrow();
    });
});

describe("Physics: vector magnitude", () => {
    it("returns zero for a stationary vector", () => {
        expect(magnitude({ x: 0, y: 0 })).toBe(0);
    });

    it("returns horizontal magnitude", () => {
        expect(magnitude({ x: 120, y: 0 })).toBe(120);
    });

    it("returns vertical magnitude", () => {
        expect(magnitude({ x: 0, y: 80 })).toBe(80);
    });

    it("returns positive magnitude for negative components", () => {
        expect(magnitude({ x: -3, y: -4 })).toBe(5);
    });

    it("calculates Euclidean magnitude", () => {
        expect(magnitude({ x: 3, y: 4 })).toBe(5);
    });

    it("supports fractional vector components", () => {
        expect(
            magnitude({ x: 0.3, y: 0.4 }),
        ).toBeCloseTo(0.5, 12);
    });

    it("is independent of vector direction", () => {
        expect(magnitude({ x: 6, y: -8 })).toBe(
            magnitude({ x: -6, y: 8 }),
        );
    });

    it("supports large finite vector components", () => {
        expect(
            magnitude({ x: 3e150, y: 4e150 }) / 1e150,
        ).toBeCloseTo(5, 12);
    });
});

describe("Physics: scalar limits", () => {
    it("preserves values inside the interval", () => {
        expect(clamp(5, 0, 10)).toBe(5);
    });

    it("clamps values below the minimum", () => {
        expect(clamp(-5, 0, 10)).toBe(0);
    });

    it("clamps values above the maximum", () => {
        expect(clamp(15, 0, 10)).toBe(10);
    });

    it("preserves the lower boundary", () => {
        expect(clamp(0, 0, 10)).toBe(0);
    });

    it("preserves the upper boundary", () => {
        expect(clamp(10, 0, 10)).toBe(10);
    });

    it("supports negative intervals", () => {
        expect(clamp(-20, -10, -2)).toBe(-10);
    });

    it("supports fractional intervals", () => {
        expect(clamp(0.75, 0.25, 0.5)).toBe(0.5);
    });

    it("supports identical minimum and maximum", () => {
        expect(clamp(100, 5, 5)).toBe(5);
    });

    it("rejects inverted limits", () => {
        expect(() => clamp(5, 10, 0)).toThrow();
    });
});

describe("Physics: temporal continuity", () => {
    it.each([30, 60, 120, 144])(
        "preserves displacement at %i updates per second",
        (frequency) => {
            const velocity = { x: 180, y: -90 };
            let position: Vector2 = { x: 0, y: 0 };

            for (
                let index = 0;
                index < frequency * 10;
                index++
            ) {
                position = integratePosition(
                    position,
                    velocity,
                    1 / frequency,
                );
            }

            expect(position.x).toBeCloseTo(1800, 8);
            expect(position.y).toBeCloseTo(-900, 8);
        },
    );

    it("preserves displacement across variable time steps", () => {
        const velocity = { x: 100, y: -50 };
        const intervals = [0.01, 0.02, 0.07, 0.15, 0.75];

        let position: Vector2 = { x: 0, y: 0 };

        for (const delta of intervals) {
            position = integratePosition(
                position,
                velocity,
                delta,
            );
        }

        expect(position.x).toBeCloseTo(100, 10);
        expect(position.y).toBeCloseTo(-50, 10);
    });

    it("preserves long-running fixed-step movement", () => {
        let position: Vector2 = { x: 0, y: 0 };

        for (let index = 0; index < 36000; index++) {
            position = integratePosition(
                position,
                { x: 120, y: -60 },
                1 / 60,
            );
        }

        expect(position).toEqual({
            x: 72000,
            y: -36000,
        });
    });
});

describe("Physics: deterministic behavior", () => {
    it("does not mutate the original position", () => {
        const position = Object.freeze({ x: 10, y: 20 });

        integratePosition(
            position,
            { x: 100, y: 50 },
            1,
        );

        expect(position).toEqual({ x: 10, y: 20 });
    });

    it("does not mutate the original velocity", () => {
        const velocity = Object.freeze({ x: 100, y: 50 });

        integratePosition(
            { x: 0, y: 0 },
            velocity,
            1,
        );

        expect(velocity).toEqual({ x: 100, y: 50 });
    });

    it("returns independent position objects", () => {
        const position = { x: 10, y: 20 };

        const result = integratePosition(
            position,
            { x: 0, y: 0 },
            0,
        );

        expect(result).toEqual(position);
        expect(result).not.toBe(position);
    });

    it("returns deterministic integration results", () => {
        const position = { x: 10, y: 20 };
        const velocity = { x: 100, y: -50 };

        const expected = integratePosition(
            position,
            velocity,
            0.25,
        );

        for (let index = 0; index < 100; index++) {
            expect(
                integratePosition(position, velocity, 0.25),
            ).toEqual(expected);
        }
    });
});
