import { describe, expect, it } from "vitest";

import {
    FIXED_STEP_SECONDS,
    advanceSimulation,
    createSimulation,
} from "@patico/engine";

import { sampleWind } from "@patico/atmosphere";

import type {
    SimulationCharacter,
    SimulationSnapshot,
} from "@patico/engine";

import type { Species } from "@patico/characters";
import type { BehaviorState } from "@patico/behavior";

function character(
    species: Species = "duck",
    state: BehaviorState = "walking",
): SimulationCharacter {
    return {
        definition: {
            id: `test-${species}`,
            collectionId: "test-collection",
            species,
        },
        position: {
            x: 100,
            y: 200,
        },
        velocity: {
            x: 120,
            y: -60,
        },
        state,
    };
}

function simulation(
    ...characters: SimulationCharacter[]
): SimulationSnapshot {
    return {
        ...createSimulation(),
        characters,
    };
}

describe("Engine: initialization", () => {
    it("uses a fixed 60 Hz simulation step", () => {
        expect(FIXED_STEP_SECONDS).toBe(1 / 60);
    });

    it("starts at zero elapsed time", () => {
        expect(createSimulation().elapsedSeconds).toBe(0);
    });

    it("starts without characters", () => {
        expect(createSimulation().characters).toEqual([]);
    });

    it("initializes the atmospheric state", () => {
        expect(createSimulation().wind)
            .toEqual(sampleWind(0, 0));
    });

    it("creates independent snapshots", () => {
        const first = createSimulation();
        const second = createSimulation();

        expect(first).not.toBe(second);
        expect(first.characters).not.toBe(second.characters);
        expect(first.wind).not.toBe(second.wind);
    });
});

describe("Engine: simulation time", () => {
    it("advances by one fixed step", () => {
        const next = advanceSimulation(createSimulation());

        expect(next.elapsedSeconds)
            .toBeCloseTo(1 / 60, 12);
    });

    it("advances sixty steps to one second", () => {
        let snapshot = createSimulation();

        for (let index = 0; index < 60; index++) {
            snapshot = advanceSimulation(snapshot);
        }

        expect(snapshot.elapsedSeconds).toBeCloseTo(1, 10);
    });

    it("supports empty simulation updates", () => {
        const next = advanceSimulation(createSimulation());

        expect(next.characters).toEqual([]);
    });

    it("preserves the previous elapsed time", () => {
        const initial = createSimulation();

        advanceSimulation(initial);

        expect(initial.elapsedSeconds).toBe(0);
    });
});

describe("Engine: movement integration", () => {
    it("integrates horizontal velocity", () => {
        const next = advanceSimulation(
            simulation(character()),
        );

        expect(next.characters[0]?.position.x)
            .toBeCloseTo(102, 12);
    });

    it("integrates vertical velocity", () => {
        const next = advanceSimulation(
            simulation(character()),
        );

        expect(next.characters[0]?.position.y)
            .toBeCloseTo(199, 12);
    });

    it("preserves character velocity", () => {
        const entity = character();

        const next = advanceSimulation(
            simulation(entity),
        );

        expect(next.characters[0]?.velocity)
            .toEqual(entity.velocity);
    });

    it("preserves character identity", () => {
        const entity = character();

        const next = advanceSimulation(
            simulation(entity),
        );

        expect(next.characters[0]?.definition)
            .toEqual(entity.definition);
    });

    it("preserves the current behavior state", () => {
        const next = advanceSimulation(
            simulation(character("duck", "running")),
        );

        expect(next.characters[0]?.state).toBe("running");
    });

    it("supports stationary characters", () => {
        const entity: SimulationCharacter = {
            ...character("human", "idle"),
            velocity: { x: 0, y: 0 },
        };

        const next = advanceSimulation(simulation(entity));

        expect(next.characters[0]?.position)
            .toEqual(entity.position);
    });

    it("supports negative horizontal velocity", () => {
        const entity: SimulationCharacter = {
            ...character(),
            velocity: { x: -120, y: 0 },
        };

        const next = advanceSimulation(simulation(entity));

        expect(next.characters[0]?.position.x)
            .toBeCloseTo(98, 12);
    });

    it("updates multiple characters independently", () => {
        const first = character("duck");

        const second: SimulationCharacter = {
            ...character("human"),
            position: { x: 500, y: 600 },
            velocity: { x: -60, y: 0 },
        };

        const next = advanceSimulation(
            simulation(first, second),
        );

        expect(next.characters).toHaveLength(2);

        expect(next.characters[0]?.position.x)
            .toBeCloseTo(102, 12);

        expect(next.characters[1]?.position.x)
            .toBeCloseTo(499, 12);

        expect(next.characters[1]?.position.y)
            .toBe(600);
    });
});

describe("Engine: atmospheric integration", () => {
    it("updates wind using the simulation clock", () => {
        const next = advanceSimulation(createSimulation());

        expect(next.wind).toEqual(
            sampleWind(FIXED_STEP_SECONDS, 0),
        );
    });

    it("changes atmospheric conditions over time", () => {
        const initial = createSimulation();
        const next = advanceSimulation(initial);

        expect(next.wind).not.toEqual(initial.wind);
    });

    it("produces finite wind components", () => {
        const next = advanceSimulation(createSimulation());

        expect(Number.isFinite(next.wind.x)).toBe(true);
        expect(Number.isFinite(next.wind.y)).toBe(true);
    });

    it("maintains deterministic atmospheric integration", () => {
        const initial = createSimulation();

        expect(advanceSimulation(initial))
            .toEqual(advanceSimulation(initial));
    });
});

