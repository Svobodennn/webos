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

import type { Size, Vec2 } from './types'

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

/** Clamp helper. Returns min when the range is degenerate (max < min). */
function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}

/**
 * Clamp a window position to the same "never lost" bounds useDrag enforces:
 *  - keep at least 40px of the window horizontally reachable,
 *  - keep the full title bar grabbable (y >= 0) AND above the floating dock.
 *
 * Keyboard moves (useWindowKeyboard) route through here so they obey the exact
 * same limits as a pointer drag — the constants (-80 left slack, -40 right
 * slack, titlebar height, dockReserve) mirror useDrag.onMove.
 */
export function clampWindowPosition(
  position: Vec2,
  size: Size,
  workspace: Size,
): Vec2 {
  const titlebarH = readPxVar('--titlebar-h', 34)
  const x = clamp(position.x, -(size.width - 80), workspace.width - 40)
  const y = clamp(position.y, 0, Math.max(0, workspace.height - titlebarH - dockReserve()))
  return { x, y }
}

/**
 * Clamp a window size growing from a fixed top-left corner — the rule the
 * right/bottom edges of useResize enforce: at least minSize, and no bigger than
 * the space remaining to the workspace right edge / dock-reserved bottom.
 *
 * Used by keyboard resize (useWindowKeyboard), which only moves the right/bottom
 * edges, so position is treated as fixed (no N/W anchoring needed here).
 */
export function clampWindowSize(
  size: Size,
  position: Vec2,
  minSize: Size,
  workspace: Size,
): Size {
  const maxW = workspace.width - position.x
  const maxH = workspace.height - dockReserve() - position.y
  return {
    width: clamp(size.width, minSize.width, Math.max(minSize.width, maxW)),
    height: clamp(size.height, minSize.height, Math.max(minSize.height, maxH)),
  }
}
