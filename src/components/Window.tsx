import { memo, useEffect, useRef, useState } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useOSStore } from '../os/store'
import type { Size, WindowInstance } from '../os/types'
import { useDrag } from '../hooks/useDrag'
import { useWindowKeyboard } from '../hooks/useWindowKeyboard'
import { ResizeHandles } from './ResizeHandles'
import { WindowContextMenu } from './WindowContextMenu'
import s from './Window.module.css'

export interface WindowProps {
  win: WindowInstance
  workspaceRef: RefObject<HTMLElement>
  /** The mounted app component — Window is intentionally app-agnostic. */
  children: ReactNode
}

/**
 * Window — chrome around a single WindowInstance.
 *
 * Re-render isolation: the instance arrives as a PROP (not via a store
 * selector) and the component is memo'd, so moving one window re-renders only
 * that window plus the Workspace map — siblings stay put. We pull only stable
 * ACTIONS from the store.
 *
 * Positioning uses transform: translate3d (a GPU layer, no left/top reflow).
 * Focus is raised in the capture phase so a pointer-down ANYWHERE — including
 * the app body — lifts the window before the app handles the event. The store
 * no-ops when the window is already on top, so this stays cheap.
 *
 * Keyboard + context menu (keyboard-context feature): useWindowKeyboard adds
 * arrow-move, Shift+arrow-resize and Cmd/Ctrl+W close on the window root's
 * keydown; right-clicking the title bar opens a small actions menu. The
 * pre-existing Escape-to-close stays exactly as it was (the hook never touches
 * Escape, so the two do not conflict).
 */
