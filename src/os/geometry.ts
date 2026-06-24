/**
 * Shared workspace geometry helpers.
 *
 * The Dock is a fixed overlay (position:fixed; bottom gap + --dock-h tall) that
 * floats over the bottom of the workspace, so it does NOT shrink the workspace's
 * measured height. To stop maximized windows — and windows dragged/resized to
 * the bottom edge — from disappearing behind the dock, every downward bound
 * reserves a band for it via `dockReserve()`. This is the single consumer of the
 * --dock-h token (previously defined but unused).
 */

/** Gap between the dock and the workspace bottom (matches Dock.module.css). */
const DOCK_BOTTOM_GAP = 14

/** Read a px-valued CSS custom property off :root, with a numeric fallback. */
export function readPxVar(name: string, fallback: number): number {
  if (typeof window === 'undefined') return fallback
  const raw = getComputedStyle(document.documentElement).getPropertyValue(name)
  const n = parseFloat(raw)
  return Number.isFinite(n) ? n : fallback
}

/**
 * Vertical space (px) to keep clear at the bottom of the workspace so content
 * is never occluded by the floating dock: the dock height (--dock-h) plus its
 * bottom gap.
 */
export function dockReserve(): number {
  return readPxVar('--dock-h', 60) + DOCK_BOTTOM_GAP
}
