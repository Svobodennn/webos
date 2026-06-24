import type { RefObject } from 'react'
import { useOSStore } from '../os/store'
import { clampWindowPosition, clampWindowSize } from '../os/geometry'
import type { Size, WindowInstance } from '../os/types'

/**
 * useWindowKeyboard — keyboard affordances for the focused window
 * (keyboard-context feature). Wired through Window's existing onKeyDown (the
 * window root has DOM focus when focused), so there is NO document listener.
 *
 *  - Cmd/Ctrl+W       -> close (works even inside text fields)
 *  - Arrow keys       -> move by STEP px (clamped to the workspace)
 *  - Shift+Arrow      -> resize the right/bottom edge by STEP px (position fixed,
 *                        so no N/W anchoring subtlety), clamped to minSize + dock
 *
 * Guards that keep this from breaking existing behaviour:
 *  - Escape is NOT handled here — Window.tsx keeps its close-on-Escape branch.
 *  - Inside an input/textarea/select/contentEditable, arrows are NOT stolen (the
 *    text caret keeps them); Cmd/Ctrl+W still closes regardless.
 *  - A maximized window ignores move/resize (consistent with useDrag/useResize).
 *  - One store write per keypress — no RAF needed (discrete steps, not a stream).
 */

/** Pixels moved/resized per arrow press. */
const STEP = 16

/** True when the event target is a text-entry control we must not hijack. */
function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true
  return target.isContentEditable
}

export function useWindowKeyboard(
  win: WindowInstance,
  workspaceRef: RefObject<HTMLElement>,
): { onKeyDown: (e: React.KeyboardEvent) => void } {
  const moveWindow = useOSStore((st) => st.moveWindow)
  const resizeWindow = useOSStore((st) => st.resizeWindow)
  const closeWindow = useOSStore((st) => st.closeWindow)

  const onKeyDown = (e: React.KeyboardEvent) => {
    // Close shortcut — allowed even from inside a text field.
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'w') {
      e.preventDefault() // browser would otherwise close the tab
      closeWindow(win.id)
      return
    }

    const isArrow =
      e.key === 'ArrowUp' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowRight'
    if (!isArrow) return

    // Don't steal arrows from text entry, and never move/resize a maximized win.
    if (isTextEntry(e.target)) return
    if (win.maximized) return

    const el = workspaceRef.current
    const workspace: Size = {
      width: el?.clientWidth ?? 0,
      height: el?.clientHeight ?? 0,
    }

    e.preventDefault() // stop the arrow from scrolling the workspace

    if (e.shiftKey) {
      // Resize via the right/bottom edge; position stays put.
      let width = win.size.width
      let height = win.size.height
      if (e.key === 'ArrowRight') width += STEP
      else if (e.key === 'ArrowLeft') width -= STEP
      else if (e.key === 'ArrowDown') height += STEP
      else if (e.key === 'ArrowUp') height -= STEP

      const next = clampWindowSize(
        { width, height },
        win.position,
        win.minSize,
        workspace,
      )
      resizeWindow(win.id, next)
      return
    }

    // Move.
    let { x, y } = win.position
    if (e.key === 'ArrowRight') x += STEP
    else if (e.key === 'ArrowLeft') x -= STEP
    else if (e.key === 'ArrowDown') y += STEP
    else if (e.key === 'ArrowUp') y -= STEP

    const next = clampWindowPosition({ x, y }, win.size, workspace)
    moveWindow(win.id, next)
  }

  return { onKeyDown }
}
