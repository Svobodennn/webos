import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { clampWindowPosition, clampWindowSize, dockReserve } from './geometry'
import { makePersistOptions } from './persistConfig'
import { clampWorkspace } from './workspaces'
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
 * The id of the visible (non-minimized) window with the highest zIndex WITHIN a
 * given workspace — i.e. the next window that should receive focus when the
 * current one closes or minimizes. Returns null when nothing visible remains in
 * that workspace.
 *
 * Workspace-scoped (virtual-desktops feature): focus promotion must never reach
 * across desktops — closing the last window on workspace 2 must NOT steal focus
 * to a window sitting on workspace 0. Callers pass the workspace to promote
 * within (always the active workspace for close/minimize; the target workspace
 * for switchWorkspace).
 */
function topVisibleId(
  windows: WindowInstance[],
  workspace: number,
): WindowId | null {
  const visible = windows.filter(
    (w) => w.workspace === workspace && !w.minimized,
  )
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
  /**
   * The virtual desktop currently shown (0..WORKSPACE_COUNT-1). Only windows
   * whose `workspace` matches this are rendered; switching it reveals a
   * different set of windows. Persisted.
   */
  activeWorkspace: number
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
  /** Show a different virtual desktop and focus its top-most visible window. */
  switchWorkspace: (n: number) => void
  /** Move a window to another virtual desktop (without changing which is shown). */
  moveWindowToWorkspace: (id: WindowId, n: number) => void
}

export const useOSStore = create<OSState>()(
  persist(
    (set, get) => ({
      windows: [],
      focusedId: null,
      topZ: 0,
      activeWorkspace: 0,
      wallpaper: 'aurora',
      snapPreview: null,
      contextMenuOpen: false,

      openApp: (app) => {
        const state = get()
        if (app.singleInstance) {
          // singleInstance is GLOBAL across workspaces: a second launch reveals
          // the one existing window wherever it lives. If it sits on another
          // desktop, restoreWindow switches to that desktop (see restoreWindow),
          // so launching About/Settings from any workspace always lands on it.
          const existing = state.windows.find((w) => w.appId === app.id)
          if (existing) {
            get().restoreWindow(existing.id)
            return
          }
        }
        const id = nextWindowId()
        const z = state.topZ + 1
        // Cascade against the count on the ACTIVE workspace only, so windows
        // opened on a fresh desktop start at the top-left rather than inheriting
        // the offset of windows hidden on other desktops.
        const onActive = state.windows.filter(
          (w) => w.workspace === state.activeWorkspace,
        )
        const offset = (onActive.length % 6) * CASCADE_STEP
        const win: WindowInstance = {
          id,
          appId: app.id,
          title: app.title,
          icon: app.icon,
          position: { x: 64 + offset, y: 48 + offset },
          size: { ...app.defaultSize },
          minSize: app.minSize ?? DEFAULT_MIN_SIZE,
          zIndex: z,
          workspace: state.activeWorkspace,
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
        // Promotion is scoped to the ACTIVE workspace — a closed window on
        // another desktop must not pull focus onto a hidden window.
        if (wasFocused) {
          const next = topVisibleId(get().windows, get().activeWorkspace)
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
        // it and we focus the next visible window underneath it — scoped to the
        // active workspace so focus never jumps to a hidden desktop.
        if (wasFocused) {
          const next = topVisibleId(get().windows, get().activeWorkspace)
          if (next) get().focusWindow(next)
        }
      },

      restoreWindow: (id) => {
        const w = get().windows.find((x) => x.id === id)
        if (!w) return
        // If the window lives on another desktop (singleInstance re-launch, or a
        // dock restore while viewing a different workspace), switch to its
        // workspace first so the user is taken to the now-visible window.
        if (w.workspace !== get().activeWorkspace) {
          set({ activeWorkspace: w.workspace })
        }
        set((s) => ({
          windows: s.windows.map((x) => (x.id === id ? { ...x, minimized: false } : x)),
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

      // Reveal a different virtual desktop. Focus follows to that desktop's
      // top-most visible window (or null when it's empty). We set focusedId
      // directly rather than calling focusWindow: topVisibleId already returns
      // the top window of the target space, so a zIndex bump would be a no-op on
      // stacking yet would needlessly mutate the window array — a plain set is
      // cheaper and leaves other desktops' stacking untouched.
      switchWorkspace: (n) => {
        const target = clampWorkspace(n)
        set((s) => {
          if (s.activeWorkspace === target) return s
          return { activeWorkspace: target, focusedId: topVisibleId(s.windows, target) }
        })
      },

      // Move a window to another desktop WITHOUT changing which desktop is
      // shown (native behaviour: the window simply vanishes from view). If the
      // moved window was the focused one, promote the source (still-active)
      // workspace's new top window so focus doesn't dangle on a now-hidden one.
      moveWindowToWorkspace: (id, n) => {
        const target = clampWorkspace(n)
        set((s) => {
          const w = s.windows.find((x) => x.id === id)
          if (!w || w.workspace === target) return s
          // Rebase the moved window just BELOW the destination's current top, so
          // it joins that desktop underneath the windows already there. Without
          // this it keeps its (usually high, just-focused) zIndex and would steal
          // focus on the next switch — silently re-stacking a desktop the user
          // wasn't even looking at.
          const destMax = s.windows
            .filter((x) => x.workspace === target && x.id !== id)
            .reduce((m, x) => Math.max(m, x.zIndex), -Infinity)
          const movedZ = Number.isFinite(destMax) ? destMax - 1 : w.zIndex
          const windows = s.windows.map((x) =>
            x.id === id ? { ...x, workspace: target, zIndex: movedZ } : x,
          )
          const focusedId =
            s.focusedId === id
              ? topVisibleId(windows, s.activeWorkspace)
              : s.focusedId
          return { windows, focusedId }
        })
      },
    }),
    makePersistOptions(getWindowSeq, setWindowSeq),
  ),
)
