import { create } from 'zustand'
import { dockReserve } from './geometry'
import type { AppDefinition, Size, Vec2, WindowId, WindowInstance } from './types'

const DEFAULT_MIN_SIZE: Size = { width: 240, height: 160 }
const CASCADE_STEP = 28

let windowSeq = 0
function nextWindowId(): WindowId {
  windowSeq += 1
  return `win-${windowSeq}`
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
 */
export interface OSState {
  windows: WindowInstance[]
  focusedId: WindowId | null
  /** Monotonic stacking counter; the focused window always gets the top value. */
  topZ: number
  wallpaper: string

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
}

export const useOSStore = create<OSState>((set, get) => ({
  windows: [],
  focusedId: null,
  topZ: 0,
  wallpaper: 'aurora',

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
          return {
            ...w,
            maximized: false,
            position: w.restore.position,
            size: w.restore.size,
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
}))
