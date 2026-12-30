import {
    describe,
    expect,
    it
} from "vitest";

import {
    GraphicsLifecycle,
    GraphicsLifecycleError,
    type GraphicsLifecycleState,
    type GraphicsLifecycleEvent
} from "@patico/renderer";

const states: readonly GraphicsLifecycleState[] = [
    "created",
    "initializing",
    "ready",
    "suspended",
    "destroying",
    "destroyed",
    "failed"
];

const events: readonly GraphicsLifecycleEvent[] = [
    "initialize",
    "ready",
    "suspend",
    "resume",
    "destroy",
    "complete",
    "fail"
];

function atState(
    state: GraphicsLifecycleState
): GraphicsLifecycle {
    const lifecycle = new GraphicsLifecycle();

    switch (state) {
        case "created":
            break;

        case "initializing":
            lifecycle.initialize();
            break;

        case "ready":
            lifecycle.initialize();
            lifecycle.markReady();
            break;

        case "suspended":
            lifecycle.initialize();
            lifecycle.markReady();
            lifecycle.suspend();
            break;

        case "destroying":
            lifecycle.beginDestroy();
            break;

        case "destroyed":
            lifecycle.beginDestroy();
            lifecycle.completeDestroy();
            break;

        case "failed":
            lifecycle.initialize();
            lifecycle.fail(new Error("test failure"));
            break;
    }

    return lifecycle;
}

const expectedTransitions: Record<
    GraphicsLifecycleState,
    Partial<
        Record<
            GraphicsLifecycleEvent,
            GraphicsLifecycleState
        >
    >
> = {
    created: {
        initialize: "initializing",
        destroy: "destroying"
    },

    initializing: {
        ready: "ready",
        destroy: "destroying",
        fail: "failed"
    },

    ready: {
        suspend: "suspended",
        resume: "ready",
        destroy: "destroying",
        fail: "failed"
    },

    suspended: {
        suspend: "suspended",
        resume: "ready",
        destroy: "destroying",
        fail: "failed"
    },

    destroying: {
        destroy: "destroying",
        complete: "destroyed",
        fail: "failed"
    },

    destroyed: {
        destroy: "destroyed",
        complete: "destroyed"
    },

    failed: {
        fail: "failed",
        destroy: "destroying"
    }
};

describe("Graphics lifecycle: initial state", () => {
    it("starts in created state", () => {
        expect(
            new GraphicsLifecycle().state
        ).toBe("created");
    });

    it("starts without failure", () => {
        expect(
            new GraphicsLifecycle().failure
        ).toBeNull();
    });

    it("returns independent snapshots", () => {
        const lifecycle = new GraphicsLifecycle();

        expect(
            lifecycle.snapshot()
        ).not.toBe(lifecycle.snapshot());
    });

    it("preserves previous snapshot state", () => {
        const lifecycle = new GraphicsLifecycle();

        const before = lifecycle.snapshot();

        lifecycle.initialize();

        expect(before.state).toBe("created");
        expect(lifecycle.state).toBe("initializing");
    });
});

describe("Graphics lifecycle: exhaustive transitions", () => {
    for (const state of states) {
        for (const event of events) {
            it(`${state} + ${event}`, () => {
                const lifecycle = atState(state);
                const before = lifecycle.snapshot();

                const expected =
                    expectedTransitions[state][event];

                if (expected === undefined) {
                    expect(() =>
                        lifecycle.transition(event)
                    ).toThrow(GraphicsLifecycleError);

                    expect(
                        lifecycle.snapshot()
                    ).toEqual(before);

                    return;
                }

                const result =
                    lifecycle.transition(event);

                expect(lifecycle.state).toBe(expected);

                expect(result).toBe(
                    expected === state
                        ? "unchanged"
                        : "changed"
                );
            });
        }
    }
});

describe("Graphics lifecycle: operation permissions", () => {
    for (const state of states) {
        it(`render permission in ${state}`, () => {
            const lifecycle = atState(state);

            expect(lifecycle.canRender).toBe(
                state === "ready"
            );

            if (state === "ready") {
                expect(() =>
                    lifecycle.assertCanRender()
                ).not.toThrow();
            } else {
                expect(() =>
                    lifecycle.assertCanRender()
                ).toThrow("Cannot render");
            }
        });

        it(`resize permission in ${state}`, () => {
            const lifecycle = atState(state);

            const allowed =
                state === "ready" ||
                state === "suspended";

            expect(lifecycle.canResize).toBe(allowed);

            if (allowed) {
                expect(() =>
                    lifecycle.assertCanResize()
                ).not.toThrow();
            } else {
                expect(() =>
                    lifecycle.assertCanResize()
                ).toThrow("Cannot resize");
            }
        });

        it(`terminal status in ${state}`, () => {
            expect(
                atState(state).isTerminal
            ).toBe(state === "destroyed");
        });
    }
});

