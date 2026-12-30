import "./styles.css";

import {
    createSimulation,
    advanceSimulation,
    FIXED_STEP_SECONDS
} from "@patico/engine";

import {
    createRenderSurface,
    clearSurface,
    resizeCanvasSurface
} from "@patico/renderer";

import { ViewportController } from "@patico/platform";

import { WebPlatformAdapter } from "./platform";

const MAX_FRAME_SECONDS = 0.1;
const MAX_STEPS_PER_FRAME = 6;

const app = document.querySelector<HTMLElement>("#app");

if (app === null) {
    throw new Error("Application container unavailable");
}

const platform = new WebPlatformAdapter();

const surface = createRenderSurface(1, 1);

surface.canvas.setAttribute("aria-hidden", "true");

app.appendChild(surface.canvas);

let snapshot = createSimulation();
let logicalWidth = 1;
let logicalHeight = 1;

let previousTime: number | null = null;
let accumulator = 0;
let frameId: number | null = null;

let running = false;

const viewportController = new ViewportController(metrics => {
    const plan = resizeCanvasSurface(
        surface,
        metrics
    );

    logicalWidth = plan.viewport.width;
    logicalHeight = plan.viewport.height;
});

function resize(): void {
    try {
        viewportController.update(
            platform.getViewportMetrics()
        );
    } catch (error) {
        if (!(error instanceof RangeError)) {
            throw error;
        }

        // Invalid or over-budget measurements must not
        // replace the last successfully applied viewport.
        console.warn(
            "[Patico Desktop] Viewport update rejected",
            error
        );
    }
}

function render(): void {
    const context = surface.context;

    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);

    clearSurface(surface);

    context.restore();

    // Temporary pixel-art diagnostic.
    // Replaced by the production sprite renderer.

    const travelWidth = logicalWidth + 48;

    const x = Math.floor(
        (snapshot.elapsedSeconds * 140) %
        travelWidth
    ) - 24;

    const y = Math.max(
        0,
        logicalHeight - 40
    );

    // Duck body.
    context.fillStyle = "#e8b83f";
    context.fillRect(x, y + 10, 18, 10);

    // Head.
    context.fillStyle = "#f5d45b";
    context.fillRect(x + 12, y + 2, 10, 12);

    // Wing.
    context.fillStyle = "#c8962c";
    context.fillRect(x + 3, y + 12, 10, 5);

    // Beak.
    context.fillStyle = "#dc812f";
    context.fillRect(x + 22, y + 8, 5, 4);

    // Eye.
    context.fillStyle = "#292929";
    context.fillRect(x + 18, y + 5, 2, 2);

    // Alternating walking feet.
    const step = Math.floor(
        snapshot.elapsedSeconds * 12
    ) % 2;

    context.fillStyle = "#dc812f";
    context.fillRect(x + 5 + step * 2, y + 20, 4, 3);
    context.fillRect(x + 12 - step * 2, y + 20, 4, 3);
}

function tick(now: number): void {
    frameId = null;

    if (!running) {
        return;
    }

    if (previousTime === null) {
        previousTime = now;
    }

    const delta = Math.min(
        MAX_FRAME_SECONDS,
        Math.max(0, (now - previousTime) / 1000)
    );

    previousTime = now;
    accumulator += delta;

    let steps = 0;

    while (
        accumulator >= FIXED_STEP_SECONDS &&
        steps < MAX_STEPS_PER_FRAME
    ) {
        snapshot = advanceSimulation(snapshot);

        accumulator -= FIXED_STEP_SECONDS;
        steps++;
    }

    if (
        steps === MAX_STEPS_PER_FRAME &&
        accumulator >= FIXED_STEP_SECONDS
    ) {
        accumulator %= FIXED_STEP_SECONDS;
    }

    render();

    frameId = requestAnimationFrame(tick);
}

function start(): void {
    if (running || document.hidden) {
        return;
    }

    running = true;
    previousTime = null;
    accumulator = 0;

    frameId = requestAnimationFrame(tick);
}

function suspend(): void {
    running = false;

    if (frameId !== null) {
        cancelAnimationFrame(frameId);
        frameId = null;
    }

    previousTime = null;
    accumulator = 0;
}

function handleVisibility(): void {
    if (document.hidden) {
        suspend();
    } else {
        resize();
        start();
    }
}

window.addEventListener("resize", resize, {
    passive: true
});

document.addEventListener(
    "visibilitychange",
    handleVisibility
);

window.addEventListener("pagehide", suspend);

window.addEventListener("pageshow", () => {
    resize();
    start();
});

resize();

void platform.getScreens().then((screens) => {
    console.info(
        "[Patico Desktop] Web platform initialized",
        screens.length
    );
});

start();

/*
 * Dynamic display events.
 * Preserves simulation and render surface.
 */
let displayQuery: MediaQueryList | null = null;
let displayEventsActive = false;

function releaseDisplayQuery(): void {
    if (displayQuery !== null) {
        displayQuery.removeEventListener(
            "change",
            handleDisplayChange
        );
        displayQuery = null;
    }
}

function armDisplayQuery(): void {
    releaseDisplayQuery();

    if (!displayEventsActive) {
        return;
    }

    const ratio = window.devicePixelRatio || 1;

    displayQuery = window.matchMedia(
        `(resolution: ${ratio}dppx)`
    );

    displayQuery.addEventListener(
        "change",
        handleDisplayChange
    );
}

function handleDisplayChange(): void {
    if (!displayEventsActive) {
        return;
    }

    armDisplayQuery();
    resize();
}

function startDisplayEvents(): void {
    if (displayEventsActive) {
        return;
    }

    displayEventsActive = true;
    armDisplayQuery();

    window.screen.orientation?.addEventListener(
        "change",
        handleDisplayChange
    );
}

function stopDisplayEvents(): void {
    if (!displayEventsActive) {
        return;
    }

    displayEventsActive = false;
    releaseDisplayQuery();

    window.screen.orientation?.removeEventListener(
        "change",
        handleDisplayChange
    );
}

window.addEventListener("pagehide", stopDisplayEvents);

window.addEventListener("pageshow", () => {
    if (!document.hidden) {
        startDisplayEvents();
        resize();
    }
});

document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
        stopDisplayEvents();
    } else {
        startDisplayEvents();
        resize();
    }
});

if (!document.hidden) {
    startDisplayEvents();
}
