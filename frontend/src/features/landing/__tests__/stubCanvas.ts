import { vi } from 'vitest';

export interface PaintedDot {
  x: number;
  y: number;
  r: number;
  color: string;
}

/**
 * A 2D canvas for a test, which jsdom has none of. `painted()` is what the last frame drew: each filled circle, and
 * nothing once the canvas was cleared. Undo it with `vi.restoreAllMocks()` and `vi.unstubAllGlobals()`.
 */
export function stubCanvas() {
  let dots: PaintedDot[] = [];
  class Path {
    arcs: Array<Omit<PaintedDot, 'color'>> = [];
    moveTo() {}
    arc(x: number, y: number, r: number) {
      this.arcs.push({ x, y, r });
    }
  }
  const ctx = {
    globalAlpha: 1,
    fillStyle: '',
    setTransform: vi.fn(),
    clearRect: () => {
      dots = [];
    },
    fill(path: Path) {
      for (const arc of path.arcs) dots.push({ ...arc, color: ctx.fillStyle });
    },
  };
  vi.stubGlobal('Path2D', Path);
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(ctx as unknown as null);
  return { ctx, painted: () => dots };
}
