import {
    canFly,
    type CharacterDefinition
} from "@patico/characters";

export type BehaviorState =
    | "entering"
    | "idle"
    | "walking"
    | "running"
    | "observing"
    | "reacting"
    | "taking-off"
    | "flying"
    | "landing"
    | "leaving";

export function isStateAllowed(
    character: CharacterDefinition,
    state: BehaviorState
): boolean {
    switch (state) {
        case "taking-off":
        case "flying":
        case "landing":
            return canFly(character);

        default:
            return true;
    }
}
