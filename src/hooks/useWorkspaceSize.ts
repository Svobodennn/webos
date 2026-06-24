import { useEffect, useState } from 'react'
import type { RefObject } from 'react'
import type { Size } from '../os/types'

/**
 * useWorkspaceSize — tracks the live size of the workspace element with a
 * ResizeObserver. The returned Size feeds the drag/resize clamps and the
 * maximize-tracks-viewport effect in Desktop.
 *
 * Note: for fresh-on-call geometry (title double-click, maximize buttons) the
 * shell reads workspaceRef.current.clientWidth/Height directly instead of this
 * state, so the measured screen is never stale at the moment of the gesture.
 */
export function useWorkspaceSize(ref: RefObject<HTMLElement>): Size {
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })

  useEffect(() => {
    const el = ref.current
    if (!el) return

    // Seed immediately so the first paint already has real numbers.
    setSize({ width: el.clientWidth, height: el.clientHeight })

    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const box = entry.contentRect
        setSize({ width: Math.round(box.width), height: Math.round(box.height) })
      }
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [ref])

  return size
}
