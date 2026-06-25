import { useOSStore } from '../os/store'
import { useGlobalHotkey } from './useGlobalHotkey'

/**
 * useWorkspaceHotkeys — desktop-level shortcuts for the virtual-desktops
 * feature (bound at the Desktop root).
 *
 *  - Cmd/Ctrl+1..4        -> switchWorkspace(0..3)
 *  - Cmd/Ctrl+Shift+1..4  -> move the focused window to workspace 0..3
 *
 * Rules of Hooks: the number of useGlobalHotkey calls must be CONSTANT across
 * renders, so these are written as a fixed, unrolled sequence of eight calls
 * rather than a .map over WORKSPACE_INDICES (which would make the hook count
 * vary if the count ever changed mid-session).
 *
 * Why `shift: false` is explicit on the switch bindings: useGlobalHotkey treats
 * `shift === undefined` as "don't care", so a switch binding without it would
 * ALSO fire on Cmd/Ctrl+Shift+N and double-trigger alongside the move binding.
 * Pinning shift:false on switch and shift:true on move keeps the two disjoint.
 *
 * Each handler calls e.preventDefault() so the browser doesn't hijack
 * Cmd/Ctrl+number (tab switching / zoom on some platforms).
 */
export function useWorkspaceHotkeys(): void {
  const switchWorkspace = useOSStore((st) => st.switchWorkspace)
  const moveWindowToWorkspace = useOSStore((st) => st.moveWindowToWorkspace)
  // Read focusedId via getState() inside the handler (below) rather than
  // subscribing, so this hook never re-renders Desktop on focus changes.

  // --- Switch (Cmd/Ctrl+1..4) ---
  useGlobalHotkey({ key: '1', meta: true, ctrl: true, shift: false }, (e) => {
    e.preventDefault()
    switchWorkspace(0)
  })
  useGlobalHotkey({ key: '2', meta: true, ctrl: true, shift: false }, (e) => {
    e.preventDefault()
    switchWorkspace(1)
  })
  useGlobalHotkey({ key: '3', meta: true, ctrl: true, shift: false }, (e) => {
    e.preventDefault()
    switchWorkspace(2)
  })
  useGlobalHotkey({ key: '4', meta: true, ctrl: true, shift: false }, (e) => {
    e.preventDefault()
    switchWorkspace(3)
  })

  // --- Move focused window (Cmd/Ctrl+Shift+1..4) ---
  useGlobalHotkey({ key: '1', meta: true, ctrl: true, shift: true }, (e) => {
    e.preventDefault()
    const id = useOSStore.getState().focusedId
    if (id) moveWindowToWorkspace(id, 0)
  })
  useGlobalHotkey({ key: '2', meta: true, ctrl: true, shift: true }, (e) => {
    e.preventDefault()
    const id = useOSStore.getState().focusedId
    if (id) moveWindowToWorkspace(id, 1)
  })
  useGlobalHotkey({ key: '3', meta: true, ctrl: true, shift: true }, (e) => {
    e.preventDefault()
    const id = useOSStore.getState().focusedId
    if (id) moveWindowToWorkspace(id, 2)
  })
  useGlobalHotkey({ key: '4', meta: true, ctrl: true, shift: true }, (e) => {
    e.preventDefault()
    const id = useOSStore.getState().focusedId
    if (id) moveWindowToWorkspace(id, 3)
  })
}