describe("Graphics lifecycle: failure handling", () => {
    it("preserves initialization failure", () => {
        const lifecycle = atState("initializing");
        const failure = new Error("GPU unavailable");

        expect(lifecycle.fail(failure)).toBe("changed");
        expect(lifecycle.state).toBe("failed");
        expect(lifecycle.failure).toBe(failure);
    });

    it("preserves runtime failure", () => {
        const lifecycle = atState("ready");
        const failure = new Error("Context lost");

        lifecycle.fail(failure);

        expect(lifecycle.failure).toBe(failure);
        expect(lifecycle.canRender).toBe(false);
    });

    it("preserves first failure during repeated failure", () => {
        const lifecycle = atState("ready");

        const first = new Error("First failure");
        const second = new Error("Second failure");

        lifecycle.fail(first);

        expect(lifecycle.fail(second)).toBe("unchanged");
        expect(lifecycle.failure).toBe(first);
    });

    it("permits cleanup after failure", () => {
        const lifecycle = atState("failed");

        lifecycle.beginDestroy();
        lifecycle.completeDestroy();

        expect(lifecycle.state).toBe("destroyed");
        expect(lifecycle.isTerminal).toBe(true);
    });

    it("preserves failure after cleanup", () => {
        const lifecycle = atState("failed");
        const failure = lifecycle.failure;

        lifecycle.beginDestroy();
        lifecycle.completeDestroy();

        expect(lifecycle.failure).toBe(failure);
    });

    it("permits cleanup retry after cleanup failure", () => {
        const lifecycle = atState("destroying");

        lifecycle.fail(new Error("Cleanup failed"));

        expect(lifecycle.state).toBe("failed");

        lifecycle.beginDestroy();
        lifecycle.completeDestroy();

        expect(lifecycle.state).toBe("destroyed");
    });

    it("does not accept late initialization completion", () => {
        const lifecycle = atState("initializing");

        lifecycle.beginDestroy();

        expect(() =>
            lifecycle.markReady()
        ).toThrow(GraphicsLifecycleError);

        expect(lifecycle.state).toBe("destroying");
    });

    it("does not replace state on invalid failure", () => {
        const lifecycle = atState("destroyed");

        expect(() =>
            lifecycle.fail(new Error("Late failure"))
        ).toThrow(GraphicsLifecycleError);

        expect(lifecycle.state).toBe("destroyed");
        expect(lifecycle.failure).toBeNull();
    });

    it("reports invalid transition context", () => {
        const lifecycle = new GraphicsLifecycle();

        let caught: unknown;

        try {
            lifecycle.resume();
        } catch (error) {
            caught = error;
        }

        expect(caught).toBeInstanceOf(
            GraphicsLifecycleError
        );

        expect(caught).toMatchObject({
            name: "GraphicsLifecycleError",
            state: "created",
            event: "resume"
        });
    });
});

describe("Graphics lifecycle: sustained execution", () => {
    it("supports 10000 suspension cycles", () => {
        const lifecycle = atState("ready");

        for (let index = 0; index < 10000; index++) {
            lifecycle.suspend();
            lifecycle.resume();
        }

        expect(lifecycle.state).toBe("ready");
        expect(lifecycle.canRender).toBe(true);
    });

    it("supports 1000 independent lifecycles", () => {
        for (let index = 0; index < 1000; index++) {
            const lifecycle = new GraphicsLifecycle();

            lifecycle.initialize();
            lifecycle.markReady();
            lifecycle.suspend();
            lifecycle.resume();
            lifecycle.beginDestroy();
            lifecycle.completeDestroy();

            expect(lifecycle.isTerminal).toBe(true);
        }
    });

    it("isolates independent renderer instances", () => {
        const first = atState("ready");
        const second = atState("ready");

        first.beginDestroy();
        first.completeDestroy();

        expect(first.state).toBe("destroyed");
        expect(second.state).toBe("ready");
        expect(second.canRender).toBe(true);
    });

    it("does not restart a destroyed lifecycle", () => {
        const lifecycle = atState("destroyed");

        expect(() =>
            lifecycle.initialize()
        ).toThrow(GraphicsLifecycleError);

        expect(lifecycle.isTerminal).toBe(true);
    });
});
