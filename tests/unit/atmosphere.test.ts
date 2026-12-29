import { describe, expect, it } from "vitest";

import { sampleWind } from "@patico/atmosphere";

describe("Atmosphere: wind contract", () => {
    it("returns horizontal and vertical components", () => {
        const wind = sampleWind(0, 0);

        expect(typeof wind.x).toBe("number");
        expect(typeof wind.y).toBe("number");
    });

    it("returns the expected initial wind", () => {
        expect(sampleWind(0, 0)).toEqual({
            x: 0,
            y: 5,
        });
    });

    it("returns finite wind components", () => {
        const wind = sampleWind(10, 100);

        expect(Number.isFinite(wind.x)).toBe(true);
        expect(Number.isFinite(wind.y)).toBe(true);
    });

    it("supports negative horizontal coordinates", () => {
        const wind = sampleWind(1, -1920);

        expect(Number.isFinite(wind.x)).toBe(true);
        expect(Number.isFinite(wind.y)).toBe(true);
    });

    it("supports fractional inputs", () => {
        const wind = sampleWind(0.125, 0.75);

        expect(Number.isFinite(wind.x)).toBe(true);
        expect(Number.isFinite(wind.y)).toBe(true);
    });

    it("supports negative finite time", () => {
        const wind = sampleWind(-1, 0);

        expect(Number.isFinite(wind.x)).toBe(true);
        expect(Number.isFinite(wind.y)).toBe(true);
    });
});

describe("Atmosphere: dynamic variation", () => {
    it("changes with elapsed time", () => {
        expect(sampleWind(0, 0)).not.toEqual(
            sampleWind(1, 0),
        );
    });

    it("changes with horizontal position", () => {
        expect(sampleWind(0, 0)).not.toEqual(
            sampleWind(0, 500),
        );
    });

    it("changes both horizontal and vertical components", () => {
        const initial = sampleWind(0, 0);
        const later = sampleWind(5, 500);

        expect(later.x).not.toBe(initial.x);
        expect(later.y).not.toBe(initial.y);
    });

    it("supports bidirectional horizontal wind", () => {
        let positive = false;
        let negative = false;

        for (let index = 0; index < 600; index++) {
            const wind = sampleWind(index / 10, 0);

            positive ||= wind.x > 0;
            negative ||= wind.x < 0;
        }

        expect(positive).toBe(true);
        expect(negative).toBe(true);
    });

    it("supports bidirectional vertical wind", () => {
        let positive = false;
        let negative = false;

        for (let index = 0; index < 600; index++) {
            const wind = sampleWind(index / 10, 0);

            positive ||= wind.y > 0;
            negative ||= wind.y < 0;
        }

        expect(positive).toBe(true);
        expect(negative).toBe(true);
    });
});

describe("Atmosphere: spatial and temporal bounds", () => {
    it.each([0, 960, 1920, 3840, -1920])(
        "keeps wind bounded at horizontal position %s",
        (position) => {
            let maxX = 0;
            let maxY = 0;

            for (let index = 0; index < 1200; index++) {
                const wind = sampleWind(
                    index / 60,
                    position,
                );

                expect(Number.isFinite(wind.x)).toBe(true);
                expect(Number.isFinite(wind.y)).toBe(true);

                maxX = Math.max(maxX, Math.abs(wind.x));
                maxY = Math.max(maxY, Math.abs(wind.y));
            }

            expect(maxX).toBeLessThanOrEqual(36 + 1e-10);
            expect(maxY).toBeLessThanOrEqual(5 + 1e-10);
        },
    );

    it.each([30, 60, 120, 144])(
        "maintains temporal continuity at %i Hz",
        (frequency) => {
            let previous = sampleWind(0, 500);

            for (
                let index = 1;
                index <= frequency * 10;
                index++
            ) {
                const current = sampleWind(
                    index / frequency,
                    500,
                );

                expect(
                    Math.abs(current.x - previous.x),
                ).toBeLessThanOrEqual(20 / frequency + 1e-9);

                expect(
                    Math.abs(current.y - previous.y),
                ).toBeLessThanOrEqual(2 / frequency + 1e-9);

                previous = current;
            }
        },
    );

    it("maintains continuity across adjacent pixels", () => {
        let previous = sampleWind(10, -1920);

        for (let x = -1919; x <= 3840; x++) {
            const current = sampleWind(10, x);

            expect(
                Math.abs(current.x - previous.x),
            ).toBeLessThanOrEqual(0.114);

            expect(
                Math.abs(current.y - previous.y),
            ).toBeLessThanOrEqual(0.011);

            previous = current;
        }
    });

    it("remains finite over 36000 simulation steps", () => {
        let valid = true;
        let maxX = 0;
        let maxY = 0;

        for (let index = 0; index < 36000; index++) {
            const wind = sampleWind(
                index / 60,
                (index % 7680) - 3840,
            );

            valid &&=
                Number.isFinite(wind.x) &&
                Number.isFinite(wind.y);

            maxX = Math.max(maxX, Math.abs(wind.x));
            maxY = Math.max(maxY, Math.abs(wind.y));
        }

        expect(valid).toBe(true);
        expect(maxX).toBeLessThanOrEqual(36 + 1e-10);
        expect(maxY).toBeLessThanOrEqual(5 + 1e-10);
    });
});

describe("Atmosphere: invalid inputs", () => {
    it.each([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ])("rejects invalid elapsed time %s", (value) => {
        expect(() => sampleWind(value, 0)).toThrow();
    });

    it.each([
        Number.NaN,
        Number.POSITIVE_INFINITY,
        Number.NEGATIVE_INFINITY,
    ])("rejects invalid horizontal position %s", (value) => {
        expect(() => sampleWind(0, value)).toThrow();
    });
});

describe("Atmosphere: deterministic behavior", () => {
    it("returns identical values for identical inputs", () => {
        const expected = sampleWind(12.5, 640);

        for (let index = 0; index < 100; index++) {
            expect(sampleWind(12.5, 640)).toEqual(expected);
        }
    });

    it("does not depend on previous samples", () => {
        const expected = sampleWind(2, 100);

        sampleWind(100, 3840);
        sampleWind(0, -1920);

        expect(sampleWind(2, 100)).toEqual(expected);
    });

    it("returns independent sample objects", () => {
        const first = sampleWind(5, 100);
        const second = sampleWind(5, 100);

        expect(first).toEqual(second);
        expect(first).not.toBe(second);
    });

    it("preserves previous samples", () => {
        const previous = sampleWind(1, 100);
        const original = { ...previous };

        Object.freeze(previous);

        sampleWind(2, 200);
        sampleWind(3, 300);

        expect(previous).toEqual(original);
    });
});
