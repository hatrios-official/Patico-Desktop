import { describe, expect, it } from "vitest";

import {
    canFly,
    canWalk,
    type Species,
} from "@patico/characters";

import {
    isStateAllowed,
    type BehaviorState,
} from "@patico/behavior";

import {
    integratePosition,
    magnitude,
    type Vector2,
} from "@patico/physics";

import {
    createSimulation,
    advanceSimulation,
    FIXED_STEP_SECONDS,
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

const aerialStates: readonly BehaviorState[] = [
    "taking-off",
    "flying",
    "landing",
];

function entity(
    species: Species,
    state: BehaviorState,
    position: Vector2 = { x: 100, y: 200 },
    velocity: Vector2 = { x: 120, y: 0 },
): SimulationCharacter {
    return {
        definition: {
            id: `integration-${species}`,
            collectionId: "integration",
            species,
        },
        position,
        velocity,
        state,
    };
}

function world(
    ...characters: SimulationCharacter[]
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

describe("Integration: character and behavior contracts", () => {
    it.each(speciesList)(
        "integrates terrestrial movement for %s",
        (species) => {
            const character = entity(species, "walking");

            expect(canWalk(character.definition)).toBe(true);

            expect(
                isStateAllowed(
                    character.definition,
                    character.state,
                ),
            ).toBe(true);

            const next = advanceSimulation(world(character));

            expect(next.characters[0]?.position).toEqual(
                integratePosition(
                    character.position,
                    character.velocity,
                    FIXED_STEP_SECONDS,
                ),
            );

            expect(next.characters[0]?.state)
                .toBe("walking");
        },
    );

    it.each(speciesList)(
        "preserves aerial capability consistency for %s",
        (species) => {
            const character = entity(species, "flying");

            const expected =
                species === "duck" || species === "goose";

            expect(canFly(character.definition))
                .toBe(expected);

            expect(
                isStateAllowed(
                    character.definition,
                    "flying",
                ),
            ).toBe(expected);
        },
    );
});

describe("Integration: aerial behavior enforcement", () => {
    for (const species of speciesList) {
        it.each(aerialStates)(
            `enforces ${species} capability in %s`,
            (state) => {
                const character = entity(
                    species,
                    state,
                    { x: 100, y: 200 },
                    { x: 180, y: -60 },
                );

                const expected =
                    species === "duck" || species === "goose";

                const initial = world(character);

                expect(
                    isStateAllowed(
                        character.definition,
                        state,
                    ),
                ).toBe(expected);

                if (expected) {
                    const next = advanceSimulation(initial);

                    expect(next.characters[0]?.position.x)
                        .toBeCloseTo(103, 10);

                    expect(next.characters[0]?.position.y)
                        .toBeCloseTo(199, 10);

                    expect(next.characters[0]?.state)
                        .toBe(state);
                } else {
                    expect(
                        () => advanceSimulation(initial),
                    ).toThrow("Character state is not allowed");
                }
            },
        );
    }
});

describe("Integration: physics and engine consistency", () => {
    const velocities: readonly Vector2[] = [
        { x: 0, y: 0 },
        { x: 120, y: 0 },
        { x: -120, y: 0 },
        { x: 0, y: 60 },
        { x: 0, y: -60 },
        { x: 180, y: -90 },
    ];

    it.each(velocities)(
        "matches direct physics integration for %j",
        (velocity) => {
            const character = entity(
                "duck",
                "flying",
                { x: 100, y: 200 },
                velocity,
            );

            const snapshot = advance(
                world(character),
                600,
            );

            let position = character.position;

            for (let index = 0; index < 600; index++) {
                position = integratePosition(
                    position,
                    velocity,
                    FIXED_STEP_SECONDS,
                );
            }

            expect(snapshot.characters[0]?.position)
                .toEqual(position);

            expect(snapshot.elapsedSeconds)
                .toBeCloseTo(10, 8);

            expect(snapshot.characters[0]?.velocity)
                .toEqual(velocity);
        },
    );

    it("preserves displacement and velocity magnitude", () => {
        const character = entity(
            "goose",
            "flying",
            { x: 0, y: 0 },
            { x: 180, y: -240 },
        );

        const snapshot = advance(world(character), 60);
        const result = snapshot.characters[0];

        expect(result).toBeDefined();

        if (!result) {
            throw new Error("Missing character");
        }

        expect(magnitude(result.position))
            .toBeCloseTo(300, 8);

        expect(magnitude(result.velocity))
            .toBeCloseTo(300, 8);
    });
});

describe("Integration: mixed populations", () => {
    it("updates all six species in the same snapshot", () => {
        const characters = speciesList.map(
            (species, index) => entity(
                species,
                "walking",
                { x: index * 100, y: 900 },
                { x: 120, y: 0 },
            ),
        );

        const snapshot = advance(world(...characters), 60);

        expect(snapshot.characters).toHaveLength(6);

        for (const [index, character] of
            snapshot.characters.entries()) {

            expect(character.position.x)
                .toBeCloseTo(index * 100 + 120, 8);

            expect(character.position.y).toBe(900);

            expect(character.definition.species)
                .toBe(speciesList[index]);
        }
    });

    it("supports simultaneous aerial and terrestrial states", () => {
        const snapshot = advance(
            world(
                entity("duck", "flying"),
                entity("goose", "landing"),
                entity("duckling", "walking"),
                entity("human", "observing"),
                entity("fantasy", "running"),
                entity("technology", "idle"),
            ),
            120,
        );

        expect(snapshot.characters.map(
            (character) => character.state,
        )).toEqual([
            "flying",
            "landing",
            "walking",
            "observing",
            "running",
            "idle",
        ]);
    });

    it("rejects an invalid mixed population atomically", () => {
        const initial = world(
            entity("duck", "flying"),
            entity("goose", "landing"),
            entity("human", "flying"),
        );

        const original = structuredClone(initial);

        expect(
            () => advanceSimulation(initial),
        ).toThrow();

        expect(initial).toEqual(original);
    });

    it("keeps independent simulation worlds isolated", () => {
        const first = world(entity("duck", "flying"));
        const second = world(entity("human", "walking"));

        const originalSecond = structuredClone(second);

        const result = advance(first, 600);

        expect(result.elapsedSeconds)
            .toBeCloseTo(10, 8);

        expect(second).toEqual(originalSecond);
    });

    it("preserves population order and identity", () => {
        const characters = speciesList.map(
            (species) => entity(species, "walking"),
        );

        const snapshot = advance(
            world(...characters),
            600,
        );

        expect(snapshot.characters.map(
            (character) => character.definition.id,
        )).toEqual(characters.map(
            (character) => character.definition.id,
        ));
    });

    it("maintains deterministic mixed-population updates", () => {
        const initial = world(
            entity("duck", "flying"),
            entity("goose", "flying"),
            entity("human", "walking"),
            entity("technology", "running"),
        );

        expect(advance(initial, 3600))
            .toEqual(advance(initial, 3600));
    });

    it("maintains terrestrial height with horizontal velocity", () => {
        const terrestrial: readonly Species[] = [
            "duckling",
            "human",
            "fantasy",
            "technology",
        ];

        const characters = terrestrial.map(
            (species) => entity(
                species,
                "walking",
                { x: 0, y: 900 },
                { x: 120, y: 0 },
            ),
        );

        const snapshot = advance(
            world(...characters),
            3600,
        );

        for (const character of snapshot.characters) {
            expect(character.position.y).toBe(900);

            expect(character.position.x)
                .toBeCloseTo(7200, 6);
        }
    });
});

describe("Integration: sustained simulation", () => {
    it("integrates twelve characters across 36000 steps", () => {
        const characters: SimulationCharacter[] = [];

        for (let index = 0; index < 12; index++) {
            const species = speciesList[
                index % speciesList.length
            ];

            if (!species) {
                throw new Error("Missing species");
            }

            const character = entity(
                species,
                "walking",
                { x: index * 100, y: 900 },
                { x: 120, y: 0 },
            );

            characters.push({
                ...character,
                definition: {
                    ...character.definition,
                    id: `sustained-${index}`,
                },
            });
        }

        const initial = world(...characters);

        const snapshot = advance(initial, 36000);

        expect(snapshot.elapsedSeconds)
            .toBeCloseTo(600, 6);

        expect(snapshot.characters).toHaveLength(12);

        for (const [index, character] of
            snapshot.characters.entries()) {

            expect(character.position.x)
                .toBeCloseTo(index * 100 + 72000, 6);

            expect(character.position.y).toBe(900);

            expect(character.definition.id)
                .toBe(`sustained-${index}`);

            expect(Number.isFinite(character.position.x))
                .toBe(true);

            expect(Number.isFinite(character.position.y))
                .toBe(true);
        }

        expect(initial.elapsedSeconds).toBe(0);

        expect(initial.characters[0]?.position.x)
            .toBe(0);
    });
});
