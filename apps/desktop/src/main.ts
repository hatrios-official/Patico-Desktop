import { getCurrentWindow } from "@tauri-apps/api/window";
import { invoke } from "@tauri-apps/api/core";
import { DesktopWorld } from "./desktop-world";
import { DesktopScene } from "./desktop-scene";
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
import type { ViewportMetricsInput } from "@patico/platform";
import {
    isNativeDesktop,
    matchesClientViewport,
    NativeViewportRefresh,
    readNativeViewport
} from "./native-geometry";

import { DesktopPlatformAdapter } from "./platform";

const MAX_FRAME_SECONDS = 0.1;
const MAX_STEPS_PER_FRAME = 6;
const MAX_RENDER_FPS = 30;
const RENDER_INTERVAL_MS = 1000 / MAX_RENDER_FPS;
let nextRenderAt = 0;

const app = document.querySelector<HTMLElement>("#app");

if (app === null) {
    throw new Error("Application container unavailable");
}

const platform = new DesktopPlatformAdapter();

const surface = createRenderSurface(1, 1);

surface.canvas.setAttribute("aria-hidden", "true");

app.appendChild(surface.canvas);

let snapshot = createSimulation();
const desktopScene = new DesktopScene();
const desktopWorld = new DesktopWorld();
const native = isNativeDesktop();
const label = native ? getCurrentWindow().label : "main";
const leader = label === "main";
const channel = native ? new BroadcastChannel("patico-world-v1") : null;
const saveKey = "patico.ecosystem.v1";
const backupKey = saveKey + ".backup";
let restored = false;
let nextSave = 0;
let nextRestoreAttempt = 0;

function restoreEcosystem(): void {
    if (restored || !native || !leader ||
        !desktopWorld.screens.length ||
        performance.now() < nextRestoreAttempt) return;

    try {
        const primary = localStorage.getItem(saveKey);

        if (primary && desktopScene.restoreState(primary)) {
            restored = true;
            console.info("[Patico] Primary ecosystem restored");
            return;
        }

        const backup = localStorage.getItem(backupKey);

        if (backup && desktopScene.restoreState(backup)) {
            restored = true;
            console.info("[Patico] Backup ecosystem restored");
            return;
        }

        restored = true;

        if (primary !== null || backup !== null) {
            console.warn("[Patico] No valid ecosystem snapshot");
        }
    } catch (error) {
        nextRestoreAttempt = performance.now() + 5000;
        console.warn("[Patico] Restore unavailable", error);
    }
}

type EcosystemSaveResult =
    | "saved"
    | "unchanged"
    | "not-ready"
    | "invalid"
    | "failed";

function saveEcosystem(): EcosystemSaveResult {
    if (!native || !leader || !restored) {
        return "not-ready";
    }

    try {
        const value = desktopScene.saveState();

        if (!desktopScene.validateState(value)) {
            console.warn("[Patico] Invalid snapshot not saved");
            return "invalid";
        }

        const old = localStorage.getItem(saveKey);
        const backup = localStorage.getItem(backupKey);

        if (old === value) {
            if (!backup || !desktopScene.validateState(backup)) {
                localStorage.setItem(backupKey, value);

                if (localStorage.getItem(backupKey) !== value) {
                    console.warn("[Patico] Backup verification failed");
                    return "failed";
                }
            }

            return "unchanged";
        }

        if (old && desktopScene.validateState(old)) {
            localStorage.setItem(backupKey, old);

            if (localStorage.getItem(backupKey) !== old) {
                console.warn("[Patico] Backup verification failed");
                return "failed";
            }
        } else if (!backup || !desktopScene.validateState(backup)) {
            localStorage.setItem(backupKey, value);

            if (localStorage.getItem(backupKey) !== value) {
                console.warn("[Patico] Backup verification failed");
                return "failed";
            }
        }

        localStorage.setItem(saveKey, value);

        const persisted = localStorage.getItem(saveKey);

        if (
            persisted !== value ||
            !desktopScene.validateState(persisted)
        ) {
            console.warn("[Patico] Primary snapshot verification failed");
            return "failed";
        }

        return "saved";
    } catch (error) {
        console.warn("[Patico] Save unavailable", error);
        return "failed";
    }
}
window.addEventListener("pagehide",saveEcosystem);
document.addEventListener("visibilitychange",()=>{if(document.hidden) saveEcosystem();});
type WorldFrameMessage = {
    session: string;
    revision: number;
    screens: typeof desktopWorld.screens;
    frame: ReturnType<DesktopScene["frame"]>;
};

