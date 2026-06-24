import { useEffect, useRef } from 'react'

/**
 * useGlobalHotkey — bind a single document-level keydown shortcut with proper
 * add/removeEventListener cleanup (same discipline as useWorkspaceSize).
 *
 * The handler is held in a ref and the effect binds the listener ONCE, so a new
 * handler identity on every render does not re-bind (StrictMode double-mount is
 * harmless: the cleanup removes the first listener before the second attaches).
 *
 * `meta` and `ctrl` are treated as "either" when both are requested — i.e.
 * { meta:true, ctrl:true } matches Cmd (mac) OR Ctrl (win/linux). When only one
 * is set, exactly that modifier is required.
 */
export interface Hotkey {
  key: string
  meta?: boolean
  ctrl?: boolean
  shift?: boolean
}

export function useGlobalHotkey(
  hotkey: Hotkey,
  handler: (e: KeyboardEvent) => void,
  opts?: { capture?: boolean },
): void {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  const { key, meta, ctrl, shift } = hotkey
  const capture = opts?.capture ?? false

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== key.toLowerCase()) return

      // Modifier matching:
      //  - both meta & ctrl requested -> Cmd OR Ctrl satisfies it
      //  - only one requested        -> that specific modifier must be down
      if (meta && ctrl) {
        if (!e.metaKey && !e.ctrlKey) return
      } else {
        if (meta && !e.metaKey) return
        if (ctrl && !e.ctrlKey) return
      }
      if (shift !== undefined && e.shiftKey !== shift) return

      handlerRef.current(e)
    }

    document.addEventListener('keydown', onKeyDown, capture)
    return () => document.removeEventListener('keydown', onKeyDown, capture)
  }, [key, meta, ctrl, shift, capture])
}
