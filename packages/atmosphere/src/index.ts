export interface WindSample {
    readonly x: number;
    readonly y: number;
}

export function sampleWind(
    elapsedSeconds: number,
    horizontalPosition: number
): WindSample {
    if (
        !Number.isFinite(elapsedSeconds) ||
        !Number.isFinite(horizontalPosition)
    ) {
        throw new RangeError("Invalid wind coordinates");
    }

    const phase =
        elapsedSeconds * 0.7 +
        horizontalPosition * 0.004;

    return {
        x:
            Math.sin(phase) * 24 +
            Math.sin(phase * 0.37) * 12,
        y:
            Math.cos(phase * 0.53) * 5
    };
}
