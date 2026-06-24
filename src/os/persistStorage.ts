import type { StateStorage } from 'zustand/middleware'

/**
 * Debounced, SSR/quota-guarded localStorage adapter for the persist middleware
 * (session persistence feature).
 *
 * Why a custom StateStorage instead of plain localStorage:
 *  - Debounce: dragging/resizing fires resizeWindow/moveWindow many times a
 *    second. Writing the whole session JSON on every store mutation would hammer
 *    localStorage, so setItem is coalesced to one write per `delayMs`.
 *  - Flush on unload: a debounced write could be lost if the tab is hidden or
 *    closed inside the debounce window. We flush the pending value SYNCHRONOUSLY
 *    on `pagehide` and `visibilitychange -> hidden` (the reliable mobile/desktop
 *    pair — `beforeunload` is unreliable on mobile). Mirrors NotesApp's flush.
 *  - try/catch everywhere: private mode / quota / sandboxed contexts throw; we
 *    degrade silently (the session simply isn't persisted) instead of crashing.
 *  - SSR: when there is no window we return a no-op stub so importing the store
 *    on the server never touches localStorage.
 */

/** The single localStorage key the whole desktop session lives under. */
export const PERSIST_KEY = 'webos:session'

/** Bump when the persisted shape changes incompatibly (drives migrate()). */
export const PERSIST_VERSION = 1

const DEFAULT_DELAY_MS = 250

/** A localStorage StateStorage that batches writes and flushes them on unload. */
export function createDebouncedLocalStorage(
  delayMs: number = DEFAULT_DELAY_MS,
): StateStorage {
  // SSR / non-DOM: hand back a no-op so persist hydrates to defaults and never
  // attempts storage access.
  if (typeof window === 'undefined') {
    return {
      getItem: () => null,
      setItem: () => undefined,
      removeItem: () => undefined,
    }
  }

  // The latest value awaiting a flush, keyed by storage name (the middleware
  // only ever writes one key, but keep it correct for multiple).
  let pendingName: string | null = null
  let pendingValue: string | null = null
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    if (pendingName === null || pendingValue === null) return
    try {
      window.localStorage.setItem(pendingName, pendingValue)
    } catch {
      /* quota / private mode — drop silently, state still lives in memory */
    }
    pendingName = null
    pendingValue = null
  }

  // Synchronous flush on the two events that reliably fire before teardown.
  window.addEventListener('pagehide', flush)
  window.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flush()
  })

  return {
    getItem: (name) => {
      try {
        return window.localStorage.getItem(name)
      } catch {
        return null
      }
    },
    setItem: (name, value) => {
      pendingName = name
      pendingValue = value
      if (timer !== null) clearTimeout(timer)
      timer = setTimeout(flush, delayMs)
    },
    removeItem: (name) => {
      // A removal must beat any queued write, so cancel the pending flush.
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
      pendingName = null
      pendingValue = null
      try {
        window.localStorage.removeItem(name)
      } catch {
        /* ignore */
      }
    },
  }
}
