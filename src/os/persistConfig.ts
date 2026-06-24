import { createJSONStorage } from 'zustand/middleware'
import type { PersistOptions } from 'zustand/middleware'
import type { OSState } from './store'
import type { WindowId, WindowInstance } from './types'
import {
  PERSIST_KEY,
  PERSIST_VERSION,
  createDebouncedLocalStorage,
} from './persistStorage'

/**
 * persist middleware options for the desktop session, kept in one place so the
 * whitelist (partialize) has a single visible source of truth.
 *
 * What is persisted (the EXPLICIT allowlist below). Anything not listed here is
 * automatically excluded — most importantly `snapPreview`, which is transient
 * drag-preview state and must never round-trip through storage.
 *
 * The `windowSeq` bridge: the monotonic window-id counter lives as a MODULE
 * variable inside store.ts (not store state), so persist cannot see it. We carry
 * it across reloads via the `__seq` field: written from getSeq() in partialize,
 * restored via setSeq() in merge. This keeps freshly opened windows from reusing
 * an id that a restored window already holds (which would collide React keys).
 */

/** The exact serialized slice of OSState we round-trip through localStorage. */
export interface PersistedSession {
  windows: WindowInstance[]
  focusedId: WindowId | null
  topZ: number
  wallpaper: string
  /** Bridged module-level windowSeq counter (NOT part of OSState). */
  __seq: number
}

/**
 * Structural validator for a single persisted window. A malformed entry (an
 * older/different build, a hand-edited localStorage value, or a truncated-yet-
 * still-valid payload) that drops position/size/minSize/etc. would otherwise
 * reach React and throw `Cannot read properties of undefined` on the very first
 * render — white-screening the whole desktop with no recovery path (the bad
 * value is re-read on every reload). Dropping just the bad windows keeps the
 * rest of the session usable. Every field read in a hot render path is checked.
 */
function isValidWindow(w: unknown): w is WindowInstance {
  if (typeof w !== 'object' || w === null) return false
  const x = w as Record<string, unknown>
  const pos = x.position as Record<string, unknown> | undefined
  const sz = x.size as Record<string, unknown> | undefined
  const min = x.minSize as Record<string, unknown> | undefined
  return (
    typeof x.id === 'string' &&
    typeof x.appId === 'string' &&
    typeof x.title === 'string' &&
    typeof x.icon === 'string' &&
    !!pos &&
    typeof pos.x === 'number' &&
    typeof pos.y === 'number' &&
    !!sz &&
    typeof sz.width === 'number' &&
    typeof sz.height === 'number' &&
    !!min &&
    typeof min.width === 'number' &&
    typeof min.height === 'number' &&
    typeof x.zIndex === 'number'
  )
}

/** Highest numeric N across `win-N` ids, ignoring malformed ids; 0 if none. */
function maxNumericId(windows: WindowInstance[]): number {
  let max = 0
  for (const w of windows) {
    const n = Number.parseInt(String(w.id).replace(/^win-/, ''), 10)
    if (Number.isFinite(n) && n > max) max = n
  }
  return max
}

export function makePersistOptions(
  getSeq: () => number,
  setSeq: (n: number) => void,
): PersistOptions<OSState, PersistedSession> {
  return {
    name: PERSIST_KEY,
    version: PERSIST_VERSION,
    storage: createJSONStorage<PersistedSession>(() =>
      createDebouncedLocalStorage(),
    ),

    // EXPLICIT allowlist. snapPreview + all transient/React-local state stays out.
    partialize: (s) => ({
      windows: s.windows,
      focusedId: s.focusedId,
      topZ: s.topZ,
      wallpaper: s.wallpaper,
      __seq: getSeq(),
    }),

    // Defensive merge: tolerate corrupt / partial payloads, and restore the
    // module-level windowSeq so new windows never collide with restored ones.
    merge: (persisted, current) => {
      const p = (persisted ?? {}) as Partial<PersistedSession>
      // Validate every persisted window and drop the malformed ones, so a single
      // structurally-incomplete entry can't take down the whole shell. The same
      // filtered array also feeds maxNumericId (which tolerates odd ids anyway).
      const windows = (Array.isArray(p.windows) ? p.windows : []).filter(
        isValidWindow,
      )
      const seqFromField = Number.isFinite(p.__seq as number)
        ? (p.__seq as number)
        : 0
      setSeq(Math.max(seqFromField, maxNumericId(windows)))
      return {
        ...current,
        windows,
        focusedId: p.focusedId ?? null,
        topZ: Number.isFinite(p.topZ as number) ? (p.topZ as number) : 0,
        wallpaper:
          typeof p.wallpaper === 'string' ? p.wallpaper : current.wallpaper,
      }
    },

    // v1 baseline: nothing to transform yet. Future shape changes branch on _v.
    migrate: (state, _v) => state as PersistedSession,
  }
}
