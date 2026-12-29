import { describe, expect, it } from "vitest";

import {
    canFly,
    type Species,
} from "@patico/characters";

import {
    isStateAllowed,
    type BehaviorState,
} from "@patico/behavior";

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
    type SimulationCharacter,
    type SimulationSnapshot,
} from "@patico/engine";

const speciesList: readonly Species[] = [
    "duck",
    "goose",
    "duckling",
    "human",
    "fantasy",
    "technology",
];

const populations = [1, 6, 12, 27, 54, 108];

function population(
    count: number,
): SimulationCharacter[] {
    return Array.from(
        { length: count },
        (_, index): SimulationCharacter => {
            const species = speciesList[
                index % speciesList.length
            ];

            if (!species) {
                throw new Error("Missing species");
            }

            const aerial =
                species === "duck" ||
                species === "goose";

            const direction = index % 2 === 0
                ? 1
                : -1;

            return {
                definition: {
                    id: `concurrent-${index}`,
                    collectionId: "integration",
                    species,
                },
                position: {
                    x: index * 40,
                    y: aerial ? 300 : 650,
                },
                velocity: {
                    x: direction * (
                        aerial ? 240 : 120
                    ),
                    y: aerial
                        ? direction * 30
                        : 0,
                },
                state: aerial
                    ? "flying"
                    : "walking",
            };
        },
    );
}

