import type { ScreenGeometry, Rectangle, WindowGeometry } from "@patico/platform";

function sameRectangle(a: Rectangle, b: Rectangle): boolean {
    return a.x === b.x &&
        a.y === b.y &&
        a.width === b.width &&
        a.height === b.height;
}

/** Global physical coordinates; logical coordinates belong to each display. */
export class DesktopWorld {
    private displays: readonly ScreenGeometry[] = [];
    private revision = 0;
    private windowSnapshot: readonly WindowGeometry[] = [];
    get windows(): readonly WindowGeometry[] { return this.windowSnapshot; }
    updateWindows(windows: readonly WindowGeometry[]): boolean {
        const previous = this.windowSnapshot;

        if (previous.length === windows.length &&
            windows.every((w, index) => {
                const p = previous[index];
                return p !== undefined &&
                    p.id === w.id &&
                    p.visible === w.visible &&
                    p.focused === w.focused &&
                    sameRectangle(p.bounds, w.bounds);
            })) {
            return false;
        }

        this.windowSnapshot = Object.freeze([...windows]);
        return true;
    }
    get screens(): readonly ScreenGeometry[] { return this.displays; }
    get version(): number { return this.revision; }
    update(input: readonly ScreenGeometry[]): boolean {
        if (!input.length) return false;
        const ids = new Set<string>();
        const next = input.map(s => {
            const b = s.bounds;
            if (ids.has(s.id) || ![b.x,b.y,b.width,b.height,b.x+b.width,b.y+b.height].every(Number.isSafeInteger) || b.width <= 0 || b.height <= 0 || !Number.isFinite(s.scaleFactor) || s.scaleFactor <= 0) throw new RangeError("Invalid display topology");
            ids.add(s.id);
            return Object.freeze({...s, bounds:Object.freeze({...b}), workArea:Object.freeze({...s.workArea})});
        }).sort((a,b) => a.id.localeCompare(b.id));
        if (next.length === this.displays.length &&
            next.every((s, index) => {
                const previous = this.displays[index];
                return previous !== undefined &&
                    previous.id === s.id &&
                    previous.scaleFactor === s.scaleFactor &&
                    sameRectangle(previous.bounds, s.bounds) &&
                    sameRectangle(previous.workArea, s.workArea);
            })) {
            return false;
        }
        this.displays = Object.freeze(next); this.revision++; return true;
    }
    get bounds(): Rectangle | null {
        if (!this.displays.length) return null;
        let x = Infinity;
        let y = Infinity;
        let right = -Infinity;
        let bottom = -Infinity;

        for (const screen of this.displays) {
            const b = screen.bounds;
            x = Math.min(x, b.x);
            y = Math.min(y, b.y);
            right = Math.max(right, b.x + b.width);
            bottom = Math.max(bottom, b.y + b.height);
        }

        return {x, y, width: right-x, height: bottom-y};
    }
    screenAt(x:number,y:number): ScreenGeometry | undefined {
        return this.displays.find(s=>x>=s.bounds.x && y>=s.bounds.y && x<s.bounds.x+s.bounds.width && y<s.bounds.y+s.bounds.height);
    }
    toPhysical(s:ScreenGeometry,x:number,y:number): {x:number;y:number} {
        return {x:s.bounds.x+x*s.scaleFactor,y:s.bounds.y+y*s.scaleFactor};
    }
    toLogical(s:ScreenGeometry,x:number,y:number): {x:number;y:number} {
        return {x:(x-s.bounds.x)/s.scaleFactor,y:(y-s.bounds.y)/s.scaleFactor};
    }
}
