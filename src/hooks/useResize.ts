import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useOSStore } from '../os/store'
import { dockReserve } from '../os/geometry'
import type { Size, Vec2, WindowInstance } from '../os/types'

export type ResizeEdge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'

interface PendingGeometry {
  size: Size
  /** Present only when this edge moves the left/top corner. */
  position?: Vec2
}

/**
 * useResize — eight-direction window resizing on raw Pointer Events.
 *
 * Same commit model as useDrag: RAF-coalesced writes during the gesture, a
 * mandatory final flush on pointerup, and data-resizing on the window root so
 * CSS disables transitions while the user drags an edge.
 *
 * Two load-bearing rules:
 *  1. minSize anchoring — when a left/top edge would shrink the window past
 *     min, we pin the OPPOSITE edge by deriving position from the original
 *     geometry (x = ox + ow - min.width), not from the raw delta. Otherwise the
 *     window would visually slide while it should stay put.
 *  2. Selective position commit — we pass `position` to the store ONLY for
 *     edges that move the left/top corner ('w','n','nw','ne','sw'). For pure
 *     'e'/'s'/'se' we omit it so the store keeps the current position. This is
 *     exactly why store.resizeWindow's position param is optional.
 */
export function useResize(
  win: WindowInstance,
  workspaceRef: RefObject<HTMLElement>,
): { onResizePointerDown: (e: React.PointerEvent, edge: ResizeEdge) => void } {
  const resizeWindow = useOSStore((st) => st.resizeWindow)

  const pending = useRef<PendingGeometry | null>(null)
  const rafId = useRef<number | null>(null)

  useEffect(() => {
    return () => {
      if (rafId.current !== null) cancelAnimationFrame(rafId.current)
    }
  }, [])

  const onResizePointerDown = (e: React.PointerEvent, edge: ResizeEdge) => {
    if (e.button !== 0) return
    if (win.maximized) return

    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)

    const start = {
      px: e.clientX,
      py: e.clientY,
      ox: win.position.x,
      oy: win.position.y,
      ow: win.size.width,
      oh: win.size.height,
    }
    const min = win.minSize

    const root = el.closest('[data-window]') as HTMLElement | null
    if (root) root.dataset.resizing = 'true'

    // Which edges move the left/top corner -> need a position commit.
    const movesLeft = edge === 'w' || edge === 'nw' || edge === 'sw'
    const movesTop = edge === 'n' || edge === 'nw' || edge === 'ne'
    const sendPosition = movesLeft || movesTop

    const bounds = workspaceRef.current
    const maxW = bounds?.clientWidth ?? Infinity
    // Reserve the dock band on the bottom edge so a resized window can't grow
    // (or be pushed) behind the floating dock.
    const maxH = (bounds?.clientHeight ?? Infinity) - dockReserve()

    const commit = () => {
      rafId.current = null
      const p = pending.current
      if (!p) return
      if (p.position) resizeWindow(win.id, p.size, p.position)
      else resizeWindow(win.id, p.size)
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.px
      const dy = ev.clientY - start.py

      let width = start.ow
      let height = start.oh
      let x = start.ox
      let y = start.oy

      // Horizontal axis.
      if (edge === 'e' || edge === 'ne' || edge === 'se') {
        width = start.ow + dx
      } else if (edge === 'w' || edge === 'nw' || edge === 'sw') {
        width = start.ow - dx
        x = start.ox + dx
      }

      // Vertical axis.
      if (edge === 's' || edge === 'se' || edge === 'sw') {
        height = start.oh + dy
      } else if (edge === 'n' || edge === 'ne' || edge === 'nw') {
        height = start.oh - dy
        y = start.oy + dy
      }

      // --- minSize clamp with opposite-edge anchoring ---
      if (width < min.width) {
        width = min.width
        if (movesLeft) x = start.ox + start.ow - min.width
      }
      if (height < min.height) {
        height = min.height
        if (movesTop) y = start.oy + start.oh - min.height
      }

      // Keep the moving (left/top) edge inside the workspace too, so a window
      // can never be dragged off-screen via a resize — mirrors the "never lost"
      // invariant useDrag enforces (y >= 0, useDrag clamp). Pin the corner to 0
      // and adjust the dimension; clamp back to min in the degenerate case.
      if (movesLeft && x < 0) {
        width = Math.max(min.width, width + x) // x is negative -> shrink width
        x = 0
      }
      if (movesTop && y < 0) {
        height = Math.max(min.height, height + y)
        y = 0
      }

      // Optional: keep the window inside the workspace on the growing edge.
      if (!movesLeft && x + width > maxW) width = Math.max(min.width, maxW - x)
      if (!movesTop && y + height > maxH) height = Math.max(min.height, maxH - y)

      pending.current = sendPosition
        ? { size: { width, height }, position: { x, y } }
        : { size: { width, height } }

      if (rafId.current === null) rafId.current = requestAnimationFrame(commit)
    }

    const end = () => {
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current)
        rafId.current = null
      }
      const p = pending.current
      if (p) {
        if (p.position) resizeWindow(win.id, p.size, p.position)
        else resizeWindow(win.id, p.size)
        pending.current = null
      }
      if (root) delete root.dataset.resizing
      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('lostpointercapture', end)
      try {
        el.releasePointerCapture(e.pointerId)
      } catch {
        /* already released */
      }
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', end)
    el.addEventListener('lostpointercapture', end)
  }

  return { onResizePointerDown }
}