function world(
    characters: readonly SimulationCharacter[],
): SimulationSnapshot {
    return {
        ...createSimulation(),
        characters,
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

function verifyPopulation(
    initial: SimulationSnapshot,
    result: SimulationSnapshot,
    seconds: number,
): void {
    expect(result.characters).toHaveLength(
        initial.characters.length,
    );

    expect(result.elapsedSeconds).toBeCloseTo(
        initial.elapsedSeconds + seconds,
        6,
    );

    for (const [index, character] of
        result.characters.entries()) {

        const original = initial.characters[index];

        if (!original) {
            throw new Error("Missing original");
        }

        expect(character.definition).toEqual(
            original.definition,
        );

        expect(character.state).toBe(
            original.state,
        );

        expect(character.velocity).toEqual(
            original.velocity,
        );

        expect(character.position.x).toBeCloseTo(
            original.position.x +
                original.velocity.x * seconds,
            6,
        );

        expect(character.position.y).toBeCloseTo(
            original.position.y +
                original.velocity.y * seconds,
            6,
        );

        expect(Number.isFinite(
            character.position.x,
        )).toBe(true);

        expect(Number.isFinite(
            character.position.y,
        )).toBe(true);

        expect(isStateAllowed(
            character.definition,
            character.state,
        )).toBe(true);

        if (!canFly(character.definition)) {
            expect(character.position.y).toBe(
                original.position.y,
            );
        }
    }
}

describe("Integration: population scaling", () => {
    it.each(populations)(
        "integrates %i simultaneous characters",
        (count) => {
            const initial = world(
                population(count),
            );

            const original = structuredClone(initial);

            const result = advance(
                initial,
                3600,
            );

            verifyPopulation(
                initial,
                result,
                60,
            );

            expect(initial).toEqual(original);
        },
    );
});

describe("Integration: character identity", () => {
    it.each(populations)(
        "preserves unique identities for %i characters",
        (count) => {
            const initial = world(
                population(count),
            );

            const result = advance(initial, 60);

            const identities = result.characters.map(
                (character) => character.definition.id,
            );

            expect(new Set(identities).size)
                .toBe(count);

            expect(identities).toEqual(
                initial.characters.map(
                    (character) => character.definition.id,
                ),
            );
        },
    );
});

describe("Integration: independent movement", () => {
    it.each([6, 12, 27, 54])(
        "matches isolated movement for %i characters",
        (count) => {
            const initial = world(
                population(count),
            );

            const combined = advance(
                initial,
                600,
            );

            for (const [index, character] of
                initial.characters.entries()) {

                const isolated = advance(
                    world([character]),
                    600,
                );

                expect(combined.characters[index])
                    .toEqual(isolated.characters[0]);
            }
        },
    );

    it("preserves opposing movement directions", () => {
        const initial = world(population(12));
        const result = advance(initial, 60);

        for (const [index, character] of
            result.characters.entries()) {

            const original = initial.characters[index];

            if (!original) {
                throw new Error("Missing original");
            }

            const displacement =
                character.position.x -
                original.position.x;

            expect(Math.sign(displacement)).toBe(
                Math.sign(original.velocity.x),
            );
        }
    });

    it("keeps stationary characters independent", () => {
        const characters = population(12).map(
            (character, index): SimulationCharacter =>
                index === 0
                    ? {
                        ...character,
                        state: "idle",
                        velocity: { x: 0, y: 0 },
                    }
                    : character,
        );

        const initial = world(characters);
        const result = advance(initial, 600);

        expect(result.characters[0])
            .toEqual(initial.characters[0]);

        expect(result.characters[1]?.position)
            .not.toEqual(
                initial.characters[1]?.position,
            );
    });
});

describe("Integration: population order", () => {
    it.each([6, 27, 108])(
        "preserves results after reordering %i characters",
        (count) => {
            const characters = population(count);

            const first = advance(
                world(characters),
                600,
            );

            const second = advance(
                world([...characters].reverse()),
                600,
            );

            const byIdentity = new Map(
                second.characters.map(
                    (character) => [
                        character.definition.id,
                        character,
                    ],
                ),
            );

            for (const character of first.characters) {
                expect(
                    byIdentity.get(
                        character.definition.id,
                    ),
                ).toEqual(character);
            }

            expect(first.wind).toEqual(second.wind);
        },
    );
});

describe("Integration: population isolation", () => {
    it.each([6, 27, 108])(
        "isolates separate worlds with %i characters",
        (count) => {
            const first = world(population(count));
            const second = world(population(count));

            const original = structuredClone(second);

            const result = advance(first, 600);

            expect(second).toEqual(original);

            expect(result.elapsedSeconds)
                .toBeCloseTo(10, 8);

            expect(second.elapsedSeconds).toBe(0);
        },
    );

    it("supports an empty independent world", () => {
        const empty = createSimulation();
        const populated = world(population(27));

        const result = advance(empty, 600);

        expect(result.characters).toHaveLength(0);
        expect(populated.characters).toHaveLength(27);
        expect(populated.elapsedSeconds).toBe(0);
    });
});

describe("Integration: invalid population rejection", () => {
    it.each([0, 13, 26])(
        "rejects invalid aerial state at index %i",
        (invalidIndex) => {
            const characters = population(27).map(
                (character, index): SimulationCharacter =>
                    index === invalidIndex
                        ? {
                            ...character,
                            definition: {
                                ...character.definition,
                                species: "human",
                            },
                            state: "flying",
                        }
                        : character,
            );

            const initial = world(characters);
            const original = structuredClone(initial);

            expect(
                () => advanceSimulation(initial),
            ).toThrow("Character state is not allowed");

            expect(initial).toEqual(original);
        },
    );

    it.each([
        "taking-off",
        "flying",
        "landing",
    ] satisfies BehaviorState[])(
        "rejects unauthorized state %s in a mixed world",
        (state) => {
            const characters = population(27).map(
                (character, index): SimulationCharacter =>
                    index === 2
                        ? {
                            ...character,
                            state,
                        }
                        : character,
            );

            const initial = world(characters);

            expect(
                () => advanceSimulation(initial),
            ).toThrow("Character state is not allowed");
        },
    );
});

describe("Integration: synchronized visual states", () => {
    it.each([6, 12, 27, 108])(
        "evaluates animation and local wind for %i characters",
        (count) => {
            const result = advance(
                world(population(count)),
                600,
            );

            const rates = [16, 20, 24];

            for (const [index, character] of
                result.characters.entries()) {

                const sequence: AnimationSequence = {
                    id: character.definition.id,
                    frameCount: 8,
                    framesPerSecond:
                        rates[index % rates.length] ?? 20,
                    loop: true,
                };

                const frame = frameAt(
                    sequence,
                    result.elapsedSeconds,
                );

                const wind = sampleWind(
                    result.elapsedSeconds,
                    character.position.x,
                );

                expect(Number.isInteger(frame))
                    .toBe(true);

                expect(frame).toBeGreaterThanOrEqual(0);
                expect(frame).toBeLessThan(8);

                expect(Math.abs(wind.x))
                    .toBeLessThanOrEqual(36 + 1e-9);

                expect(Math.abs(wind.y))
                    .toBeLessThanOrEqual(5 + 1e-9);
            }
        },
    );
});

describe("Integration: deterministic populations", () => {
    it.each([6, 27, 108])(
        "reproduces identical results for %i characters",
        (count) => {
            const initial = world(population(count));

            expect(advance(initial, 600))
                .toEqual(advance(initial, 600));
        },
    );
});

describe("Integration: sustained population simulation", () => {
    it("integrates 27 characters over 36000 steps", () => {
        const initial = world(population(27));

        const original = structuredClone(initial);

        const result = advance(
            initial,
            36000,
        );

        verifyPopulation(
            initial,
            result,
            600,
        );

        expect(result.wind).toEqual(
            sampleWind(
                result.elapsedSeconds,
                0,
            ),
        );

        expect(initial).toEqual(original);
    });
});
