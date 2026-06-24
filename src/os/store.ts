import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clampWindowPosition, clampWindowSize, dockReserve } from './geometry'
import { makePersistOptions } from './persistConfig'
import type { SnapRect, SnapZone } from './snap'
import type { AppDefinition, Size, Vec2, WindowId, WindowInstance } from './types'

const DEFAULT_MIN_SIZE: Size = { width: 240, height: 160 }
const CASCADE_STEP = 28

let windowSeq = 0
function nextWindowId(): WindowId {
  windowSeq += 1
  return `win-${windowSeq}`
}

/**
 * windowSeq bridge for the persist layer. windowSeq is a MODULE variable, not
 * store state, so persist cannot serialize it directly; persistConfig reads it
 * via getWindowSeq (partialize) and restores it via setWindowSeq (merge).
 *
 * setWindowSeq is monotonic — it only ever moves the counter FORWARD — so a
 * StrictMode double-mount (merge running twice) cannot corrupt it, and freshly
 * opened windows after a reload never reuse a restored window's id.
 */
export function getWindowSeq(): number {
  return windowSeq
}
export function setWindowSeq(n: number): void {
  if (Number.isFinite(n) && n > windowSeq) windowSeq = n
}

/**
 * The id of the visible (non-minimized) window with the highest zIndex — i.e.
 * the next window that should receive focus when the current one closes or
 * minimizes. Returns null when nothing visible remains.
 */
function topVisibleId(windows: WindowInstance[]): WindowId | null {
  const visible = windows.filter((w) => !w.minimized)
  if (visible.length === 0) return null
  return visible.reduce((a, b) => (a.zIndex > b.zIndex ? a : b)).id
}

/**
 * The single source of truth for the desktop: every open window, the focus
 * stack (via a monotonic `topZ` counter) and ambient state like the wallpaper.
 *
 * Geometry note: window `position` is relative to the *workspace* — the area
 * below the top bar — so `toggleMaximize` snapping to `{x:0, y:0}` lands flush
 * under the bar, not under the screen edge.
 *
 * Persistence: the store is wrapped in the persist middleware (see
 * persistConfig). Only an EXPLICIT allowlist (windows/focusedId/topZ/wallpaper +
 * the windowSeq bridge) is saved; `snapPreview` is transient and therefore never
 * persisted.
 *
 * Snap: `snapPreview` is a transient field that drives SnapOverlay only. It
 * carries the already-clamped target RECT (not just the zone) so the overlay
 * renders byte-for-byte the rect the commit will use — single source of truth.
 * It is set during a drag-to-edge and cleared when the gesture ends; it must NOT
 * be persisted (and isn't — it's absent from the allowlist).
 */
export interface OSState {
  windows: WindowInstance[]
  focusedId: WindowId | null
  /** Monotonic stacking counter; the focused window always gets the top value. */
  topZ: number
  wallpaper: string
  /** Transient: the snap target rect currently previewed during a drag (not persisted). */
  snapPreview: SnapRect | null
  /**
   * Transient: whether a window title-bar context menu is currently open. Used
   * to enforce mutual exclusivity with Spotlight (opening Spotlight closes any
   * open context menu) so a single Escape never targets the wrong surface. Not
   * persisted.
   */
  contextMenuOpen: boolean

  openApp: (app: AppDefinition) => void
  closeWindow: (id: WindowId) => void
  focusWindow: (id: WindowId) => void
  moveWindow: (id: WindowId, position: Vec2) => void
  resizeWindow: (id: WindowId, size: Size, position?: Vec2) => void
  minimizeWindow: (id: WindowId) => void
  restoreWindow: (id: WindowId) => void
  toggleMinimize: (id: WindowId) => void
  toggleMaximize: (id: WindowId, screen: Size) => void
  setWallpaper: (wallpaper: string) => void
  /** Transient preview setter (snap-tile); no-ops when the rect is unchanged. */
  setSnapPreview: (rect: SnapRect | null) => void
  /** Commit a drag-snap: take the target rect, storing restore geometry. */
  snapWindow: (id: WindowId, rect: SnapRect, zone: SnapZone) => void
  /** Transient context-menu-open setter; no-ops when unchanged. */
  setContextMenuOpen: (open: boolean) => void
}

