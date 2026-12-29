export interface Vector2 {
    readonly x: number;
    readonly y: number;
}

export function integratePosition(
    position: Vector2,
    velocity: Vector2,
    deltaSeconds: number
): Vector2 {
    if (
        !Number.isFinite(deltaSeconds) ||
        deltaSeconds < 0
    ) {
        throw new RangeError("Invalid time step");
    }

    return {
        x: position.x + velocity.x * deltaSeconds,
        y: position.y + velocity.y * deltaSeconds
    };
}

export function magnitude(vector: Vector2): number {
    return Math.hypot(vector.x, vector.y);
}

export function clamp(
    value: number,
    minimum: number,
    maximum: number
): number {
    if (minimum > maximum) {
        throw new RangeError("Invalid bounds");
    }

    return Math.min(
        maximum,
        Math.max(minimum, value)
    );
}
