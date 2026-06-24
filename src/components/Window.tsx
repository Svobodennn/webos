import { memo, useEffect, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { useOSStore } from '../os/store'
import type { Size, WindowInstance } from '../os/types'
import { useDrag } from '../hooks/useDrag'
import { ResizeHandles } from './ResizeHandles'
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
 */
function WindowImpl({ win, workspaceRef, children }: WindowProps) {
  const focusedId = useOSStore((st) => st.focusedId)
  const focusWindow = useOSStore((st) => st.focusWindow)
  const closeWindow = useOSStore((st) => st.closeWindow)
  const minimizeWindow = useOSStore((st) => st.minimizeWindow)
  const toggleMaximize = useOSStore((st) => st.toggleMaximize)

  const { onPointerDown } = useDrag(win, workspaceRef)

  const rootRef = useRef<HTMLDivElement>(null)
  const focused = win.id === focusedId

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

  // Escape closes the focused window — a real keyboard affordance for the
  // control that pointer users reach via the close button.
  const onKeyDown = (e: React.KeyboardEvent) => {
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
    </div>
  )
}

export const Window = memo(WindowImpl)
