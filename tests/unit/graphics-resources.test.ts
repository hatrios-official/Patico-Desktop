import {
    describe,
    expect,
    it
} from "vitest";

import type { Application } from "pixi.js";

import {
    createGraphicsConfiguration,
    deriveGraphicsDeviceBudget
} from "@patico/renderer";

import {
    requireGraphicsResources
} from "../../packages/renderer/src/graphics-resources";

import type {
    GraphicsResources
} from "../../packages/renderer/src/graphics-resources";

function createDeviceBudget(
    maxTextureSize = 8192
) {
    return deriveGraphicsDeviceBudget({
        maxTextureSize,
        maxRenderbufferSize: 8192,
        maxViewportWidth: 8192,
        maxViewportHeight: 8192
    });
}

describe("Graphics resource invariant", () => {
    it("rejects unavailable operational resources", () => {
        expect(() => {
            requireGraphicsResources(null);
        }).toThrow("Graphics resources unavailable");
    });

    it("returns the complete resource bundle", () => {
        const application = {} as Application;

        const configuration = Object.freeze(
            createGraphicsConfiguration()
        );

        const deviceBudget = createDeviceBudget();

        const resources: GraphicsResources =
            Object.freeze({
                application,
                configuration,
                deviceBudget
            });

        const result = requireGraphicsResources(
            resources
        );

        expect(result).toBe(resources);
        expect(result.application).toBe(application);
        expect(result.configuration).toBe(configuration);
        expect(result.deviceBudget).toBe(deviceBudget);
    });

    it("does not mutate the resource bundle", () => {
        const resources: GraphicsResources =
            Object.freeze({
                application: {} as Application,
                configuration: Object.freeze(
                    createGraphicsConfiguration()
                ),
                deviceBudget: createDeviceBudget()
            });

        expect(
            requireGraphicsResources(resources)
        ).toBe(resources);

        expect(
            Object.isFrozen(resources)
        ).toBe(true);

        expect(
            Object.isFrozen(resources.configuration)
        ).toBe(true);

        expect(
            Object.isFrozen(resources.deviceBudget)
        ).toBe(true);
    });

    it("preserves independent resource identities", () => {
        const first: GraphicsResources = {
            application: {} as Application,
            configuration: createGraphicsConfiguration(),
            deviceBudget: createDeviceBudget()
        };

        const second: GraphicsResources = {
            application: {} as Application,
            configuration: createGraphicsConfiguration(),
            deviceBudget: createDeviceBudget()
        };

        expect(
            requireGraphicsResources(first)
        ).toBe(first);

        expect(
            requireGraphicsResources(second)
        ).toBe(second);

        expect(first.application).not.toBe(
            second.application
        );

        expect(first.configuration).not.toBe(
            second.configuration
        );

        expect(first.deviceBudget).not.toBe(
            second.deviceBudget
        );

        expect(first.deviceBudget).toEqual(
            second.deviceBudget
        );
    });

    it("preserves restricted device dimensions", () => {
        const deviceBudget = createDeviceBudget(2048);

        const resources: GraphicsResources =
            Object.freeze({
                application: {} as Application,
                configuration: createGraphicsConfiguration(),
                deviceBudget
            });

        const result = requireGraphicsResources(resources);

        expect(result.deviceBudget).toBe(deviceBudget);
        expect(result.deviceBudget.maxPhysicalWidth).toBe(2048);
        expect(result.deviceBudget.maxPhysicalHeight).toBe(2048);
        expect(result.deviceBudget.maxPixels).toBe(4194304);
    });

    it("preserves different device budgets independently", () => {
        const first: GraphicsResources = Object.freeze({
            application: {} as Application,
            configuration: createGraphicsConfiguration(),
            deviceBudget: createDeviceBudget(1024)
        });

        const second: GraphicsResources = Object.freeze({
            application: {} as Application,
            configuration: createGraphicsConfiguration(),
            deviceBudget: createDeviceBudget(4096)
        });

        const firstBudget =
            requireGraphicsResources(first).deviceBudget;

        const secondBudget =
            requireGraphicsResources(second).deviceBudget;

        expect(firstBudget).not.toBe(secondBudget);
        expect(firstBudget.maxPhysicalWidth).toBe(1024);
        expect(secondBudget.maxPhysicalWidth).toBe(4096);
        expect(firstBudget.maxPixels).toBe(1048576);
        expect(secondBudget.maxPixels).toBe(8388608);
    });

    it("prevents modification of a persisted device budget", () => {
        const deviceBudget = createDeviceBudget(2048);

        const resources: GraphicsResources =
            Object.freeze({
                application: {} as Application,
                configuration: createGraphicsConfiguration(),
                deviceBudget
            });

        const budget =
            requireGraphicsResources(resources).deviceBudget;

        expect(
            Reflect.set(budget, "maxPhysicalWidth", 8192)
        ).toBe(false);

        expect(
            Reflect.set(budget, "maxPixels", 99999999)
        ).toBe(false);

        expect(budget.maxPhysicalWidth).toBe(2048);
        expect(budget.maxPixels).toBe(4194304);
    });

    it("prevents replacement of the persisted budget", () => {
        const deviceBudget = createDeviceBudget(1024);

        const resources: GraphicsResources =
            Object.freeze({
                application: {} as Application,
                configuration: createGraphicsConfiguration(),
                deviceBudget
            });

        expect(
            Reflect.set(
                resources,
                "deviceBudget",
                createDeviceBudget(8192)
            )
        ).toBe(false);

        expect(
            requireGraphicsResources(resources).deviceBudget
        ).toBe(deviceBudget);
    });
});
