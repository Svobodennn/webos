import { useEffect, useRef } from 'react'
import type { RefObject } from 'react'
import { useOSStore } from '../os/store'
import { dockReserve, readPxVar } from '../os/geometry'
import { detectSnapZone } from '../os/snap'
import type { SnapResult } from '../os/snap'
import type { Vec2, WindowInstance } from '../os/types'

/**
 * useDrag — title-bar dragging built on raw Pointer Events.
 *
 * Design notes (see hooksSpec in the build brief):
 *  - We use setPointerCapture so events keep flowing even when the cursor
 *    leaves the window. That means NO document listeners and no add/remove
 *    dance: every listener attaches to the captured element itself.
 *  - We DO write to the store during the gesture, but coalesced to one write
 *    per animation frame via a RAF. On pointerup we MUST flush the last frame,
 *    otherwise the final cursor position is dropped (the classic drag bug).
 *  - While dragging we set data-dragging on the window root; a CSS rule then
 *    kills transitions so the window tracks the cursor 1:1 instead of lagging.
 *
 * Snap (snap-tile feature): on each frame we additionally detect which snap zone
 * the cursor is in (workspace-relative) and, when it CHANGES, write a transient
 * store.snapPreview (one write per zone change, not per frame). On release, if a
 * zone is active we commit it via store.snapWindow instead of the plain move.
 * The activeZone ref lives outside the store/RAF so it never triggers a render.
 */
export function useDrag(
  win: WindowInstance,
  workspaceRef: RefObject<HTMLElement>,
): { onPointerDown: (e: React.PointerEvent) => void } {
  const moveWindow = useOSStore((st) => st.moveWindow)
  const setSnapPreview = useOSStore((st) => st.setSnapPreview)
  const snapWindow = useOSStore((st) => st.snapWindow)

  // Latest geometry waiting to be committed, plus the scheduled RAF handle.
  const pending = useRef<Vec2 | null>(null)
  const rafId = useRef<number | null>(null)
  // The snap zone currently under the cursor (render-free; gesture-scoped).
  const activeZone = useRef<SnapResult | null>(null)

  // Belt-and-suspenders: cancel any in-flight frame if we unmount mid-drag
  // (StrictMode double-invokes effects in dev, so keep this idempotent). Also
  // clear any gesture-scoped snap state so an orphaned preview rect can't linger
  // in the global store when the dragged window unmounts mid-gesture (e.g. it is
  // closed/minimized while a snap zone is active and end() never runs). The
  // `activeZone.current` guard keeps the common case free of any store write,
  // and setSnapPreview is a stable zustand action.
  useEffect(() => {
    return () => {
      if (rafId.current !== null) cancelAnimationFrame(rafId.current)
      if (activeZone.current) {
        setSnapPreview(null)
        activeZone.current = null
      }
    }
  }, [setSnapPreview])

  const onPointerDown = (e: React.PointerEvent) => {
    // Left button only; never drag a maximized window (v1) — avoids a stale
    // snapshot fighting the maximize geometry.
    if (e.button !== 0) return
    if (win.maximized) return

    const el = e.currentTarget as HTMLElement
    el.setPointerCapture(e.pointerId)

    // Snapshot the start state once; everything else is computed as a delta.
    const start = {
      px: e.clientX,
      py: e.clientY,
      ox: win.position.x,
      oy: win.position.y,
    }

    // Tell the window root to disable transitions for the duration.
    const root = el.closest('[data-window]') as HTMLElement | null
    if (root) root.dataset.dragging = 'true'

    const commit = () => {
      rafId.current = null
      if (pending.current) moveWindow(win.id, pending.current)
    }

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - start.px
      const dy = ev.clientY - start.py

      // Clamp against live workspace bounds so a window can never be lost:
      //  - keep at least 40px of the window horizontally reachable,
      //  - keep the full title bar grabbable vertically (y >= 0) AND above the
      //    floating dock, so the window controls never slip behind it.
      const bounds = workspaceRef.current
      const w = bounds?.clientWidth ?? Infinity
      const h = bounds?.clientHeight ?? Infinity
      const titlebarH = readPxVar('--titlebar-h', 34)

      let nx = start.ox + dx
      let ny = start.oy + dy
      nx = clamp(nx, -(win.size.width - 80), w - 40)
      ny = clamp(ny, 0, Math.max(0, h - titlebarH - dockReserve()))

      pending.current = { x: nx, y: ny }
      if (rafId.current === null) rafId.current = requestAnimationFrame(commit)

      // --- snap zone detection (cursor relative to the workspace) ---
      if (bounds) {
        const rect = bounds.getBoundingClientRect()
        const cx = ev.clientX - rect.left
        const cy = ev.clientY - rect.top
        const res = detectSnapZone({ x: cx, y: cy }, w, h, win.minSize)
        // Only write to the store when the active zone actually changes. Push the
        // already-clamped RECT (built with win.minSize at detectSnapZone) so the
        // overlay previews exactly the rect that will be committed at release —
        // no separate zero-minSize recompute that could diverge from the commit.
        if (res?.zone !== activeZone.current?.zone) {
          activeZone.current = res
          setSnapPreview(res?.rect ?? null)
        }
      }
    }

    const end = () => {
      // Flush the final frame the RAF may have skipped.
      if (rafId.current !== null) {
        cancelAnimationFrame(rafId.current)
        rafId.current = null
      }
      // Stop disabling transitions BEFORE committing snap geometry so the
      // window eases into the snapped rect (reduced-motion globally disables it).
      if (root) delete root.dataset.dragging

      if (activeZone.current) {
        // Snap wins over the free-move flush: jump to the target rect.
        snapWindow(win.id, activeZone.current.rect, activeZone.current.zone)
        pending.current = null
      } else if (pending.current) {
        moveWindow(win.id, pending.current)
        pending.current = null
      }
      // Always clear the transient preview + gesture-scoped zone.
      setSnapPreview(null)
      activeZone.current = null

      el.removeEventListener('pointermove', onMove)
      el.removeEventListener('pointerup', end)
      el.removeEventListener('lostpointercapture', end)
      // releasePointerCapture is safe even after the capture was lost.
      try {
        el.releasePointerCapture(e.pointerId)
      } catch {
        /* capture already released — ignore */
      }
    }

    el.addEventListener('pointermove', onMove)
    el.addEventListener('pointerup', end)
    el.addEventListener('lostpointercapture', end)
  }

  return { onPointerDown }
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) return min
  return Math.min(Math.max(value, min), max)
}
