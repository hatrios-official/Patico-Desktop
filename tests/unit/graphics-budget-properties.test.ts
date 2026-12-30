import {
    describe,
    expect,
    it
} from "vitest";

import {
    DEFAULT_GRAPHICS_SURFACE_BUDGET,
    createGraphicsConfiguration,
    planGraphicsSurface,
    fitsGraphicsSurfaceBudget,
    estimateGraphicsSurface
} from "@patico/renderer";

import type {
    GraphicsSurfaceBudget,
    GraphicsViewport
} from "@patico/renderer";

const configuration = createGraphicsConfiguration({
    maxResolution: 4
});

const budget = DEFAULT_GRAPHICS_SURFACE_BUDGET;

function generator(seed: number): () => number {
    let state = seed >>> 0;

    return () => {
        state ^= state << 13;
        state ^= state >>> 17;
        state ^= state << 5;
        state >>>= 0;

        return state / 4294967296;
    };
}

function integer(
    random: () => number,
    minimum: number,
    maximum: number
): number {
    return minimum + Math.floor(
        random() * (maximum - minimum + 1)
    );
}

function viewport(
    random: () => number
): GraphicsViewport {
    return {
        width: integer(random, 1, 3840),
        height: integer(random, 1, 2160),
        resolution: 1 + random() * 3
    };
}

/**
 * Independent budget oracle.
 * Does not call the production budget predicate.
 */
function oracle(
    input: GraphicsViewport,
    limits: GraphicsSurfaceBudget
): boolean {
    const width = Math.ceil(
        input.width * input.resolution
    );

    const height = Math.ceil(
        input.height * input.resolution
    );

    const pixels = BigInt(width) * BigInt(height);

    return (
        width >= 1 &&
        height >= 1 &&
        width <= limits.maxPhysicalWidth &&
        height <= limits.maxPhysicalHeight &&
        pixels <= BigInt(limits.maxPixels)
    );
}

function requireCondition(
    condition: boolean,
    label: string,
    iteration: number
): void {
    if (!condition) {
        throw new Error(
            `${label}; iteration=${iteration}`
        );
    }
}

