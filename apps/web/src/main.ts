import "./styles.css";
import { DesktopScene } from "../../desktop/src/desktop-scene";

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
const RENDER_INTERVAL_MS = 1000 / 30;
let nextRenderTime: number | null = null;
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
const ecosystem = new DesktopScene();
const STORAGE_KEY = "patico.web.ecosystem.v1";
const BACKUP_KEY = `${STORAGE_KEY}.backup`;
let persistenceReady = false;
let lastSave = 0;

function restoreEcosystem(): void {
    try {
        for (const key of [STORAGE_KEY, BACKUP_KEY]) {
            const value = localStorage.getItem(key);
            if (value !== null && ecosystem.restoreState(value)) break;
        }
    } catch (error) {
        console.warn("[Patico] Storage unavailable", error);
    }
    persistenceReady = true;
}

function saveEcosystem(): void {
    if (!persistenceReady) return;
    try {
        const value = ecosystem.saveState();
        if (!ecosystem.validateState(value)) return;
        const previous = localStorage.getItem(STORAGE_KEY);
        if (previous !== null && previous !== value && ecosystem.validateState(previous)) {
            localStorage.setItem(BACKUP_KEY, previous);
        } else if (previous === null || !ecosystem.validateState(previous)) {
            const backup = localStorage.getItem(BACKUP_KEY);
            if (backup === null || !ecosystem.validateState(backup)) localStorage.setItem(BACKUP_KEY, value);
        }
        if (previous !== value) localStorage.setItem(STORAGE_KEY, value);
    } catch (error) {
        console.warn("[Patico] Save unavailable", error);
    }
}
let logicalWidth = 1;
let logicalHeight = 1;

let previousTime: number | null = null;
let accumulator = 0;
let frameId: number | null = null;

let running = false;
let resizeFrame: number | null = null;

function scheduleResize(): void {
    if (document.hidden || !running) {
        resize();
        return;
    }
    if (resizeFrame !== null) return;
    resizeFrame = requestAnimationFrame(() => {
        resizeFrame = null;
        resize();
    });
}

const viewportController = new ViewportController(metrics => {
    const plan = resizeCanvasSurface(
        surface,
        metrics
    );

    logicalWidth = plan.viewport.width;
    logicalHeight = plan.viewport.height;
    nextRenderTime = null;
    // Scene coordinates are logical CSS pixels; renderer owns device scaling.
    const bounds = { x: 0, y: 0, width: Math.max(1, Math.round(logicalWidth)), height: Math.max(1, Math.round(logicalHeight)) };
    ecosystem.configure([{ id: "web-viewport", bounds, workArea: bounds, scaleFactor: 1 }]);
});

function resize(): void {
    try {
        viewportController.update(
            { ...platform.getViewportMetrics(), width: app!.clientWidth, height: app!.clientHeight }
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

    ecosystem.paint(context, true);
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
        ecosystem.advance(logicalWidth, logicalHeight, snapshot.elapsedSeconds);

        accumulator -= FIXED_STEP_SECONDS;
        steps++;
    }

    if (
        steps === MAX_STEPS_PER_FRAME &&
        accumulator >= FIXED_STEP_SECONDS
    ) {
        accumulator %= FIXED_STEP_SECONDS;
    }

    if (snapshot.elapsedSeconds - lastSave >= 15) {
        lastSave = snapshot.elapsedSeconds;
        saveEcosystem();
    }
    if (nextRenderTime === null || now >= nextRenderTime - 0.5) {
        render();
        nextRenderTime = nextRenderTime === null || now - nextRenderTime >= RENDER_INTERVAL_MS
            ? now + RENDER_INTERVAL_MS
            : nextRenderTime + RENDER_INTERVAL_MS;
    }

    frameId = requestAnimationFrame(tick);
}

function start(): void {
    if (running || document.hidden) {
        return;
    }

    running = true;
    nextRenderTime = null;
    previousTime = null;
    accumulator = 0;

    frameId = requestAnimationFrame(tick);
}

function suspend(): void {
    if (resizeFrame !== null) {
        cancelAnimationFrame(resizeFrame);
        resizeFrame = null;
    }
    saveEcosystem();
    running = false;
    nextRenderTime = null;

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

window.addEventListener("resize", scheduleResize, {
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
restoreEcosystem();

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
    scheduleResize();
}

function startDisplayEvents(): void {
    if (displayEventsActive) {
        return;
    }

    displayEventsActive = true;
    window.visualViewport?.addEventListener("resize", scheduleResize, { passive: true });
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
    window.visualViewport?.removeEventListener("resize", scheduleResize);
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
