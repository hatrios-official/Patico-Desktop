import { describe, expect, it } from "vitest";

import {
    canFly,
    canWalk,
} from "@patico/characters";

import type {
    CharacterDefinition,
    Species,
} from "@patico/characters";

function character(
    species: Species,
    id = "unit-character",
    collectionId = "unit-collection",
): CharacterDefinition {
    return {
        id,
        collectionId,
        species,
    };
}

const speciesList: readonly Species[] = [
    "duck",
    "goose",
    "duckling",
    "human",
    "fantasy",
    "technology",
];

describe("Characters: flight capabilities", () => {
    it.each([
        "duck",
        "goose",
    ] as const)("allows flight for %s", (species) => {
        expect(canFly(character(species))).toBe(true);
    });

    it.each([
        "duckling",
        "human",
        "fantasy",
        "technology",
    ] as const)("rejects flight for %s", (species) => {
        expect(canFly(character(species))).toBe(false);
    });

    it("does not grant flight through character identity", () => {
        expect(
            canFly(character("human", "flying-duck")),
        ).toBe(false);
    });

    it("does not grant flight through collection identity", () => {
        expect(
            canFly(character("fantasy", "dragon", "natural")),
        ).toBe(false);
    });

    it("preserves flight capability across collections", () => {
        expect(
            canFly(character("duck", "duck-a", "classic")),
        ).toBe(true);

        expect(
            canFly(character("duck", "duck-b", "space")),
        ).toBe(true);
    });

    it("allows exactly two of the six defined species to fly", () => {
        const flying = speciesList.filter(
            (species) => canFly(character(species)),
        );

        expect(flying).toEqual(["duck", "goose"]);
    });
});

describe("Characters: walking capabilities", () => {
    it.each(speciesList)(
        "allows walking for %s",
        (species) => {
            expect(canWalk(character(species))).toBe(true);
        },
    );

    it.each(speciesList)(
        "rejects empty character identity for %s",
        (species) => {
            expect(
                canWalk(character(species, "")),
            ).toBe(false);
        },
    );

    it("does not depend on collection identity", () => {
        expect(
            canWalk(character("human", "human-a", "urban")),
        ).toBe(true);

        expect(
            canWalk(character("human", "human-b", "medieval")),
        ).toBe(true);
    });
});

describe("Characters: capability isolation", () => {
    it("supports walking and flight for adult ducks", () => {
        const duck = character("duck");

        expect(canWalk(duck)).toBe(true);
        expect(canFly(duck)).toBe(true);
    });

    it("supports walking and flight for geese", () => {
        const goose = character("goose");

        expect(canWalk(goose)).toBe(true);
        expect(canFly(goose)).toBe(true);
    });

    it("keeps terrestrial characters on walking capabilities", () => {
        const terrestrial = speciesList.filter(
            (species) => species !== "duck" && species !== "goose",
        );

        for (const species of terrestrial) {
            const definition = character(species);

            expect(canWalk(definition)).toBe(true);
            expect(canFly(definition)).toBe(false);
        }
    });

    it("does not mutate character definitions", () => {
        const definition = Object.freeze(
            character("duck"),
        );

        const original = { ...definition };

        canFly(definition);
        canWalk(definition);

        expect(definition).toEqual(original);
    });

    it("returns deterministic capabilities", () => {
        for (const species of speciesList) {
            const definition = character(species);

            const flight = canFly(definition);
            const walking = canWalk(definition);

            for (let index = 0; index < 100; index++) {
                expect(canFly(definition)).toBe(flight);
                expect(canWalk(definition)).toBe(walking);
            }
        }
    });
});
