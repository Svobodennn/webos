import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import s from './WindowContextMenu.module.css'

/**
 * WindowContextMenu — the title-bar right-click menu (keyboard-context feature).
 *
 * Rendered at the cursor (clientX/Y) with position:fixed. Window.tsx has no
 * transform/filter and Workspace only uses position+overflow, so a fixed child
 * positions against the viewport and escapes Workspace's overflow:hidden clip —
 * no portal needed (see zLayering note in the plan).
 *
 * Dismissal:
 *  - a capture-phase document pointerdown anywhere else closes it (onDismiss),
 *  - Escape closes it AND stops propagation so the window's own close-on-Escape
 *    does not also fire while the menu is open.
 * After mount it measures itself and nudges back inside the viewport so a menu
 * opened near an edge never overflows off-screen.
 */
export interface WindowContextMenuProps {
  x: number
  y: number
  maximized: boolean
  onClose: () => void
  onMinimize: () => void
  onToggleMaximize: () => void
  /** Dismiss without performing an action (outside click / Escape). */
  onDismiss: () => void
}

/** Margin kept between the menu and the viewport edge when clamping. */
const EDGE_PAD = 8

export function WindowContextMenu({
  x,
  y,
  maximized,
  onClose,
  onMinimize,
  onToggleMaximize,
  onDismiss,
}: WindowContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x, y })

  // Re-seed when the open coordinate changes (a fresh right-click).
  useLayoutEffect(() => {
    setPos({ x, y })
  }, [x, y])

  // Clamp into the viewport after the menu has real dimensions.
  useLayoutEffect(() => {
    const el = menuRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    let nx = x
    let ny = y
    if (nx + rect.width + EDGE_PAD > window.innerWidth) {
      nx = Math.max(EDGE_PAD, window.innerWidth - rect.width - EDGE_PAD)
    }
    if (ny + rect.height + EDGE_PAD > window.innerHeight) {
      ny = Math.max(EDGE_PAD, window.innerHeight - rect.height - EDGE_PAD)
    }
    setPos({ x: nx, y: ny })
  }, [x, y])

  // Outside click (capture phase, so it beats other handlers) + Escape close.
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return
      onDismiss()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation() // keep the window's Escape-close from firing too
        onDismiss()
      }
    }
    document.addEventListener('pointerdown', onPointerDown, true)
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true)
      document.removeEventListener('keydown', onKeyDown, true)
    }
  }, [onDismiss])

  return (
    <div
      ref={menuRef}
      className={s.menu}
      role="menu"
      aria-label="Window actions"
      style={{ left: pos.x, top: pos.y }}
      // The menu lives inside the titlebar; a pointerdown here must not start a
      // window drag or bubble to the window focus handler.
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button type="button" role="menuitem" className={s.item} onClick={onMinimize}>
        Minimize
      </button>
      <button
        type="button"
        role="menuitem"
        className={s.item}
        onClick={onToggleMaximize}
      >
        {maximized ? 'Restore' : 'Maximize'}
      </button>
      <div className={s.sep} role="separator" />
      <button
        type="button"
        role="menuitem"
        className={`${s.item} ${s.danger}`}
        onClick={onClose}
      >
        Close
      </button>
    </div>
  )
}