describe("Graphics budget mathematical properties", () => {
    it("preserves dimensions and budgets across 10000 scenarios", () => {
        const random = generator(0x10203040);

        for (let i = 0; i < 10000; i++) {
            const input = viewport(random);

            const plan = planGraphicsSurface(
                input,
                configuration
            );

            requireCondition(
                plan.viewport.width === input.width &&
                plan.viewport.height === input.height,
                "Logical dimensions changed",
                i
            );

            requireCondition(
                plan.viewport.resolution >= 1 &&
                plan.viewport.resolution <= input.resolution,
                "Resolution outside allowed interval",
                i
            );

            requireCondition(
                oracle(plan.viewport, budget),
                "Independent budget exceeded",
                i
            );

            requireCondition(
                plan.estimate.physicalWidth ===
                    Math.ceil(
                        input.width *
                        plan.viewport.resolution
                    ) &&
                plan.estimate.physicalHeight ===
                    Math.ceil(
                        input.height *
                        plan.viewport.resolution
                    ),
                "Incorrect physical dimensions",
                i
            );

            requireCondition(
                plan.estimate.pixels ===
                    plan.estimate.physicalWidth *
                    plan.estimate.physicalHeight &&
                plan.estimate.rgba8Bytes ===
                    plan.estimate.pixels * 4,
                "Incorrect surface estimate",
                i
            );

            requireCondition(
                plan.resolutionReduced ===
                    (
                        plan.viewport.resolution <
                        input.resolution
                    ),
                "Incorrect reduction indicator",
                i
            );
        }

        expect(true).toBe(true);
    });

    it("preserves DPR monotonicity across 5000 scenarios", () => {
        const random = generator(0x20304050);

        for (let i = 0; i < 5000; i++) {
            const input = viewport(random);

            const low = 1 + random() * 2;

            const high =
                low + random() * (4 - low);

            const first = planGraphicsSurface(
                { ...input, resolution: low },
                configuration
            );

            const second = planGraphicsSurface(
                { ...input, resolution: high },
                configuration
            );

            requireCondition(
                second.viewport.resolution + 1e-12 >=
                    first.viewport.resolution,
                "DPR monotonicity violated",
                i
            );
        }

        expect(true).toBe(true);
    });

    it("preserves budget monotonicity across 5000 scenarios", () => {
        const random = generator(0x30405060);

        for (let i = 0; i < 5000; i++) {
            const input = viewport(random);

            const minimumPixels =
                input.width * input.height;

            const smallBudget: GraphicsSurfaceBudget = {
                maxPhysicalWidth: 8192,
                maxPhysicalHeight: 8192,
                maxPixels: integer(
                    random,
                    minimumPixels,
                    8388608
                )
            };

            const largeBudget: GraphicsSurfaceBudget = {
                ...smallBudget,
                maxPixels: integer(
                    random,
                    smallBudget.maxPixels,
                    16777216
                )
            };

            const first = planGraphicsSurface(
                input,
                configuration,
                smallBudget
            );

            const second = planGraphicsSurface(
                input,
                configuration,
                largeBudget
            );

            requireCondition(
                oracle(first.viewport, smallBudget) &&
                oracle(second.viewport, largeBudget),
                "Custom budget exceeded",
                i
            );

            requireCondition(
                second.viewport.resolution + 1e-12 >=
                    first.viewport.resolution,
                "Budget monotonicity violated",
                i
            );
        }

        expect(true).toBe(true);
    });

    it("approaches the admissible maximum across 5000 scenarios", () => {
        const random = generator(0x40506070);

        let reduced = 0;

        for (let i = 0; i < 5000; i++) {
            const input = viewport(random);

            const plan = planGraphicsSurface(
                input,
                configuration
            );

            const effective =
                plan.viewport.resolution;

            requireCondition(
                oracle(plan.viewport, budget),
                "Selected DPR is inadmissible",
                i
            );

            if (oracle(input, budget)) {
                requireCondition(
                    effective === input.resolution,
                    "Unnecessary resolution reduction",
                    i
                );

                continue;
            }

            reduced++;

            const higher = Math.min(
                input.resolution,
                effective + 1e-10
            );

            requireCondition(
                !oracle(
                    { ...input, resolution: higher },
                    budget
                ),
                "Admissible higher DPR remains",
                i
            );
        }

        expect(reduced).toBeGreaterThan(0);
    });

    it("rejects 2000 infeasible surfaces", () => {
        const random = generator(0x50607080);

        for (let i = 0; i < 2000; i++) {
            const input: GraphicsViewport = {
                width: integer(random, 4096, 16384),
                height: integer(random, 4096, 16384),
                resolution: 1 + random() * 3
            };

            requireCondition(
                !oracle(
                    { ...input, resolution: 1 },
                    budget
                ),
                "Invalid rejection scenario",
                i
            );

            let rejected = false;

            try {
                planGraphicsSurface(
                    input,
                    configuration
                );
            } catch (error) {
                if (!(error instanceof RangeError)) {
                    throw error;
                }

                rejected = true;
            }

            requireCondition(
                rejected,
                "Infeasible surface accepted",
                i
            );
        }

        expect(true).toBe(true);
    });

    it("is deterministic across 2000 repeated scenarios", () => {
        const random = generator(0x60708090);

        for (let i = 0; i < 2000; i++) {
            const input = Object.freeze(
                viewport(random)
            );

            const first = planGraphicsSurface(
                input,
                configuration
            );

            const second = planGraphicsSurface(
                input,
                configuration
            );

            requireCondition(
                JSON.stringify(first) ===
                    JSON.stringify(second),
                "Non-deterministic surface plan",
                i
            );
        }

        expect(true).toBe(true);
    });
});

describe("Graphics budget numerical boundaries", () => {
    it.each([
        [8192, 1, 1, true],
        [8193, 1, 1, false],
        [1, 8192, 1, true],
        [1, 8193, 1, false],
        [4096, 2048, 1, true],
        [4096, 2049, 1, false],
        [4096, 2048, 1 + Number.EPSILON, false],
        [4096, 2048, 1 - Number.EPSILON, true]
    ])(
        "checks boundary %s x %s at DPR %s",
        (width, height, resolution, accepted) => {
            const input = {
                width,
                height,
                resolution
            };

            expect(
                oracle(input, budget)
            ).toBe(accepted);

            expect(
                fitsGraphicsSurfaceBudget(input)
            ).toBe(accepted);
        }
    );

    it("handles the smallest positive DPR", () => {
        const input = {
            width: 1,
            height: 1,
            resolution: Number.MIN_VALUE
        };

        expect(
            estimateGraphicsSurface(input)
        ).toEqual({
            physicalWidth: 1,
            physicalHeight: 1,
            pixels: 1,
            rgba8Bytes: 4
        });

        expect(
            planGraphicsSurface(
                input,
                configuration
            ).viewport.resolution
        ).toBe(Number.MIN_VALUE);
    });

    it("rejects the largest finite DPR before allocation", () => {
        const input = {
            width: 3840,
            height: 2160,
            resolution: Number.MAX_VALUE
        };

        expect(
            fitsGraphicsSurfaceBudget(input)
        ).toBe(false);

        expect(() =>
            estimateGraphicsSurface(input)
        ).toThrow(RangeError);

        const plan = planGraphicsSurface(
            input,
            configuration
        );

        expect(
            oracle(plan.viewport, budget)
        ).toBe(true);

        expect(
            plan.viewport.resolution
        ).toBeLessThanOrEqual(4);
    });
});
