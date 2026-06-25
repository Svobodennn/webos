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
 *
 * Digit matching: when `key` is a single digit ('0'..'9') we ALSO accept the
 * physical-key match via `e.code` ('Digit1' etc.). This is what makes
 * Cmd/Ctrl+Shift+1 work — with Shift held, `e.key` for the top-row digit is the
 * shifted symbol ('!'), so a pure `e.key` compare would miss it, whereas
 * `e.code` is layout-stable. Letter/arrow hotkeys are unaffected.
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
    // A single digit hotkey ('1'..'9','0') also matches its physical key code
    // ('Digit1' …) so Shift-combos (where e.key becomes the shifted symbol)
    // still register. Non-digit keys keep the plain case-insensitive e.key match.
    const isDigit = key.length === 1 && key >= '0' && key <= '9'
    const onKeyDown = (e: KeyboardEvent) => {
      const keyMatch = e.key.toLowerCase() === key.toLowerCase()
      const codeMatch = isDigit && e.code === `Digit${key}`
      if (!keyMatch && !codeMatch) return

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