describe("Engine: terrestrial behavior", () => {
    const species: readonly Species[] = [
        "duck",
        "goose",
        "duckling",
        "human",
        "fantasy",
        "technology",
    ];

    it.each(species)(
        "supports walking for %s",
        (value) => {
            const next = advanceSimulation(
                simulation(character(value, "walking")),
            );

            expect(next.characters[0]?.state)
                .toBe("walking");
        },
    );
});

describe("Engine: aerial behavior restrictions", () => {
    const flyingSpecies: readonly Species[] = [
        "duck",
        "goose",
    ];

    const terrestrialSpecies: readonly Species[] = [
        "duckling",
        "human",
        "fantasy",
        "technology",
    ];

    const aerialStates: readonly BehaviorState[] = [
        "taking-off",
        "flying",
        "landing",
    ];

    for (const species of flyingSpecies) {
        it.each(aerialStates)(
            `allows ${species} in state %s`,
            (state) => {
                const next = advanceSimulation(
                    simulation(character(species, state)),
                );

                expect(next.characters[0]?.state)
                    .toBe(state);
            },
        );
    }

    for (const species of terrestrialSpecies) {
        it.each(aerialStates)(
            `rejects ${species} in state %s`,
            (state) => {
                expect(
                    () => advanceSimulation(
                        simulation(character(species, state)),
                    ),
                ).toThrow("Character state is not allowed");
            },
        );
    }

    it("rejects a mixed snapshot with invalid behavior", () => {
        const initial = simulation(
            character("duck", "flying"),
            character("human", "flying"),
        );

        expect(
            () => advanceSimulation(initial),
        ).toThrow("Character state is not allowed");
    });
});

describe("Engine: state integrity", () => {
    it("does not mutate the input snapshot", () => {
        const initial = simulation(character());
        const original = structuredClone(initial);

        advanceSimulation(initial);

        expect(initial).toEqual(original);
    });

    it("supports frozen input state", () => {
        const entity = character();

        Object.freeze(entity.definition);
        Object.freeze(entity.position);
        Object.freeze(entity.velocity);
        Object.freeze(entity);

        const initial = simulation(entity);

        Object.freeze(initial.characters);
        Object.freeze(initial.wind);
        Object.freeze(initial);

        expect(
            () => advanceSimulation(initial),
        ).not.toThrow();
    });

    it("creates a new snapshot and character collection", () => {
        const initial = simulation(character());
        const next = advanceSimulation(initial);

        expect(next).not.toBe(initial);
        expect(next.characters).not.toBe(initial.characters);
    });

    it("creates new character position objects", () => {
        const initial = simulation(character());
        const next = advanceSimulation(initial);

        expect(next.characters[0])
            .not.toBe(initial.characters[0]);

        expect(next.characters[0]?.position)
            .not.toBe(initial.characters[0]?.position);
    });

    it("preserves input state after rejected behavior", () => {
        const initial = simulation(
            character("duck", "flying"),
            character("human", "flying"),
        );

        const original = structuredClone(initial);

        expect(
            () => advanceSimulation(initial),
        ).toThrow();

        expect(initial).toEqual(original);
    });
});

describe("Engine: continuity and determinism", () => {
    it("produces reproducible simulation results", () => {
        let first = simulation(character());
        let second = simulation(character());

        for (let index = 0; index < 600; index++) {
            first = advanceSimulation(first);
            second = advanceSimulation(second);
        }

        expect(first).toEqual(second);
    });

    it("integrates movement over ten simulated seconds", () => {
        let snapshot = simulation(character());

        for (let index = 0; index < 600; index++) {
            snapshot = advanceSimulation(snapshot);
        }

        expect(snapshot.elapsedSeconds)
            .toBeCloseTo(10, 8);

        expect(snapshot.characters[0]?.position.x)
            .toBeCloseTo(1300, 8);

        expect(snapshot.characters[0]?.position.y)
            .toBeCloseTo(-400, 8);
    });

    it("maintains continuity across 36000 simulation steps", () => {
        let snapshot = simulation(
            character("duck", "flying"),
            character("goose", "flying"),
            character("human", "walking"),
        );

        for (let index = 0; index < 36000; index++) {
            snapshot = advanceSimulation(snapshot);
        }

        expect(snapshot.elapsedSeconds)
            .toBeCloseTo(600, 6);

        expect(snapshot.characters).toHaveLength(3);

        for (const entity of snapshot.characters) {
            expect(entity.position.x)
                .toBeCloseTo(72100, 6);

            expect(entity.position.y)
                .toBeCloseTo(-35800, 6);

            expect(Number.isFinite(entity.position.x))
                .toBe(true);

            expect(Number.isFinite(entity.position.y))
                .toBe(true);
        }

        expect(snapshot.wind).toEqual(
            sampleWind(snapshot.elapsedSeconds, 0),
        );
    });
});
