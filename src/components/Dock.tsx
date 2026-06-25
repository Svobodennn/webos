import { useOSStore } from '../os/store'
import type { WindowInstance } from '../os/types'
import { APPS } from '../os/apps'
import s from './Dock.module.css'

/**
 * Dock — the single bridge between the static APPS registry (the launcher) and
 * the live store (open-state indicators + restore behaviour). No extra state.
 *
 * Click behaves like a real OS:
 *  - no windows for this app  -> open one,
 *  - all minimized            -> restore one,
 *  - focused one is on top    -> minimize it,
 *  - otherwise                -> focus the top-most.
 * singleInstance apps are safe because store.openApp already focuses/restores
 * the existing window.
 */
export function Dock() {
  const windows = useOSStore((st) => st.windows)
  const activeWorkspace = useOSStore((st) => st.activeWorkspace)
  const focusedId = useOSStore((st) => st.focusedId)
  const openApp = useOSStore((st) => st.openApp)
  const focusWindow = useOSStore((st) => st.focusWindow)
  const minimizeWindow = useOSStore((st) => st.minimizeWindow)
  const restoreWindow = useOSStore((st) => st.restoreWindow)

  const handleClick = (appWindows: WindowInstance[], openIndex: number) => {
    const openWins = appWindows
    if (openWins.length === 0) {
      openApp(APPS[openIndex])
      return
    }
    const visible = openWins.filter((w) => !w.minimized)
    if (visible.length === 0) {
      const min = openWins.find((w) => w.minimized)
      if (min) restoreWindow(min.id)
      return
    }
    const top = visible.reduce((a, b) => (a.zIndex > b.zIndex ? a : b))
    if (top.id === focusedId) minimizeWindow(top.id)
    else focusWindow(top.id)
  }

  return (
    <nav className={s.dock} aria-label="Applications">
      {APPS.map((app, i) => {
        // Indicators reflect the ACTIVE workspace only — a window living on
        // another desktop shouldn't light up this desktop's dock. openApp opens
        // onto the active workspace, and for a singleInstance app that already
        // exists elsewhere, openApp's restoreWindow switches to its desktop.
        const openWins = windows.filter(
          (w) => w.appId === app.id && w.workspace === activeWorkspace,
        )
        const hasOpen = openWins.length > 0
        const anyVisible = openWins.some((w) => !w.minimized)
        const isFocused = openWins.some((w) => w.id === focusedId)

        // Indicator strength: focused = solid, open+visible = dim, only
        // minimized = dimmest. Open-state also reads as the dot's presence, so
        // colour is never the sole signal (a11y).
        const indicator = !hasOpen
          ? 'none'
          : isFocused
            ? 'focused'
            : anyVisible
              ? 'open'
              : 'minimized'

        return (
          <button
            key={app.id}
            type="button"
            className={s.appBtn}
            aria-label={app.title}
            title={app.title}
            onClick={() => handleClick(openWins, i)}
          >
            <span className={s.glyph} aria-hidden="true">
              {app.icon}
            </span>
            <span className={s.dot} data-state={indicator} aria-hidden="true" />
          </button>
        )
      })}
    </nav>
  )
}
