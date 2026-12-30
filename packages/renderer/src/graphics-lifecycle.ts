import type {
    GraphicsLifecycleState
} from "./graphics-contracts";

export type GraphicsLifecycleEvent =
    | "initialize"
    | "ready"
    | "suspend"
    | "resume"
    | "destroy"
    | "complete"
    | "fail";

export type GraphicsTransitionOutcome =
    | "changed"
    | "unchanged";

export class GraphicsLifecycleError extends Error {
    constructor(
        public readonly state: GraphicsLifecycleState,
        public readonly event: GraphicsLifecycleEvent
    ) {
        super(
            `Invalid graphics transition: ${state} -> ${event}`
        );

        this.name = "GraphicsLifecycleError";
    }
}

const TRANSITIONS: Readonly<
    Record<
        GraphicsLifecycleState,
        Readonly<
            Partial<
                Record<
                    GraphicsLifecycleEvent,
                    GraphicsLifecycleState
                >
            >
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

export interface GraphicsLifecycleSnapshot {
    readonly state: GraphicsLifecycleState;
    readonly canRender: boolean;
    readonly canResize: boolean;
    readonly isTerminal: boolean;
    readonly failure: unknown;
}

export class GraphicsLifecycle {
    private currentState: GraphicsLifecycleState = "created";

    private failureCause: unknown = null;

    get state(): GraphicsLifecycleState {
        return this.currentState;
    }

    get canRender(): boolean {
        return this.currentState === "ready";
    }

    get canResize(): boolean {
        return (
            this.currentState === "ready" ||
            this.currentState === "suspended"
        );
    }

    get isTerminal(): boolean {
        return this.currentState === "destroyed";
    }

    get failure(): unknown {
        return this.failureCause;
    }

    snapshot(): GraphicsLifecycleSnapshot {
        return {
            state: this.currentState,
            canRender: this.canRender,
            canResize: this.canResize,
            isTerminal: this.isTerminal,
            failure: this.failureCause
        };
    }

    transition(
        event: GraphicsLifecycleEvent,
        cause: unknown = null
    ): GraphicsTransitionOutcome {
        const previous = this.currentState;

        const next = TRANSITIONS[previous][event];

        if (next === undefined) {
            throw new GraphicsLifecycleError(
                previous,
                event
            );
        }

        if (next === previous) {
            return "unchanged";
        }

        if (event === "fail") {
            this.failureCause = cause;
        }

        this.currentState = next;

        return "changed";
    }

    initialize(): GraphicsTransitionOutcome {
        return this.transition("initialize");
    }

    markReady(): GraphicsTransitionOutcome {
        return this.transition("ready");
    }

    suspend(): GraphicsTransitionOutcome {
        return this.transition("suspend");
    }

    resume(): GraphicsTransitionOutcome {
        return this.transition("resume");
    }

    beginDestroy(): GraphicsTransitionOutcome {
        return this.transition("destroy");
    }

    completeDestroy(): GraphicsTransitionOutcome {
        return this.transition("complete");
    }

    fail(cause: unknown): GraphicsTransitionOutcome {
        return this.transition("fail", cause);
    }

    assertCanRender(): void {
        if (!this.canRender) {
            throw new Error(
                `Cannot render while ${this.currentState}`
            );
        }
    }

    assertCanResize(): void {
        if (!this.canResize) {
            throw new Error(
                `Cannot resize while ${this.currentState}`
            );
        }
    }
}