function WindowImpl({ win, workspaceRef, children }: WindowProps) {
  const focusedId = useOSStore((st) => st.focusedId)
  const focusWindow = useOSStore((st) => st.focusWindow)
  const closeWindow = useOSStore((st) => st.closeWindow)
  const minimizeWindow = useOSStore((st) => st.minimizeWindow)
  const toggleMaximize = useOSStore((st) => st.toggleMaximize)
  const moveWindowToWorkspace = useOSStore((st) => st.moveWindowToWorkspace)
  const contextMenuOpen = useOSStore((st) => st.contextMenuOpen)
  const setContextMenuOpen = useOSStore((st) => st.setContextMenuOpen)

  const { onPointerDown } = useDrag(win, workspaceRef)
  const kbd = useWindowKeyboard(win, workspaceRef)

  const rootRef = useRef<HTMLDivElement>(null)
  const focused = win.id === focusedId

  // Title-bar context menu position (UI-only, local; dies on unmount).
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)

  // Open/close the title-bar menu while keeping the global `contextMenuOpen`
  // flag in sync. The flag exists so opening Spotlight can force any menu shut
  // (mutual exclusivity), guaranteeing Escape only ever targets one overlay.
  const openMenu = (at: { x: number; y: number }) => {
    setMenu(at)
    setContextMenuOpen(true)
  }
  const closeMenu = () => {
    setMenu(null)
    setContextMenuOpen(false)
  }

  // Move DOM focus to this window when it becomes the focused one. Depending on
  // `focused` ALONE (not win.position/size) means this fires on focus changes —
  // including the close/minimize focus-promotion in the store — but NOT on every
  // drag/resize frame, so it never fights pointer tracking. The `data-window`
  // root carries tabIndex={-1} below so it can receive programmatic focus.
  useEffect(() => {
    if (!focused) return
    const el = rootRef.current
    if (!el) return
    // Skip if focus is already inside this window (e.g. the user is typing in
    // the app body) so we don't yank focus away from an inner control.
    if (el.contains(document.activeElement)) return
    el.focus()
  }, [focused])

  // If the global flag is cleared while this window's menu is open (e.g.
  // Spotlight opened and forced mutual exclusivity), drop the local menu too so
  // the two never render at once.
  useEffect(() => {
    if (!contextMenuOpen && menu) setMenu(null)
  }, [contextMenuOpen, menu])

  // If this window unmounts (e.g. closed via keyboard) while its menu is open,
  // release the global flag so it can't get stuck true after the window is gone.
  useEffect(() => {
    return () => {
      if (menu) setContextMenuOpen(false)
    }
  }, [menu, setContextMenuOpen])

  // Minimized windows are represented by the dock, not rendered here.
  if (win.minimized) return null

  /** Live workspace size at click time — never stale for maximize math. */
  const measureWorkspace = (): Size => {
    const el = workspaceRef.current
    return {
      width: el?.clientWidth ?? 0,
      height: el?.clientHeight ?? 0,
    }
  }

  // Controls must never start a drag, so each stops propagation on pointerdown.
  const stopDrag = (e: React.PointerEvent) => e.stopPropagation()

  // Keyboard: run the hook's move/resize/close first, then keep the original
  // Escape-closes-the-window affordance (the hook deliberately ignores Escape).
  const onKeyDown = (e: React.KeyboardEvent) => {
    kbd.onKeyDown(e)
    if (e.key === 'Escape') {
      e.stopPropagation()
      closeWindow(win.id)
    }
  }

  const titleId = `win-title-${win.id}`

  return (
    <div
      ref={rootRef}
      data-window
      data-focused={focused}
      className={s.window}
      role="dialog"
      aria-labelledby={titleId}
      aria-modal={false}
      tabIndex={-1}
      style={{
        transform: `translate3d(${win.position.x}px, ${win.position.y}px, 0)`,
        width: win.size.width,
        height: win.size.height,
        zIndex: win.zIndex,
      }}
      onPointerDownCapture={() => focusWindow(win.id)}
      onKeyDown={onKeyDown}
    >
      <div
        className={s.titlebar}
        onPointerDown={onPointerDown}
        onDoubleClick={() => toggleMaximize(win.id, measureWorkspace())}
        onContextMenu={(e) => {
          e.preventDefault()
          focusWindow(win.id)
          openMenu({ x: e.clientX, y: e.clientY })
        }}
      >
        <span className={s.icon} aria-hidden="true">
          {win.icon}
        </span>
        <span
          id={titleId}
          className={s.title}
          data-focused={focused}
          title={win.title}
        >
          {win.title}
        </span>
        <span className={s.spacer} />
        <div className={s.controls}>
          <button
            type="button"
            className={s.control}
            aria-label="Minimize"
            onPointerDown={stopDrag}
            onClick={() => minimizeWindow(win.id)}
          >
            <span aria-hidden="true">&#8211;</span>
          </button>
          <button
            type="button"
            className={s.control}
            aria-label={win.maximized ? 'Restore' : 'Maximize'}
            onPointerDown={stopDrag}
            onClick={() => toggleMaximize(win.id, measureWorkspace())}
          >
            <span aria-hidden="true">{win.maximized ? '▢' : '□'}</span>
          </button>
          <button
            type="button"
            className={`${s.control} ${s.close}`}
            aria-label="Close"
            onPointerDown={stopDrag}
            onClick={() => closeWindow(win.id)}
          >
            <span aria-hidden="true">&#215;</span>
          </button>
        </div>
      </div>

      <div className={s.body}>{children}</div>

      {/* Resize handles hide themselves when the window is maximized. */}
      {!win.maximized && (
        <ResizeHandles win={win} workspaceRef={workspaceRef} />
      )}

      {menu && (
        <WindowContextMenu
          x={menu.x}
          y={menu.y}
          maximized={win.maximized}
          // win.workspace comes from the PROP (not a store selector), so the
          // memo'd Window keeps its re-render isolation — it never reads
          // activeWorkspace. moveWindowToWorkspace is a stable action ref.
          currentWorkspace={win.workspace}
          onMoveToWorkspace={(n) => {
            moveWindowToWorkspace(win.id, n)
            closeMenu()
          }}
          onClose={() => {
            closeMenu()
            closeWindow(win.id)
          }}
          onMinimize={() => {
            minimizeWindow(win.id)
            closeMenu()
          }}
          onToggleMaximize={() => {
            toggleMaximize(win.id, measureWorkspace())
            closeMenu()
          }}
          onDismiss={closeMenu}
        />
      )}
    </div>
  )
}

export const Window = memo(WindowImpl)
