import { isTauri } from "@tauri-apps/api/core";
import { availableMonitors, getCurrentWindow } from "@tauri-apps/api/window";
import { normalizeViewportMetrics } from "@patico/platform";
import type {
    Rectangle,
    ScreenGeometry,
    ViewportMetricsInput
} from "@patico/platform";

/** All native monitor rectangles use global physical pixels. */
function physicalRectangle(
    position: { x: number; y: number },
    size: { width: number; height: number }
): Rectangle {
    const { x, y } = position;
    const { width, height } = size;
    if (
        ![x, y, width, height, x + width, y + height].every(Number.isSafeInteger) ||
        width <= 0 || height <= 0
    ) {
        throw new RangeError("Invalid native monitor rectangle");
    }
    return { x, y, width, height };
}

export function isNativeDesktop(): boolean {
    return isTauri();
}

/** Read only the current native window; do not allocate graphics here. */
export async function readNativeViewport(): Promise<ViewportMetricsInput | null> {
    if (!isNativeDesktop()) {
        return null;
    }
    const current = getCurrentWindow();
    const before = await current.scaleFactor();
    const size = await current.innerSize();
    const after = await current.scaleFactor();

    // A DPI transition may occur between IPC calls.
    if (before !== after) {
        return null;
    }
    const metrics: ViewportMetricsInput = {
        coordinateSpace: "physical",
        width: size.width,
        height: size.height,
        scaleFactor: after
    };
    normalizeViewportMetrics(metrics);
    return metrics;
}

export async function readNativeScreens(): Promise<readonly ScreenGeometry[] | null> {
    if (!isNativeDesktop()) {
        return null;
    }
    const monitors = await availableMonitors();
    const names = new Map<string, number>();
    const reserved = new Set<string>();
    const assigned = new Set<string>();

    for (const monitor of monitors) {
        if (monitor.name) {
            names.set(monitor.name, (names.get(monitor.name) ?? 0) + 1);
        }
    }

    for (const [name, count] of names) {
        if (count === 1) reserved.add(`native-monitor-${name}`);
    }

    return monitors.map((monitor) => {
        const bounds = physicalRectangle(monitor.position, monitor.size);
        const workArea = physicalRectangle(
            monitor.workArea.position,
            monitor.workArea.size
        );
        if (
            !Number.isFinite(monitor.scaleFactor) || monitor.scaleFactor <= 0 ||
            workArea.x < bounds.x || workArea.y < bounds.y ||
            workArea.x + workArea.width > bounds.x + bounds.width ||
            workArea.y + workArea.height > bounds.y + bounds.height
        ) {
            throw new RangeError("Invalid native monitor geometry");
        }
        const name = monitor.name;
        const uniqueName = !!name && names.get(name) === 1;
        const base = uniqueName
            ? `native-monitor-${name}`
            : `native-monitor-${encodeURIComponent(name || "unnamed")}@${bounds.x},${bounds.y},${bounds.width},${bounds.height}`;

        let id = base;
        let suffix = 1;

        while (assigned.has(id) || (!uniqueName && reserved.has(id))) {
            id = `${base}#${suffix++}`;
        }

        assigned.add(id);

        return {
            id,
            bounds,
            workArea,
            scaleFactor: monitor.scaleFactor
        };
    });
}

/**
 * One native query in flight; newer requests replace pending work.
 * Only the most recent response may update the synchronous renderer.
 */
export class NativeViewportRefresh {
    private generation = 0;
    private active = false;

    constructor(
        private readonly read: () => Promise<ViewportMetricsInput | null>,
        private readonly apply: (metrics: ViewportMetricsInput) => void,
        private readonly reportError: (error: unknown) => void
    ) {}

    request(): void {
        this.generation++;
        if (!this.active) {
            void this.drain();
        }
    }

    private async drain(): Promise<void> {
        this.active = true;
        let ticket: number;
        try {
            do {
                ticket = this.generation;
                try {
                    const metrics = await this.read();
                    if (ticket === this.generation && metrics !== null) {
                        this.apply(metrics);
                    }
                } catch (error) {
                    if (ticket === this.generation) {
                        this.reportError(error);
                    }
                }
            } while (ticket !== this.generation);
        } finally {
            this.active = false;
        }
    }
}

/** Do not apply a native measurement from a different client viewport. */
export function matchesClientViewport(
    native: ViewportMetricsInput,
    client: ViewportMetricsInput
): boolean {
    const measured = normalizeViewportMetrics(native);
    const reported = normalizeViewportMetrics(client);
    return (
        Math.abs(measured.width - reported.width) <= 1 &&
        Math.abs(measured.height - reported.height) <= 1 &&
        Math.abs(measured.resolution - reported.resolution) < 1e-6
    );
}
