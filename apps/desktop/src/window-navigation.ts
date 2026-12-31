import type { ScreenGeometry, WindowGeometry } from "@patico/platform";

export interface Ledge {
  id: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
  windowLeft: number;
  windowRight: number;
}
export interface ClimbRoute { ledge: Ledge; side: -1 | 1; x: number; mount: number }
type Rect = { left: number; right: number; top: number; bottom: number };

function overlaps(a: Rect, b: Rect): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

/** Window order is native front-to-back. All outputs use display-local logical pixels.
 * A ledge interval is the range of valid sprite left coordinates, not window pixels.
 */
export function projectWindows(screen: ScreenGeometry, windows: readonly WindowGeometry[], size: number) {
  const scale = screen.scaleFactor;
  const width = screen.bounds.width / scale, height = screen.bounds.height / scale;
  const floor = Math.max(0, Math.min(height,
    (screen.workArea.y + screen.workArea.height - screen.bounds.y) / scale));
  const rects = windows.filter(w => w.visible).map(w => ({
    id: w.id,
    left: (w.bounds.x - screen.bounds.x) / scale,
    right: (w.bounds.x + w.bounds.width - screen.bounds.x) / scale,
    top: (w.bounds.y - screen.bounds.y) / scale,
    bottom: (w.bounds.y + w.bounds.height - screen.bounds.y) / scale
  })).filter(r => [r.left,r.right,r.top,r.bottom].every(Number.isFinite)
    && r.right > 0 && r.left < width && r.bottom > 0 && r.top < height);
  const ledges: Ledge[] = [];
  const climbs: ClimbRoute[] = [];
  for (const [index, r] of rects.entries()) {
    // A maximized window has no usable space above its frame. In that
    // case model a visible upper interior rail, not an off-screen roof.
    const interiorRail = r.top < size;
    const top = interiorRail ? Math.max(0,r.top) + size*2 : r.top;
    if (top > floor-size || r.bottom-top < size) continue;
    const lo = Math.max(0,r.left), hi = Math.min(width,r.right);
    if (hi-lo < size) continue;
    const front = rects.slice(0,index);
    // Remove foreground intersections with the sprite's standing area and the top edge.
    let intervals = [{left:lo, right:hi}];
    for (const f of front) {
      if (f.bottom <= top-size || f.top >= top+1) continue;
      const next: typeof intervals = [];
      for (const s of intervals) {
        if (f.right <= s.left || f.left >= s.right) next.push(s);
        else {
          if (f.left > s.left) next.push({left:s.left,right:Math.min(f.left,s.right)});
          if (f.right < s.right) next.push({left:Math.max(f.right,s.left),right:s.right});
        }
      }
      intervals = next;
    }
    for (const s of intervals) {
      if (s.right-s.left < size) continue;
      const ledge: Ledge = {id:r.id,left:s.left,right:s.right-size,top,bottom:r.bottom,windowLeft:r.left,windowRight:r.right};
      ledges.push(ledge);
      for (const side of [-1,1] as const) {
        // Do not build a route at a boundary created by a foreground occluder.
        if (side === -1 ? s.left !== lo : s.right !== hi) continue;
        const exterior = side === -1 ? r.left-size : r.right;
        const inside = interiorRail || exterior < 0 || exterior+size > width;
        if (inside && s.right-s.left < size*2) continue;
        const x = inside ? (side === -1 ? ledge.left : ledge.right) : exterior;
        const mount = inside ? x-side*size : (side === -1 ? ledge.left : ledge.right);
        const path = {left:x,right:x+size,top:top-size,bottom:floor};
        if (front.some(f => overlaps(path,f))) continue;
        climbs.push({ledge,side,x,mount});
      }
    }
  }
  return {ledges,climbs};
}

export function nearestLedge(ledges: readonly Ledge[], id: string, x: number): Ledge | undefined {
  let nearest: Ledge | undefined;
  let bestDistance = Infinity;

  for (const ledge of ledges) {
    if (ledge.id !== id) continue;

    const distance = Math.abs(
      x-Math.max(ledge.left,Math.min(ledge.right,x))
    );

    if (!nearest || distance < bestDistance) {
      nearest = ledge;
      bestDistance = distance;
    }
  }

  return nearest;
}

/** Swept feet collision prevents tunnelling at low frame rates. */
export function landingLedge(ledges: readonly Ledge[], x: number, oldFeet: number, newFeet: number, skip: string): Ledge | undefined {
  let landing: Ledge | undefined;

  for (const ledge of ledges) {
    if (!(ledge.id !== skip &&
          x >= ledge.left &&
          x <= ledge.right &&
          oldFeet <= ledge.top &&
          newFeet >= ledge.top)) continue;

    if (!landing || ledge.top < landing.top) {
      landing = ledge;
    }
  }

  return landing;
}