const worldSession = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
let remoteSession = "";
let remoteRevision = -1;
let remoteFrame: ReturnType<DesktopScene["frame"]> | undefined;
let topologyPending = false;
if (channel && !leader) channel.onmessage = event => {
    const data = event.data as WorldFrameMessage;

    if (!data ||
        typeof data.session !== "string" ||
        !Number.isSafeInteger(data.revision) ||
        data.revision < 0 ||
        !Array.isArray(data.screens) ||
        !data.screens.length ||
        !data.frame) {
        return;
    }

    if (remoteSession === data.session && data.revision < remoteRevision) {
        return;
    }

    if (remoteSession !== data.session || remoteRevision !== data.revision) {
        try {
            const changed = desktopWorld.update(data.screens);

            if (changed || remoteSession !== data.session) {
                desktopScene.configure(desktopWorld.screens);
            }

            remoteSession = data.session;
            remoteRevision = data.revision;
        } catch (error) {
            console.warn("[Patico] Remote topology rejected", error);
            return;
        }
    }

    remoteFrame = data.frame;
};
let orderedScreensRevision = -1;
let orderedScreensCache: typeof desktopWorld.screens = [];

function orderedScreens() {
    if (orderedScreensRevision !== desktopWorld.version) {
        orderedScreensCache = Object.freeze(
            [...desktopWorld.screens].sort(
                (a,b) => a.bounds.x-b.bounds.x || a.bounds.y-b.bounds.y
            )
        );
        orderedScreensRevision = desktopWorld.version;
    }

    return orderedScreensCache;
}

// Native pointer coordinates are physical; scene coordinates are monitor-local logical pixels.
let simulationPaused = false;
let exitPending = false;
let shutdownFinalized = false;
let shutdownPollPending = false;

function finalizeEcosystem(): EcosystemSaveResult {
    exitPending = true;
    simulationPaused = true;

    if (heldCharacter !== null) {
        desktopScene.drop(heldCharacter);
    }

    heldCharacter = null;
    pointerCapture = null;
    accumulator = 0;
    previousTime = null;

    return saveEcosystem();
}

