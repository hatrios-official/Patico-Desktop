export interface AnimationSequence {
    readonly id: string;
    readonly frameCount: number;
    readonly framesPerSecond: number;
    readonly loop: boolean;
}

export function frameAt(
    sequence: AnimationSequence,
    elapsedSeconds: number
): number {
    if (
        !Number.isInteger(sequence.frameCount) ||
        sequence.frameCount < 1 ||
        !Number.isFinite(sequence.framesPerSecond) ||
        sequence.framesPerSecond <= 0 ||
        !Number.isFinite(elapsedSeconds)
    ) {
        throw new RangeError("Invalid animation parameters");
    }

    const frame = Math.floor(
        Math.max(0, elapsedSeconds) *
        sequence.framesPerSecond
    );

    return sequence.loop
        ? frame % sequence.frameCount
        : Math.min(frame, sequence.frameCount - 1);
}
