import { useLayoutEffect, useRef, useState } from 'react'
import { useOSStore } from '../os/store'
import { dockReserve } from '../os/geometry'
import type { WindowInstance } from '../os/types'
import { APP_BY_ID } from '../os/apps'
import { useWorkspaceSize } from '../hooks/useWorkspaceSize'
import { useGlobalHotkey } from '../hooks/useGlobalHotkey'
import { useWorkspaceHotkeys } from '../hooks/useWorkspaceHotkeys'
import { TopBar } from './TopBar'
import { Dock } from './Dock'
import { Window } from './Window'
import { SnapOverlay } from './SnapOverlay'
import { Spotlight } from './Spotlight'
import s from './Desktop.module.css'

/**
 * Desktop — the full-viewport shell.
 *
 * Layout is a CSS grid: row 1 is the fixed-height top bar, row 2 the
 * workspace. The wallpaper is applied to THIS root via a data attribute, so the
 * single React subtree that owns it re-renders live when setWallpaper runs.
 *
 * Spotlight (spotlight feature) is owned HERE — at the Desktop root, a sibling
 * of TopBar/Workspace — not inside Workspace. Workspace is position:relative +
 * overflow:hidden, which clips and creates a stacking context; a modal palette
 * must sit above all chrome, so it lives at the root. Cmd/Ctrl+K toggles it.
 */
export function Desktop() {
  const wallpaper = useOSStore((st) => st.wallpaper)
  const setContextMenuOpen = useOSStore((st) => st.setContextMenuOpen)
  const [spotlightOpen, setSpotlightOpen] = useState(false)

  useGlobalHotkey({ key: 'k', meta: true, ctrl: true }, (e) => {
    // The browser would steal Cmd/Ctrl+K for the address bar otherwise.
    e.preventDefault()
    // Close any open window context menu first so the two overlays are never
    // open at once — that ambiguity is what made a single Escape close the wrong
    // surface (Spotlight is visually on top but the menu's capture-phase Escape
    // listener fired first). Mutual exclusivity removes the conflict at its root.
    setContextMenuOpen(false)
    setSpotlightOpen((o) => !o)
  })

  // Cmd/Ctrl+1..4 switch desktops; Cmd/Ctrl+Shift+1..4 move the focused window.
  // A fixed, non-conditional set of useGlobalHotkey calls lives inside the hook.
  useWorkspaceHotkeys()

  return (
    <div className={s.desktop} data-wallpaper={wallpaper}>
      <TopBar onOpenSpotlight={() => setSpotlightOpen(true)} />
      <Workspace />
      {spotlightOpen && <Spotlight onClose={() => setSpotlightOpen(false)} />}
    </div>
  )
}

/**
 * Workspace — the positioning context for absolutely-placed windows. It owns
 * workspaceRef (used by every drag/resize clamp and maximize measurement) and
 * renders the Dock as a fixed overlay so windows can pass behind it.
 *
 * SnapOverlay (snap-tile feature) is rendered here as a SIBLING of the windows
 * (not inside any Window) so the memo'd Window tree never re-renders when the
 * snap preview changes.
 */
function Workspace() {
  const workspaceRef = useRef<HTMLDivElement>(null)
  const size = useWorkspaceSize(workspaceRef)

  const windows = useOSStore((st) => st.windows)
  const activeWorkspace = useOSStore((st) => st.activeWorkspace)
  const resizeWindow = useOSStore((st) => st.resizeWindow)

  // Keep maximized windows glued to the workspace as it resizes. This runs the
  // per-window resizeWindow so only those windows re-render (prop pattern).
  // The maximized height reserves the dock band, matching toggleMaximize so the
  // two height sources never disagree (no 1-frame jitter).
  //
  // useLayoutEffect (not useEffect): useWorkspaceSize seeds `size` synchronously
  // before paint, so on a session restored to a SMALLER viewport this re-fit of
  // a persisted-maximized window commits in the same pre-paint pass — the stale
  // (larger) absolute size never reaches the screen (it would otherwise flash
  // for one frame, clipped by the workspace's overflow:hidden).
  useLayoutEffect(() => {
    if (size.width === 0 || size.height === 0) return
    for (const w of windows) {
      if (!w.maximized) continue
      const maxHeight = Math.max(w.minSize.height, size.height - dockReserve())
      if (w.size.width === size.width && w.size.height === maxHeight) continue
      resizeWindow(w.id, { width: size.width, height: maxHeight }, { x: 0, y: 0 })
    }
    // We intentionally depend on size only; window churn is handled by the
    // guard above (already-correct windows are skipped, so this is cheap).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size.width, size.height])

  return (
    <div className={s.workspace} ref={workspaceRef}>
      {windows
        .filter((w) => w.workspace === activeWorkspace && !w.minimized)
        .map((w) => (
          <Window key={w.id} win={w} workspaceRef={workspaceRef}>
            {renderApp(w)}
          </Window>
        ))}

      <SnapOverlay />

      <Dock />
    </div>
  )
}

/** Mount the app component for a window, degrading gracefully if unknown. */
function renderApp(win: WindowInstance) {
  const def = APP_BY_ID.get(win.appId)
  if (!def) {
    return <div className={s.unknown}>Unknown app: {win.appId}</div>
  }
  const Component = def.component
  return <Component windowId={win.id} />
}
