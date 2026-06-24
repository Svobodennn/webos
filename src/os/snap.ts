import { dockReserve } from './geometry'
import type { Size, Vec2 } from './types'

/**
 * Pure snap geometry (snap-tile feature).
 *
 * Given a workspace-relative cursor point and the workspace size, this computes
 * which snap zone (if any) is active and the exact target rect (position+size) a
 * window should take. It is intentionally React/store-free — same discipline as
 * useDrag's math: a pure function the hook calls each pointer frame.
 *
 * Coordinate contract: `cursor` is relative to the workspace top-left.
 * `workH` is the GROSS workspace height (as measured); this module subtracts
 * `dockReserve()` itself so callers never have to remember to. Every produced
 * rect is clamped to `minSize`.
 *
 * Critical invariant: the 'maximize' (top-edge) zone produces the SAME rect as
 * store.toggleMaximize — position {0,0}, RAW width=workW (no min clamp),
 * height=max(minSize.height, workH-dockReserve) — so the Desktop
 * maximize-tracks-resize effect never fights it (no 1-frame jitter when a
 * snapped-maximized window then resizes).
 */

export type SnapZone =
  | 'left'
  | 'right'
  | 'topLeft'
  | 'topRight'
  | 'bottomLeft'
  | 'bottomRight'
  | 'maximize'

export interface SnapRect {
  position: Vec2
  size: Size
}

export interface SnapResult {
  zone: SnapZone
  rect: SnapRect
}

/** Distance from an edge (px) within which an edge zone activates. */
export const SNAP_EDGE = 24
/** Distance from a corner (px) within which a quarter-tile zone activates. */
export const SNAP_CORNER = 56

/** width = max(minW, w); height = max(minH, h); never below minSize. */
function clampSize(w: number, h: number, minSize: Size): Size {
  return {
    width: Math.max(minSize.width, w),
    height: Math.max(minSize.height, h),
  }
}

/**
 * Build the rect for a zone from the LIVE workspace size. Shared by the hook
 * (via detectSnapZone) and by SnapOverlay's preview so both agree exactly.
 * `workH` is gross; the usable height is workH - dockReserve().
 */
export function zoneToRect(
  zone: SnapZone,
  workW: number,
  workH: number,
  minSize: Size,
): SnapRect {
  const usableH = Math.max(0, workH - dockReserve())
  const halfW = workW / 2
  const halfH = usableH / 2

  switch (zone) {
    case 'maximize':
      // Mirror store.toggleMaximize / the Desktop maximize-tracking effect
      // exactly: RAW width (no min clamp) so all three maximize sources are
      // byte-for-byte identical and the tracking effect's
      // `w.size.width === size.width` guard always holds (no 1-frame jitter,
      // even on a degenerate <minSize.width workspace). Height keeps the same
      // min clamp the other two sources use.
      return {
        position: { x: 0, y: 0 },
        size: { width: workW, height: Math.max(minSize.height, usableH) },
      }
    case 'left':
      return { position: { x: 0, y: 0 }, size: clampSize(halfW, usableH, minSize) }
    case 'right':
      return {
        position: { x: halfW, y: 0 },
        size: clampSize(halfW, usableH, minSize),
      }
    case 'topLeft':
      return { position: { x: 0, y: 0 }, size: clampSize(halfW, halfH, minSize) }
    case 'topRight':
      return {
        position: { x: halfW, y: 0 },
        size: clampSize(halfW, halfH, minSize),
      }
    case 'bottomLeft':
      return {
        position: { x: 0, y: halfH },
        size: clampSize(halfW, halfH, minSize),
      }
    case 'bottomRight':
      return {
        position: { x: halfW, y: halfH },
        size: clampSize(halfW, halfH, minSize),
      }
  }
}

/**
 * Detect the active snap zone for a workspace-relative cursor.
 *
 * Order matters: the four corners are tested BEFORE the edges so a cursor in a
 * corner box becomes a quarter-tile, not a left/right half. Returns null when
 * the cursor is in the interior (no snap).
 */
export function detectSnapZone(
  cursor: Vec2,
  workW: number,
  workH: number,
  minSize: Size,
): SnapResult | null {
  if (workW <= 0 || workH <= 0) return null

  const usableH = Math.max(0, workH - dockReserve())
  const { x, y } = cursor

  const nearLeft = x <= SNAP_CORNER
  const nearRight = x >= workW - SNAP_CORNER
  const nearTop = y <= SNAP_CORNER
  const nearBottom = y >= usableH - SNAP_CORNER

  let zone: SnapZone | null = null

  // --- corners first ---
  if (nearTop && nearLeft) zone = 'topLeft'
  else if (nearTop && nearRight) zone = 'topRight'
  else if (nearBottom && nearLeft) zone = 'bottomLeft'
  else if (nearBottom && nearRight) zone = 'bottomRight'
  // --- top edge => maximize ---
  else if (y <= SNAP_EDGE) zone = 'maximize'
  // --- left / right edges => half tiles ---
  else if (x <= SNAP_EDGE) zone = 'left'
  else if (x >= workW - SNAP_EDGE) zone = 'right'

  if (zone === null) return null
  return { zone, rect: zoneToRect(zone, workW, workH, minSize) }
}
