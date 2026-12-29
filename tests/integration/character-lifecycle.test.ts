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
    containsPoint,
    type Rectangle,
} from "@patico/platform";

import {
    type Vector2,
} from "@patico/physics";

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

const aerialSpecies: readonly Species[] = [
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

const desktop: Rectangle = {
    x: 0,
    y: 0,
    width: 1280,
    height: 720,
};

const ground = 650;

function entity(
    species: Species,
    state: BehaviorState,
    position: Vector2 = { x: 100, y: ground },
    velocity: Vector2 = { x: 0, y: 0 },
): SimulationCharacter {
    return {
        definition: {
            id: `lifecycle-${species}`,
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

function firstCharacter(
    snapshot: SimulationSnapshot,
): SimulationCharacter {
    const character = snapshot.characters[0];

    if (!character) {
        throw new Error("Missing character");
    }

    return character;
}

// External state assignment for integration testing only.
// This is not an autonomous behavior controller.
function assignState(
    snapshot: SimulationSnapshot,
    state: BehaviorState,
    velocity: Vector2,
): SimulationSnapshot {
    const character = firstCharacter(snapshot);

    return {
        ...snapshot,
        characters: [
            {
                ...character,
                state,
                velocity,
            },
            ...snapshot.characters.slice(1),
        ],
    };
}

interface Phase {
    readonly state: BehaviorState;
    readonly velocity: Vector2;
    readonly steps: number;
}

const terrestrialPhases: readonly Phase[] = [
    {
        state: "entering",
        velocity: { x: 120, y: 0 },
        steps: 60,
    },
    {
        state: "walking",
        velocity: { x: 120, y: 0 },
        steps: 120,
    },
    {
        state: "running",
        velocity: { x: 240, y: 0 },
        steps: 60,
    },
    {
        state: "observing",
        velocity: { x: 0, y: 0 },
        steps: 60,
    },
    {
        state: "reacting",
        velocity: { x: -120, y: 0 },
        steps: 30,
    },
    {
        state: "idle",
        velocity: { x: 0, y: 0 },
        steps: 60,
    },
    {
        state: "leaving",
        velocity: { x: 240, y: 0 },
        steps: 240,
    },
];

function runTerrestrialLifecycle(
    species: Species,
): SimulationSnapshot {
    let snapshot = world(
        entity(
            species,
            "entering",
            { x: -24, y: ground },
        ),
    );

    for (const phase of terrestrialPhases) {
        const before = firstCharacter(snapshot);

        expect(
            isStateAllowed(
                before.definition,
                phase.state,
            ),
        ).toBe(true);

        const configured = assignState(
            snapshot,
            phase.state,
            phase.velocity,
        );

        expect(firstCharacter(configured).position)
            .toEqual(before.position);

        snapshot = advance(
            configured,
            phase.steps,
        );

        const after = firstCharacter(snapshot);

        expect(after.state).toBe(phase.state);
        expect(after.position.y).toBe(ground);

        expect(after.position.x).toBeCloseTo(
            before.position.x +
                phase.velocity.x * phase.steps / 60,
            8,
        );

        expect(after.definition).toEqual(
            before.definition,
        );
    }

    return snapshot;
}

describe("Integration: terrestrial lifecycle", () => {
    it.each(speciesList)(
        "preserves lifecycle continuity for %s",
        (species) => {
            const result = runTerrestrialLifecycle(
                species,
            );

            const character = firstCharacter(result);

            expect(character.state).toBe("leaving");

            expect(character.position.x)
                .toBeCloseTo(1476, 8);

            expect(character.position.y).toBe(ground);

            expect(result.elapsedSeconds)
                .toBeCloseTo(10.5, 8);

            expect(containsPoint(
                desktop,
                character.position.x,
                character.position.y,
            )).toBe(false);
        },
    );
});

describe("Integration: authorized aerial lifecycle", () => {
    it.each(aerialSpecies)(
        "preserves takeoff, flight and landing for %s",
        (species) => {
            let snapshot = world(
                entity(species, "idle"),
            );

            expect(canFly(
                firstCharacter(snapshot).definition,
            )).toBe(true);

            snapshot = advance(
                assignState(
                    snapshot,
                    "taking-off",
                    { x: 120, y: -120 },
                ),
                60,
            );

            expect(firstCharacter(snapshot).position.y)
                .toBeCloseTo(530, 8);

            snapshot = advance(
                assignState(
                    snapshot,
                    "flying",
                    { x: 240, y: 0 },
                ),
                120,
            );

            expect(firstCharacter(snapshot).position.y)
                .toBeCloseTo(530, 8);

            snapshot = advance(
                assignState(
                    snapshot,
                    "landing",
                    { x: 120, y: 120 },
                ),
                60,
            );

            expect(firstCharacter(snapshot).position.y)
                .toBeCloseTo(ground, 8);

            snapshot = advance(
                assignState(
                    snapshot,
                    "walking",
                    { x: 120, y: 0 },
                ),
                60,
            );

            const character = firstCharacter(snapshot);

            expect(character.state).toBe("walking");

            expect(character.position.x)
                .toBeCloseTo(940, 8);

            expect(character.position.y)
                .toBeCloseTo(ground, 8);

            expect(snapshot.elapsedSeconds)
                .toBeCloseTo(5, 8);
        },
    );
});

describe("Integration: restricted aerial states", () => {
    for (const species of terrestrialSpecies) {
        it.each(aerialStates)(
            `rejects ${species} in %s`,
            (state) => {
                const initial = world(
                    entity(species, "walking"),
                );

                const original = structuredClone(initial);

                const invalid = assignState(
                    initial,
                    state,
                    { x: 120, y: -120 },
                );

                expect(isStateAllowed(
                    firstCharacter(invalid).definition,
                    state,
                )).toBe(false);

                expect(
                    () => advanceSimulation(invalid),
                ).toThrow("Character state is not allowed");

                expect(initial).toEqual(original);
            },
        );
    }
});

describe("Integration: screen edge crossings", () => {
    it.each(speciesList)(
        "crosses left to right for %s",
        (species) => {
            let snapshot = world(
                entity(
                    species,
                    "entering",
                    { x: -24, y: ground },
                    { x: 120, y: 0 },
                ),
            );

            expect(containsPoint(
                desktop, -24, ground,
            )).toBe(false);

            snapshot = advance(snapshot, 60);

            const entered = firstCharacter(snapshot);

            expect(entered.position.x)
                .toBeCloseTo(96, 8);

            expect(containsPoint(
                desktop,
                entered.position.x,
                entered.position.y,
            )).toBe(true);

            snapshot = advance(
                assignState(
                    snapshot,
                    "leaving",
                    { x: 240, y: 0 },
                ),
                300,
            );

            const departed = firstCharacter(snapshot);

            expect(departed.position.x)
                .toBeCloseTo(1296, 8);

            expect(containsPoint(
                desktop,
                departed.position.x,
                departed.position.y,
            )).toBe(false);

            expect(departed.position.y).toBe(ground);
        },
    );

    it.each(speciesList)(
        "crosses right to left for %s",
        (species) => {
            let snapshot = world(
                entity(
                    species,
                    "entering",
                    { x: 1304, y: ground },
                    { x: -120, y: 0 },
                ),
            );

            expect(containsPoint(
                desktop, 1304, ground,
            )).toBe(false);

            snapshot = advance(snapshot, 60);

            const entered = firstCharacter(snapshot);

            expect(entered.position.x)
                .toBeCloseTo(1184, 8);

            expect(containsPoint(
                desktop,
                entered.position.x,
                entered.position.y,
            )).toBe(true);

            snapshot = advance(
                assignState(
                    snapshot,
                    "leaving",
                    { x: -240, y: 0 },
                ),
                300,
            );

            const departed = firstCharacter(snapshot);

            expect(departed.position.x)
                .toBeCloseTo(-16, 8);

            expect(containsPoint(
                desktop,
                departed.position.x,
                departed.position.y,
            )).toBe(false);

            expect(departed.position.y).toBe(ground);
        },
    );
});

describe("Integration: lifecycle animation continuity", () => {
    it.each(speciesList)(
        "keeps valid animation frames for %s",
        (species) => {
            const sequence: AnimationSequence = {
                id: `${species}-walking`,
                frameCount: 8,
                framesPerSecond: 20,
                loop: true,
            };

            let snapshot = world(
                entity(species, "entering"),
            );

            const visited = new Set<number>();

            for (const phase of terrestrialPhases) {
                snapshot = assignState(
                    snapshot,
                    phase.state,
                    phase.velocity,
                );

                for (
                    let index = 0;
                    index < phase.steps;
                    index++
                ) {
                    snapshot = advanceSimulation(snapshot);

                    const frame = frameAt(
                        sequence,
                        snapshot.elapsedSeconds,
                    );

                    expect(Number.isInteger(frame))
                        .toBe(true);

                    expect(frame).toBeGreaterThanOrEqual(0);
                    expect(frame).toBeLessThan(8);

                    visited.add(frame);
                }
            }

            expect(visited.size).toBe(8);

            expect(snapshot.elapsedSeconds)
                .toBeCloseTo(10.5, 8);
        },
    );
});

describe("Integration: lifecycle integrity", () => {
    it("preserves the original snapshot", () => {
        const initial = world(
            entity("human", "idle"),
        );

        const original = structuredClone(initial);

        advance(
            assignState(
                initial,
                "walking",
                { x: 120, y: 0 },
            ),
            600,
        );

        expect(initial).toEqual(original);
    });

    it("reproduces identical supplied lifecycles", () => {
        for (const species of speciesList) {
            expect(runTerrestrialLifecycle(species))
                .toEqual(runTerrestrialLifecycle(species));
        }
    });

    it("preserves unrelated character identity", () => {
        const initial = world(
            entity("duck", "idle"),
            entity("human", "observing"),
        );

        const next = advance(
            assignState(
                initial,
                "flying",
                { x: 240, y: -60 },
            ),
            120,
        );

        expect(next.characters).toHaveLength(2);

        expect(next.characters[1])
            .toEqual(initial.characters[1]);

        expect(firstCharacter(next).definition)
            .toEqual(firstCharacter(initial).definition);
    });

    it("does not remove characters without a lifecycle manager", () => {
        const initial = world(
            entity(
                "human",
                "leaving",
                { x: 1270, y: ground },
                { x: 240, y: 0 },
            ),
        );

        const next = advance(initial, 600);

        expect(next.characters).toHaveLength(1);

        expect(firstCharacter(next).position.x)
            .toBeCloseTo(3670, 8);

        expect(containsPoint(
            desktop,
            firstCharacter(next).position.x,
            ground,
        )).toBe(false);
    });
});
