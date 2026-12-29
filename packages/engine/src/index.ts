import {
    integratePosition,
    type Vector2
} from "@patico/physics";

import {
    sampleWind,
    type WindSample
} from "@patico/atmosphere";

import {
    type CharacterDefinition
} from "@patico/characters";

import {
    isStateAllowed,
    type BehaviorState
} from "@patico/behavior";

export const FIXED_STEP_SECONDS = 1 / 60;

export interface SimulationCharacter {
    readonly definition: CharacterDefinition;
    readonly position: Vector2;
    readonly velocity: Vector2;
    readonly state: BehaviorState;
}

export interface SimulationSnapshot {
    readonly elapsedSeconds: number;
    readonly wind: WindSample;
    readonly characters:
        readonly SimulationCharacter[];
}

export function createSimulation():
    SimulationSnapshot {
    return {
        elapsedSeconds: 0,
        wind: sampleWind(0, 0),
        characters: []
    };
}

export function advanceSimulation(
    snapshot: SimulationSnapshot
): SimulationSnapshot {
    const elapsedSeconds =
        snapshot.elapsedSeconds +
        FIXED_STEP_SECONDS;

    const wind = sampleWind(
        elapsedSeconds,
        0
    );

    const characters = snapshot.characters.map(
        (character): SimulationCharacter => {
            if (
                !isStateAllowed(
                    character.definition,
                    character.state
                )
            ) {
                throw new Error(
                    "Character state is not allowed"
                );
            }

            return {
                ...character,
                position: integratePosition(
                    character.position,
                    character.velocity,
                    FIXED_STEP_SECONDS
                )
            };
        }
    );

    return {
        elapsedSeconds,
        wind,
        characters
    };
}