async function pollShutdown(): Promise<void> {
    if (
        !native ||
        !leader ||
        shutdownFinalized ||
        shutdownPollPending
    ) {
        return;
    }

    shutdownPollPending = true;

    try {
        const requested = await invoke<boolean>(
            "shutdown_requested"
        );

        if (!requested || shutdownFinalized) {
            return;
        }

        const result = finalizeEcosystem();

        shutdownFinalized = true;

        try {
            await invoke("confirm_shutdown_persistence", {
                result
            });
        } catch (error) {
            shutdownFinalized = false;
            throw error;
        }

        console.info(
            "[Patico] Final persistence:",
            result
        );
    } catch (error) {
        console.warn(
            "[Patico] Shutdown coordination unavailable",
            error
        );
    } finally {
        shutdownPollPending = false;
    }
}
let settingsRoot: HTMLDivElement | null = null;
let settingsPanel: HTMLDivElement | null = null;
function mountSettings(): void {
    if (!native || !leader || settingsRoot) return;
    const root = document.createElement("div");
    root.id = "patico-settings";
    root.style.cssText = "position:fixed;right:12px;top:12px;z-index:10000;pointer-events:auto;font:13px system-ui;color:#f2f4f8;display:flex;flex-direction:column;align-items:flex-end;gap:8px;";
    const gear = document.createElement("button");
    gear.type = "button";
    gear.textContent = "⚙";
    gear.setAttribute("aria-label", "Configuración de Patico");
    gear.setAttribute("aria-expanded", "false");
    gear.style.cssText = "width:34px;height:34px;border:1px solid #697582;border-radius:8px;background:#252b33;color:white;font-size:22px;cursor:pointer;";
    const panel = document.createElement("div");
    panel.style.cssText = "display:none;width:250px;max-width:calc(100vw - 24px);max-height:calc(100vh - 70px);overflow:auto;box-sizing:border-box;background:#252b33;border:1px solid #697582;border-radius:10px;padding:14px;box-shadow:0 4px 16px #0006;";
    panel.setAttribute("role", "region");
    panel.setAttribute("aria-label", "Configuración del ecosistema");
    panel.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><strong>PATICO</strong><button type="button" id="patico-panel-close" aria-label="Cerrar panel">×</button></div><p>Configuración del ecosistema</p><p id="patico-simulation-status">Simulación activa</p><button type="button" id="patico-pause">Pausar</button><hr><label for="patico-population">Población máxima</label><input id="patico-population" type="range" min="8" max="24" value="8" style="width:100%"><label for="patico-speed">Velocidad</label><input id="patico-speed" type="range" min="1" max="3" step="0.1" value="1" style="width:100%"><hr><button type="button" id="patico-exit">Cerrar Patico</button>`;
    const show = (visible: boolean): void => {
        panel.style.display = visible ? "block" : "none";
        gear.setAttribute("aria-expanded", String(visible));
    };
    gear.addEventListener("click", () => show(panel.style.display === "none"));
    panel.querySelector("#patico-panel-close")?.addEventListener("click", () => show(false));
    const pause = panel.querySelector<HTMLButtonElement>("#patico-pause")!;
    const exit = panel.querySelector<HTMLButtonElement>("#patico-exit")!;
    const status = panel.querySelector<HTMLElement>("#patico-simulation-status")!;
    pause.addEventListener("click", () => {
        if (exitPending) return;
        simulationPaused = !simulationPaused;
        if (heldCharacter !== null) desktopScene.drop(heldCharacter);
        heldCharacter = null;
        previousTime = null;
        accumulator = 0;
        pause.textContent = simulationPaused ? "Reanudar" : "Pausar";
        status.textContent = simulationPaused ? "Simulación pausada" : "Simulación activa";
    });
    exit.addEventListener("click", () => {
        if (exitPending) return;
        exitPending = true;
        exit.disabled = true;
        pause.disabled = true;
        if (heldCharacter !== null) desktopScene.drop(heldCharacter);
        heldCharacter = null;
        void invoke("exit_patico").catch(error => {
            exitPending = false;
            exit.disabled = false;
            pause.disabled = false;
            status.textContent = "No se pudo cerrar Patico";
            console.warn("[Patico] Exit failed", error);
        });
    });
    const population = panel.querySelector<HTMLInputElement>("#patico-population")!;
    const speed = panel.querySelector<HTMLInputElement>("#patico-speed")!;
    const populationLabel = panel.querySelector<HTMLLabelElement>('label[for="patico-population"]')!;
    const speedLabel = panel.querySelector<HTMLLabelElement>('label[for="patico-speed"]')!;
    const syncPopulation = (): void => {
        speed.value = String(desktopScene.movementSpeed);
        speedLabel.textContent = `Velocidad: ${Number(speed.value).toFixed(1)}×`;
        population.value = String(desktopScene.populationLimit);
        populationLabel.textContent = `Población objetivo: ${population.value}`;
    };
    population.addEventListener("input", () => {
        if (exitPending) return;
        desktopScene.setPopulationLimit(Number(population.value));
        syncPopulation();
        saveEcosystem();
    });
    speed.addEventListener("input", () => {
        if (exitPending) return;
        desktopScene.setMovementMultiplier(Number(speed.value));
        speedLabel.textContent = `Velocidad: ${Number(speed.value).toFixed(1)}×`;
        saveEcosystem();
    });
    gear.addEventListener("click", syncPopulation);
    syncPopulation();
    root.append(gear, panel);
    document.body.append(root);
    settingsRoot = root;
    settingsPanel = panel;
}
function settingsHit(x: number, y: number): boolean {
    if (!settingsRoot) return false;
    const contains = (element: Element): boolean => {
        const r = element.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    };
    const gear = settingsRoot.firstElementChild;
    return (!!gear && contains(gear)) || (!!settingsPanel && contains(settingsPanel));
}

let pointerPending = false;
let nextPointerPoll = 0;
let pointerCapture: string | null = null;
let pointerDown = true; // Never acquire a button already held at startup.
let heldCharacter: number | null = null;
function refreshPointer(now: number): void {
    mountSettings();
    if (exitPending || !native || !leader || !restored || pointerPending || now < nextPointerPoll) return;
    nextPointerPoll = now + 25;
    pointerPending = true;
    const armed = pointerCapture;
    void invoke<[number, number, boolean] | null>("poll_desktop_pointer", { capture: armed }).then(point => {
        if (exitPending) return;
        if (!point) {
            if (heldCharacter !== null) desktopScene.drop(heldCharacter);
            heldCharacter = null; pointerCapture = null; pointerDown = true;
            return;
        }
        const [px, py, down] = point;
        const screens = orderedScreens();
        const index = screens.findIndex(s => px >= s.bounds.x && px < s.bounds.x+s.bounds.width && py >= s.bounds.y && py < s.bounds.y+s.bounds.height);
        const screen = screens[index];
        const target = index === 0 ? "main" : `overlay-${index}`;
        if (screen) {
            const x = (px-screen.bounds.x)/screen.scaleFactor;
            const y = (py-screen.bounds.y)/screen.scaleFactor;
            const overSettings = index === 0 && settingsHit(x,y);
            if (!simulationPaused && !exitPending && !overSettings && down && !pointerDown && armed === target) heldCharacter = desktopScene.grab(screen.id,x,y);
            if (heldCharacter !== null) desktopScene.drag(heldCharacter,screen.id,x,y);
            const hit = desktopScene.frame().actors.some(a => a.screen === screen.id && a.state !== "leave" && x >= a.x && x < a.x+32 && y >= a.y && y < a.y+32);
            pointerCapture = heldCharacter !== null || overSettings || (!simulationPaused && !exitPending && !down && hit) ? target : null;
        } else { pointerCapture = null; }
        if (!down && heldCharacter !== null) {
            desktopScene.drop(heldCharacter); heldCharacter = null;
        }
        pointerDown = down;
    }).catch(error => {
        if (exitPending) return;
        if (heldCharacter !== null) desktopScene.drop(heldCharacter);
        heldCharacter = null; pointerCapture = null; pointerDown = true;
        console.warn("[Patico] Pointer unavailable",error);
    }).finally(() => { pointerPending = false; });
}

let nextWindowPoll = 0;
let windowPollPending = false;
function refreshWindows(now: number): void {
    if (exitPending || !native || !leader || windowPollPending || now < nextWindowPoll) return;
    nextWindowPoll = now + 500;
    windowPollPending = true;
    void platform.getWindows().then(windows => {
        if (exitPending) return;
        if (desktopWorld.updateWindows(windows)) {
            console.info("[Patico] Visible windows", windows.length);
        }
    }).catch(error => {
        if (exitPending) return;
        desktopWorld.updateWindows([]);
        console.warn("[Patico] Window geometry unavailable", error);
    }).finally(() => { windowPollPending = false; });
}
let nextTopology = 0;
const OVERLAY_RECOVERY_INTERVAL_MS = 10000;
let nextOverlayRecovery = 0;
function refreshTopology(now: number): void {
    if (exitPending || !native || !leader || topologyPending || now < nextTopology) return;
    nextTopology = now + 2000;
    topologyPending = true;
    void platform.getScreens().then(async (screens): Promise<void> => {
        if (exitPending) return;
        const changed = desktopWorld.update(screens);

        if (changed) {
            desktopScene.configure(desktopWorld.screens);
            console.info(
                "[Patico] Display topology",
                desktopWorld.version,
                desktopWorld.bounds,
                desktopWorld.screens.length
            );
        }

        if (native && (changed || performance.now() >= nextOverlayRecovery)) {
            try {
                await invoke("sync_overlays");
                nextOverlayRecovery =
                    performance.now() + OVERLAY_RECOVERY_INTERVAL_MS;
            } catch (error) {
                nextOverlayRecovery = 0;
                throw error;
            }
        }
    }).catch(error => console.warn("[Patico] Display topology rejected", error)).finally(() => { topologyPending = false; });
}
let logicalWidth = 1;
let logicalHeight = 1;

let previousTime: number | null = null;
let accumulator = 0;
let frameId: number | null = null;
let frameUsesTimer = false;

function scheduleFrame(): void {
    frameUsesTimer = native && document.hidden;
    frameId = frameUsesTimer
        ? window.setTimeout(() => tick(performance.now()), 33)
        : requestAnimationFrame(tick);
}

let running = false;

const viewportController = new ViewportController(metrics => {
    const plan = resizeCanvasSurface(
        surface,
        metrics
    );

    logicalWidth = plan.viewport.width;
    logicalHeight = plan.viewport.height;
    if (!native) {
        // Preview simulation uses CSS pixels, independent of backing-store DPI.
        const bounds = { x: 0, y: 0, width: logicalWidth, height: logicalHeight };
        if (desktopWorld.update([{ id: "desktop-preview-viewport", bounds, workArea: bounds, scaleFactor: 1 }])) {
            desktopScene.configure(desktopWorld.screens);
        }
    }
});

function applyViewport(metrics: ViewportMetricsInput): void {
    try {
        viewportController.update(metrics);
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

const nativeRefresh = new NativeViewportRefresh(
    readNativeViewport,
    metrics => {
        if (matchesClientViewport(metrics, platform.getViewportMetrics())) {
            applyViewport(metrics);
        }
    },
    error => console.warn("[Patico Desktop] Native viewport unavailable", error)
);

function resize(): void {
    // The browser measurement is immediately available while IPC is pending.
    applyViewport(platform.getViewportMetrics());

    if (isNativeDesktop()) {
        nativeRefresh.request();
    }
}

function updateEcosystem(): void {
    if (!native) {
        desktopScene.advance(logicalWidth, logicalHeight, snapshot.elapsedSeconds);
        return;
    }

    if (!leader || !desktopWorld.screens.length) return;

    restoreEcosystem();

    if (!restored) return;

    desktopScene.setWindows(desktopWorld.windows);
    desktopScene.advance(logicalWidth, logicalHeight, snapshot.elapsedSeconds);

    const now = performance.now();
    if (now >= nextSave) {
        nextSave = now + 15000;
        saveEcosystem();
    }
}

function render(): void {
    const context = surface.context;

    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    clearSurface(surface);
    context.restore();

    if (!native) {
        desktopScene.paint(context, true);
        return;
    }

    const screens = orderedScreens();
    const index = leader ? 0 : Number(label.slice("overlay-".length));
    const screen = screens[index];
    if (!screen) return;

    if (leader) {
        const frame = desktopScene.frame();
        desktopScene.paintFrame(context, screen.id, frame, true);
        channel?.postMessage({
            session: worldSession,
            revision: desktopWorld.version,
            screens: desktopWorld.screens,
            frame
        } satisfies WorldFrameMessage);
    } else if (remoteFrame) {
        desktopScene.paintFrame(context, screen.id, remoteFrame, true);
    }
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
    accumulator = simulationPaused || exitPending ? 0 : accumulator + delta;

    let steps = 0;

    while (
        accumulator >= FIXED_STEP_SECONDS &&
        steps < MAX_STEPS_PER_FRAME
    ) {
        snapshot = advanceSimulation(snapshot);
        updateEcosystem();

        accumulator -= FIXED_STEP_SECONDS;
        steps++;
    }

    if (
        steps === MAX_STEPS_PER_FRAME &&
        accumulator >= FIXED_STEP_SECONDS
    ) {
        accumulator %= FIXED_STEP_SECONDS;
    }

    refreshTopology(now);
    refreshWindows(now);
    refreshPointer(now);

    if (now >= nextRenderAt) {
        if (nextRenderAt === 0 || now - nextRenderAt >= RENDER_INTERVAL_MS) {
            nextRenderAt = now + RENDER_INTERVAL_MS;
        } else {
            nextRenderAt += RENDER_INTERVAL_MS;
        }

        render();
    }

    scheduleFrame();
}

function start(): void {
    if (running || (!native && document.hidden)) {
        return;
    }

    running = true;
    previousTime = null;
    accumulator = 0;
    nextRenderAt = 0;

    scheduleFrame();
}

function suspend(): void {
    running = false;

    if (frameId !== null) {
        if (frameUsesTimer) window.clearTimeout(frameId);
        else cancelAnimationFrame(frameId);
        frameId = null;
    }

    previousTime = null;
    accumulator = 0;
}

function handleVisibility(): void {
    if (native) {
        suspend();
        if (!document.hidden) resize();
        start();
        return;
    }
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
        "[Patico Desktop] Desktop frontend initialized",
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


if (native && leader) {
    window.setInterval(() => {
        void pollShutdown();
    }, 100);
}