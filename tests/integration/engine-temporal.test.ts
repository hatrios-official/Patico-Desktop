import { describe, expect, it } from "vitest";

import {
    frameAt,
    type AnimationSequence,
} from "@patico/animation";

import {
    sampleWind,
} from "@patico/atmosphere";

import {
    createSimulation,
    advanceSimulation,
    FIXED_STEP_SECONDS,
    type SimulationSnapshot,
    type SimulationCharacter,
} from "@patico/engine";

function sequence(
    framesPerSecond = 20,
    frameCount = 8,
    loop = true,
): AnimationSequence {
    return {
        id: "integration-animation",
        frameCount,
        framesPerSecond,
        loop,
    };
}

function advance(
    initial: SimulationSnapshot,
    steps: number,
): SimulationSnapshot {
    let snapshot = initial;

    for (let index = 0; index < steps; index++) {
        snapshot = advanceSimulation(snapshot);
    }

    return snapshot;
}

function createCharacter(): SimulationCharacter {
    return {
        definition: {
            id: "temporal-duck",
            collectionId: "classic",
            species: "duck",
        },
        position: { x: 100, y: 200 },
        velocity: { x: 120, y: 0 },
        state: "flying",
    };
}

describe("Integration: shared simulation clock", () => {
    it("initializes wind and animation at the same time", () => {
        const snapshot = createSimulation();

        expect(snapshot.elapsedSeconds).toBe(0);
        expect(snapshot.wind).toEqual(sampleWind(0, 0));
        expect(frameAt(sequence(), snapshot.elapsedSeconds))
            .toBe(0);
    });

    it("advances atmospheric time with the engine", () => {
        const snapshot = advanceSimulation(
            createSimulation(),
        );

        expect(snapshot.elapsedSeconds)
            .toBe(FIXED_STEP_SECONDS);

        expect(snapshot.wind).toEqual(
            sampleWind(snapshot.elapsedSeconds, 0),
        );
    });

    it.each([16, 20, 24])(
        "synchronizes animation at %i FPS",
        (fps) => {
            const animation = sequence(fps, 100);
            const snapshot = advance(
                createSimulation(),
                75,
            );

            expect(snapshot.elapsedSeconds)
                .toBeCloseTo(1.25, 10);

            const frame = frameAt(
                animation,
                snapshot.elapsedSeconds,
            );

            expect(frame).toBeGreaterThanOrEqual(
                Math.floor(1.25 * fps) - 1,
            );

            expect(frame).toBeLessThanOrEqual(
                Math.floor(1.25 * fps),
            );

            expect(snapshot.wind).toEqual(
                sampleWind(snapshot.elapsedSeconds, 0),
            );
        },
    );

    it("preserves the original clock after advancement", () => {
        const initial = createSimulation();
        const original = structuredClone(initial);

        advance(initial, 600);

        expect(initial).toEqual(original);
    });
});

describe("Integration: cyclic animation", () => {
    it.each([16, 20, 24])(
        "maintains valid looping frames at %i FPS",
        (fps) => {
            const animation = sequence(fps, 8);
            let snapshot = createSimulation();

            const visited = new Set<number>();

            for (let index = 0; index < 600; index++) {
                snapshot = advanceSimulation(snapshot);

                const frame = frameAt(
                    animation,
                    snapshot.elapsedSeconds,
                );

                expect(Number.isInteger(frame)).toBe(true);
                expect(frame).toBeGreaterThanOrEqual(0);
                expect(frame).toBeLessThan(8);

                visited.add(frame);
            }

            expect(visited.size).toBe(8);
        },
    );

    it.each([16, 20, 24])(
        "preserves the final non-looping frame at %i FPS",
        (fps) => {
            const animation = sequence(fps, 8, false);

            const snapshot = advance(
                createSimulation(),
                600,
            );

            expect(frameAt(
                animation,
                snapshot.elapsedSeconds,
            )).toBe(7);
        },
    );

    it("keeps independent animation sequences isolated", () => {
        const snapshot = advance(
            createSimulation(),
            15,
        );

        const first = sequence(16, 100);
        const second = sequence(24, 100);

        const firstFrame = frameAt(
            first,
            snapshot.elapsedSeconds,
        );

        const secondFrame = frameAt(
            second,
            snapshot.elapsedSeconds,
        );

        expect(secondFrame).toBeGreaterThan(firstFrame);

        expect(frameAt(
            first,
            snapshot.elapsedSeconds,
        )).toBe(firstFrame);
    });
});

