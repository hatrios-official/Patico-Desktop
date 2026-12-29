import { describe, expect, it, vi } from "vitest";

import { canFly } from "@patico/characters";
import { FIXED_STEP_SECONDS } from "@patico/engine";
import { magnitude } from "@patico/physics";

describe("Patico Desktop test infrastructure", () => {
    it("executes assertions", () => {
        expect(20 + 22).toBe(42);
    });

    it("runs in the Node environment", () => {
        expect(process.release.name).toBe("node");
        expect(typeof document).toBe("undefined");
    });

    it("supports asynchronous assertions", async () => {
        await expect(Promise.resolve(42)).resolves.toBe(42);
    });

    it("supports isolated mocks", () => {
        const callback = vi.fn(() => 42);

        expect(callback()).toBe(42);
        expect(callback).toHaveBeenCalledTimes(1);
    });

    it("resolves the characters workspace", () => {
        expect(typeof canFly).toBe("function");
    });

    it("resolves the physics workspace", () => {
        expect(magnitude({ x: 3, y: 4 })).toBe(5);
    });

    it("resolves the engine workspace", () => {
        expect(FIXED_STEP_SECONDS).toBeCloseTo(1 / 60);
    });

    it("uses the expected simulation frequency", () => {
        expect(1 / FIXED_STEP_SECONDS).toBeCloseTo(60);
    });
});