export const useOSStore = create<OSState>()(
  persist(
    (set, get) => ({
      windows: [],
      focusedId: null,
      topZ: 0,
      wallpaper: 'aurora',
      snapPreview: null,
      contextMenuOpen: false,

      openApp: (app) => {
        const state = get()
        if (app.singleInstance) {
          const existing = state.windows.find((w) => w.appId === app.id)
          if (existing) {
            get().restoreWindow(existing.id)
            return
          }
        }
        const id = nextWindowId()
        const z = state.topZ + 1
        const offset = (state.windows.length % 6) * CASCADE_STEP
        const win: WindowInstance = {
          id,
          appId: app.id,
          title: app.title,
          icon: app.icon,
          position: { x: 64 + offset, y: 48 + offset },
          size: { ...app.defaultSize },
          minSize: app.minSize ?? DEFAULT_MIN_SIZE,
          zIndex: z,
          minimized: false,
          maximized: false,
        }
        set({ windows: [...state.windows, win], focusedId: id, topZ: z })
      },

      closeWindow: (id) => {
        const wasFocused = get().focusedId === id
        set((s) => ({
          windows: s.windows.filter((w) => w.id !== id),
          focusedId: s.focusedId === id ? null : s.focusedId,
        }))
        // Promote the next top-most visible window so the desktop never lingers
        // with no focused window (focusWindow handles the zIndex/topZ bump).
        if (wasFocused) {
          const next = topVisibleId(get().windows)
          if (next) get().focusWindow(next)
        }
      },

      focusWindow: (id) =>
        set((s) => {
          if (s.focusedId === id && s.windows.find((w) => w.id === id)?.zIndex === s.topZ) {
            return s
          }
          const z = s.topZ + 1
          return {
            focusedId: id,
            topZ: z,
            windows: s.windows.map((w) => (w.id === id ? { ...w, zIndex: z } : w)),
          }
        }),

      moveWindow: (id, position) =>
        set((s) => ({
          windows: s.windows.map((w) => (w.id === id ? { ...w, position } : w)),
        })),

      resizeWindow: (id, size, position) =>
        set((s) => ({
          windows: s.windows.map((w) =>
            w.id === id ? { ...w, size, position: position ?? w.position } : w,
          ),
        })),

      minimizeWindow: (id) => {
        const wasFocused = get().focusedId === id
        set((s) => ({
          windows: s.windows.map((w) => (w.id === id ? { ...w, minimized: true } : w)),
          focusedId: s.focusedId === id ? null : s.focusedId,
        }))
        // The just-minimized window is now `minimized:true`, so topVisibleId skips
        // it and we focus the next visible window underneath it.
        if (wasFocused) {
          const next = topVisibleId(get().windows)
          if (next) get().focusWindow(next)
        }
      },

      restoreWindow: (id) => {
        set((s) => ({
          windows: s.windows.map((w) => (w.id === id ? { ...w, minimized: false } : w)),
        }))
        get().focusWindow(id)
      },

      toggleMinimize: (id) => {
        const w = get().windows.find((x) => x.id === id)
        if (!w) return
        if (w.minimized) get().restoreWindow(id)
        else get().minimizeWindow(id)
      },

      toggleMaximize: (id, screen) =>
        set((s) => ({
          windows: s.windows.map((w) => {
            if (w.id !== id) return w
            if (w.maximized && w.restore) {
              // Clamp restore geometry to the LIVE workspace before applying it.
              // The stored rect may be from a larger display/viewport (persistence
              // + a smaller reopen), and the raw value can land the window
              // off-screen — the same "never lost" bounds useDrag enforces. Clamp
              // position first, then size relative to the clamped position so the
              // window is both reachable and not overflowing the smaller workspace.
              const position = clampWindowPosition(
                w.restore.position,
                w.restore.size,
                screen,
              )
              const size = clampWindowSize(
                w.restore.size,
                position,
                w.minSize,
                screen,
              )
              return {
                ...w,
                maximized: false,
                position,
                size,
                restore: undefined,
              }
            }
            return {
              ...w,
              maximized: true,
              restore: { position: w.position, size: w.size },
              position: { x: 0, y: 0 },
              // Reserve the dock band so a maximized window never hides behind it.
              size: {
                width: screen.width,
                height: Math.max(w.minSize.height, screen.height - dockReserve()),
              },
            }
          }),
        })),

      setWallpaper: (wallpaper) => set({ wallpaper }),

      // Skip the write only when clearing an already-null preview; otherwise the
      // caller (useDrag) only invokes this on an actual zone change, so a write
      // per change is correct and cheap.
      setSnapPreview: (rect) =>
        set((s) => (s.snapPreview === null && rect === null ? s : { snapPreview: rect })),

      // Commit a drag-snap. Stores `restore` (the geometry to return to) the
      // first time the window leaves its free-floating position, of the same
      // shape toggleMaximize uses; rect is already clamped to minSize by snap.ts,
      // so no re-clamp here. `maximized` is set only for the top-edge (full) zone
      // so the Desktop resize-tracking effect keeps it glued to the workspace.
      //
      // Note on un-maximize semantics: for the 'maximize' zone (maximized:true) a
      // later Restore returns to this pre-snap geometry. For the half/quarter
      // zones (maximized:false) `restore` is currently unused — there is no
      // un-snap action, and a subsequent Maximize re-captures `restore` from the
      // snapped rect, so Restore returns to the tile (the immediate prior state),
      // matching native OS window-manager behaviour.
      snapWindow: (id, rect, zone) =>
        set((s) => ({
          snapPreview: null,
          windows: s.windows.map((w) => {
            if (w.id !== id) return w
            return {
              ...w,
              // Preserve the original geometry the first time we leave it.
              restore: w.restore ?? { position: w.position, size: w.size },
              position: rect.position,
              size: rect.size,
              maximized: zone === 'maximize',
            }
          }),
        })),

      setContextMenuOpen: (open) =>
        set((s) => (s.contextMenuOpen === open ? s : { contextMenuOpen: open })),
    }),
    makePersistOptions(getWindowSeq, setWindowSeq),
  ),
)