describe("Integration: atmospheric synchronization", () => {
    it.each([0, 60, 600, 3600])(
        "matches atmospheric state after %i steps",
        (steps) => {
            const snapshot = advance(
                createSimulation(),
                steps,
            );

            expect(snapshot.wind).toEqual(
                sampleWind(snapshot.elapsedSeconds, 0),
            );

            expect(Math.abs(snapshot.wind.x))
                .toBeLessThanOrEqual(36 + 1e-9);

            expect(Math.abs(snapshot.wind.y))
                .toBeLessThanOrEqual(5 + 1e-9);
        },
    );

    it("maintains wind continuity between engine steps", () => {
        let snapshot = createSimulation();

        for (let index = 0; index < 600; index++) {
            const next = advanceSimulation(snapshot);

            expect(Math.abs(
                next.wind.x - snapshot.wind.x,
            )).toBeLessThanOrEqual(20 / 60 + 1e-9);

            expect(Math.abs(
                next.wind.y - snapshot.wind.y,
            )).toBeLessThanOrEqual(2 / 60 + 1e-9);

            snapshot = next;
        }
    });

    it("samples spatial wind using the character position", () => {
        const initial: SimulationSnapshot = {
            ...createSimulation(),
            characters: [createCharacter()],
        };

        const snapshot = advance(initial, 600);
        const character = snapshot.characters[0];

        if (!character) {
            throw new Error("Missing character");
        }

        const localWind = sampleWind(
            snapshot.elapsedSeconds,
            character.position.x,
        );

        expect(character.position.x)
            .toBeCloseTo(1300, 8);

        expect(localWind).not.toEqual(snapshot.wind);

        expect(Number.isFinite(localWind.x)).toBe(true);
        expect(Number.isFinite(localWind.y)).toBe(true);
    });

    it("supports spatial samples from the same clock", () => {
        const snapshot = advance(
            createSimulation(),
            600,
        );

        const positions = [
            -1920,
            0,
            960,
            1920,
            3840,
        ];

        const samples = positions.map(
            (position) => sampleWind(
                snapshot.elapsedSeconds,
                position,
            ),
        );

        expect(new Set(
            samples.map((wind) => wind.x),
        ).size).toBeGreaterThan(1);

        for (const wind of samples) {
            expect(Math.abs(wind.x))
                .toBeLessThanOrEqual(36 + 1e-9);

            expect(Math.abs(wind.y))
                .toBeLessThanOrEqual(5 + 1e-9);
        }
    });
});

describe("Integration: temporal continuity", () => {
    it("reproduces synchronized animation and wind", () => {
        const initial = createSimulation();
        const animation = sequence();

        const first = advance(initial, 3600);
        const second = advance(initial, 3600);

        expect(first).toEqual(second);

        expect(frameAt(
            animation,
            first.elapsedSeconds,
        )).toBe(frameAt(
            animation,
            second.elapsedSeconds,
        ));
    });

    it("synchronizes three animation rates for 36000 steps", () => {
        const animations = [
            sequence(16),
            sequence(20),
            sequence(24),
        ];

        let snapshot: SimulationSnapshot = {
            ...createSimulation(),
            characters: [createCharacter()],
        };

        const initial = structuredClone(snapshot);

        const visited = animations.map(
            () => new Set<number>(),
        );

        for (let index = 0; index < 36000; index++) {
            snapshot = advanceSimulation(snapshot);

            for (const [animationIndex, animation] of
                animations.entries()) {

                const frame = frameAt(
                    animation,
                    snapshot.elapsedSeconds,
                );

                if (
                    !Number.isInteger(frame) ||
                    frame < 0 ||
                    frame >= animation.frameCount
                ) {
                    throw new Error("Invalid frame");
                }

                visited[animationIndex]?.add(frame);
            }

            if (
                !Number.isFinite(snapshot.wind.x) ||
                !Number.isFinite(snapshot.wind.y)
            ) {
                throw new Error("Invalid wind");
            }
        }

        expect(snapshot.elapsedSeconds)
            .toBeCloseTo(600, 6);

        expect(snapshot.characters[0]?.position.x)
            .toBeCloseTo(72100, 6);

        expect(snapshot.wind).toEqual(
            sampleWind(snapshot.elapsedSeconds, 0),
        );

        for (const frames of visited) {
            expect(frames.size).toBe(8);
        }

        expect(initial.elapsedSeconds).toBe(0);
    });

    it("preserves animation configuration during simulation", () => {
        const animation = Object.freeze(sequence());
        const original = structuredClone(animation);

        const snapshot = advance(
            createSimulation(),
            600,
        );

        frameAt(animation, snapshot.elapsedSeconds);

        expect(animation).toEqual(original);
    });
});
