/**
 * How long the nth item of a list waits to arrive, as a multiple of `--gt-stagger-base`: each gap is half
 * the one before (0, 1, 1.5, 1.75, 1.875 …), so a long list takes no longer than a short one.
 */
export function staggerStep(index: number): number {
  return 2 * (1 - 0.5 ** index);
}
