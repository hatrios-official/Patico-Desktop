import { describe, expect, it } from "vitest";

import { isStateAllowed } from "@patico/behavior";
import { canFly } from "@patico/characters";

import type { BehaviorState } from "@patico/behavior";

import type {
    CharacterDefinition,
    Species,
} from "@patico/characters";

const speciesList: readonly Species[] = [
    "duck",
    "goose",
    "duckling",
    "human",
    "fantasy",
    "technology",
];

const groundStates: readonly BehaviorState[] = [
    "entering",
    "idle",
    "walking",
    "running",
    "observing",
    "reacting",
    "leaving",
];

const aerialStates: readonly BehaviorState[] = [
    "taking-off",
    "flying",
    "landing",
];

const allStates: readonly BehaviorState[] = [
    ...groundStates,
    ...aerialStates,
];

function createCharacter(
    species: Species,
): CharacterDefinition {
    return {
        id: `test-${species}`,
        collectionId: "test-collection",
        species,
    };
}

const groundCases = speciesList.flatMap(
    (species) => groundStates.map(
        (state) => ({
            species,
            state,
        }),
    ),
);

const aerialCases = speciesList.flatMap(
    (species) => aerialStates.map(
        (state) => ({
            species,
            state,
            allowed:
                species === "duck" ||
                species === "goose",
        }),
    ),
);

describe("Behavior: terrestrial states", () => {
    it.each(groundCases)(
        "allows $species to enter $state",
        ({ species, state }) => {
            expect(
                isStateAllowed(
                    createCharacter(species),
                    state,
                ),
            ).toBe(true);
        },
    );
});

describe("Behavior: aerial restrictions", () => {
    it.each(aerialCases)(
        "evaluates $species / $state as $allowed",
        ({ species, state, allowed }) => {
            expect(
                isStateAllowed(
                    createCharacter(species),
                    state,
                ),
            ).toBe(allowed);
        },
    );
});

describe("Behavior: species consistency", () => {
    it.each(speciesList)(
        "matches flight capabilities for %s",
        (species) => {
            const character = createCharacter(species);

            for (const state of aerialStates) {
                expect(
                    isStateAllowed(character, state),
                ).toBe(canFly(character));
            }
        },
    );

    it("does not allow terrestrial species to fly", () => {
        const terrestrialSpecies: readonly Species[] = [
            "duckling",
            "human",
            "fantasy",
            "technology",
        ];

        for (const species of terrestrialSpecies) {
            const character = createCharacter(species);

            for (const state of aerialStates) {
                expect(
                    isStateAllowed(character, state),
                ).toBe(false);
            }
        }
    });

    it("allows ducks and geese to use all states", () => {
        const flyingSpecies: readonly Species[] = [
            "duck",
            "goose",
        ];

        for (const species of flyingSpecies) {
            const character = createCharacter(species);

            for (const state of allStates) {
                expect(
                    isStateAllowed(character, state),
                ).toBe(true);
            }
        }
    });
});

describe("Behavior: lifecycle permissions", () => {
    it("permits terrestrial lifecycle states", () => {
        const character = createCharacter("human");

        const lifecycle: readonly BehaviorState[] = [
            "entering",
            "walking",
            "observing",
            "idle",
            "reacting",
            "running",
            "leaving",
        ];

        for (const state of lifecycle) {
            expect(
                isStateAllowed(character, state),
            ).toBe(true);
        }
    });

    it("permits aerial lifecycle states for ducks", () => {
        const character = createCharacter("duck");

        const lifecycle: readonly BehaviorState[] = [
            "entering",
            "walking",
            "taking-off",
            "flying",
            "landing",
            "observing",
            "leaving",
        ];

        for (const state of lifecycle) {
            expect(
                isStateAllowed(character, state),
            ).toBe(true);
        }
    });

    it("permits aerial lifecycle states for geese", () => {
        const character = createCharacter("goose");

        const lifecycle: readonly BehaviorState[] = [
            "entering",
            "taking-off",
            "flying",
            "landing",
            "walking",
            "leaving",
        ];

        for (const state of lifecycle) {
            expect(
                isStateAllowed(character, state),
            ).toBe(true);
        }
    });
});

describe("Behavior: deterministic evaluation", () => {
    it("does not mutate character definitions", () => {
        const character = Object.freeze(
            createCharacter("duck"),
        );

        const original = { ...character };

        for (const state of allStates) {
            isStateAllowed(character, state);
        }

        expect(character).toEqual(original);
    });

    it("does not depend on character identity", () => {
        const first = createCharacter("human");

        const second: CharacterDefinition = {
            ...first,
            id: "another-character",
        };

        for (const state of allStates) {
            expect(
                isStateAllowed(first, state),
            ).toBe(
                isStateAllowed(second, state),
            );
        }
    });

    it("does not depend on collection identity", () => {
        const first = createCharacter("duck");

        const second: CharacterDefinition = {
            ...first,
            collectionId: "another-collection",
        };

        for (const state of allStates) {
            expect(
                isStateAllowed(first, state),
            ).toBe(
                isStateAllowed(second, state),
            );
        }
    });

    it("preserves deterministic results across 36000 evaluations", () => {
        let evaluations = 0;

        for (let index = 0; index < 600; index++) {
            for (const species of speciesList) {
                const character = createCharacter(species);

                for (const state of allStates) {
                    const aerial = aerialStates.includes(state);

                    const expected =
                        !aerial ||
                        species === "duck" ||
                        species === "goose";

                    expect(
                        isStateAllowed(character, state),
                    ).toBe(expected);

                    evaluations++;
                }
            }
        }

        expect(evaluations).toBe(36000);
    });
});
