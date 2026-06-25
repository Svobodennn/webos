import { useOSStore } from '../os/store'
import { WORKSPACE_INDICES } from '../os/workspaces'
import s from './WorkspaceSwitcher.module.css'

/**
 * WorkspaceSwitcher — the TopBar control for the virtual-desktops feature.
 *
 * Four buttons (one per workspace). The active one is highlighted (accent
 * border + brighter text, NOT colour alone — aria-current carries it for AT),
 * and any workspace that holds at least one window (minimized included) shows a
 * filled dot so you can see at a glance which desktops are occupied.
 *
 * Re-render isolation: this subscribes ONLY to its own slices —
 * activeWorkspace, a stable occupancy bitmask derived inside the selector, and
 * the switchWorkspace action. It does not touch the memo'd Window tree, and
 * because it subscribes here (not in TopBar) the TopBar's own re-render surface
 * does not grow.
 */
export function WorkspaceSwitcher() {
  const active = useOSStore((st) => st.activeWorkspace)
  const switchWorkspace = useOSStore((st) => st.switchWorkspace)
  // Derive a STABLE number (bitmask) inside the selector so identical occupancy
  // never triggers a re-render — returning a fresh Set/array would, since zustand
  // compares by reference. Bit n set => workspace n holds at least one window.
  const occupiedMask = useOSStore((st) =>
    st.windows.reduce((mask, w) => mask | (1 << w.workspace), 0),
  )

  return (
    <div className={s.switcher} role="group" aria-label="Workspaces">
      {WORKSPACE_INDICES.map((n) => {
        const isActive = active === n
        const isOccupied = (occupiedMask >> n) & 1 ? true : false
        return (
          <button
            key={n}
            type="button"
            className={s.ws}
            aria-label={`Workspace ${n + 1}`}
            aria-current={isActive ? 'true' : undefined}
            data-active={isActive}
            data-occupied={isOccupied}
            onClick={() => switchWorkspace(n)}
          >
            <span aria-hidden="true">{n + 1}</span>
          </button>
        )
      })}
    </div>
  )
}
