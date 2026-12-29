export type Species =
    | "duck"
    | "goose"
    | "duckling"
    | "human"
    | "fantasy"
    | "technology";

export interface CharacterDefinition {
    readonly id: string;
    readonly collectionId: string;
    readonly species: Species;
}

export function canFly(
    character: CharacterDefinition
): boolean {
    return (
        character.species === "duck" ||
        character.species === "goose"
    );
}

export function canWalk(
    character: CharacterDefinition
): boolean {
    return character.id.length > 0;
}
