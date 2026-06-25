# webOS

A PostHog-OS-style **web desktop environment** — draggable, resizable windows with a dock, a top bar, and pluggable apps. Built from scratch as a clean, hackable skeleton.

> Inspired by [PostHog OS](https://posthog.com): the desktop metaphor where every product is its own window you can open, move, resize, and stack.

## Stack

- **React 18 + TypeScript** — strict mode
- **Vite 5** — dev server + build
- **zustand** — the window-manager store (the single source of truth)
- **No drag/resize library** — pointer events, written by hand (that's the interesting part)
- **CSS Modules + CSS variables** — themeable, per-component styles

## Getting started

```bash
pnpm install      # already done if you scaffolded via the generator
pnpm dev          # start the dev server (http://localhost:5173)
pnpm build        # typecheck + production build
pnpm preview      # preview the production build
pnpm typecheck    # tsc --noEmit
```

## Architecture

```
src/
  main.tsx              # React entry — mounts <App/>, imports global.css
  App.tsx               # root: renders the Desktop
  os/
    types.ts            # shared types: AppDefinition, WindowInstance, Vec2, Size...
    store.ts            # zustand store (persist-wrapped): windows, focus stack (topZ), snapPreview...
    apps.tsx            # the app registry — APPS: AppDefinition[]
    geometry.ts         # workspace geometry: dock reserve + position/size clamps
    snap.ts             # pure snap-zone math (edge/corner/maximize → target rect)
    persistConfig.ts    # persist allowlist (partialize) + defensive merge/hydration
    persistStorage.ts   # debounced localStorage adapter (flush on pagehide)
    theme.ts            # Theme Studio token persistence + boot-time apply
    workspaces.ts       # virtual-desktop constants (WORKSPACE_COUNT) + clamp helper
  hooks/
    useDrag.ts          # pointer-based drag + live snap-zone detection
    useResize.ts        # pointer-based 8-way resize (respects minSize)
    useWorkspaceSize.ts # ResizeObserver workspace measurement
    useGlobalHotkey.ts  # document-level hotkey (Cmd/Ctrl+K, ...)
    useWindowKeyboard.ts# arrow-move / shift-resize / Cmd-W for the focused window
    useWorkspaceHotkeys.ts # Cmd/Ctrl+1-4 switch · +Shift move window to desktop
  components/
    Desktop.tsx         # the "screen": top bar + workspace + dock; maps store windows -> <Window>
    Window.tsx          # window chrome: titlebar, controls, body; wires drag/resize/focus/keyboard
    SnapOverlay.tsx     # translucent preview of the active snap zone
    Dock.tsx            # app launcher + running indicators
    TopBar.tsx          # brand + live clock + spotlight launcher
    Spotlight.tsx       # Cmd/Ctrl+K command palette
    WindowContextMenu.tsx # right-click window menu (close/minimize/maximize/move)
    WorkspaceSwitcher.tsx # top-bar virtual-desktop switcher (1-4)
  apps/
    AboutApp.tsx        # explains the project
    NotesApp.tsx        # scratch textarea (persisted per window)
    SettingsApp.tsx     # wallpaper switcher (store.setWallpaper)
    TerminalApp.tsx     # fake shell — help/ls/open/theme/echo/date/clear
    CalculatorApp.tsx   # 4-function calculator (keyboard-driven)
    FilesApp.tsx        # mock Finder over a static virtual tree
    ThemeStudioApp.tsx  # live-edit the CSS variable theme tokens
  styles/
    global.css          # reset + theme tokens (CSS vars) + z-layering
```

### How it works

- **The store is the world.** `useOSStore` (zustand) holds every open `WindowInstance` plus a monotonic `topZ` counter. Focusing a window bumps its `zIndex` to `topZ + 1`, so the focus stack is just "highest z wins."
- **Windows are absolutely positioned** inside the *workspace* (the area below the top bar). `position` is workspace-relative, so maximizing snaps flush under the bar.
- **Drag & resize are plain pointer events.** The hooks capture the pointer, listen on `window` for `pointermove`/`pointerup`, report deltas, and clean up on release. No external dependency.
- **Apps are data.** Add an entry to `APPS` in `os/apps.tsx` — `{ id, title, icon, component, defaultSize }` — and it shows up in the dock, launchable, with its own window lifecycle.

## Adding an app

```tsx
// 1. write a component (src/apps/MyApp.tsx)
import type { AppProps } from '../os/types'
export function MyApp({ windowId }: AppProps) {
  return <div>Hello from {windowId}</div>
}

// 2. register it (src/os/apps.tsx)
import { MyApp } from '../apps/MyApp'
export const APPS = [
  // ...existing apps,
  { id: 'my-app', title: 'My App', icon: '✨', component: MyApp, defaultSize: { width: 480, height: 320 } },
]
```

That's it — the dock and window manager pick it up automatically.

## Features

- **Drag & resize** — hand-rolled pointer events, RAF-coalesced, 8-way resize with `minSize` anchoring.
- **Snap & tile** — drag a window to an edge or corner for half / quarter tiles; drag to the top to maximize. A translucent overlay previews the exact target rect before you drop.
- **Virtual desktops** — 4 workspaces, each with its own set of windows. Switch from the top-bar switcher or `Cmd/Ctrl + 1-4`; move the focused window to another desktop with `Cmd/Ctrl + Shift + 1-4` or its right-click menu. The active desktop and every window's desktop persist across reloads.
- **Session persistence** — open windows (position/size/min/max), focus order, and wallpaper are saved to `localStorage` (debounced, flushed on `pagehide`) and restored on reload. Hydration is defensive: malformed or partial entries are dropped rather than crashing the desktop.
- **Spotlight launcher** — `Cmd/Ctrl + K` opens a command palette to search and open apps. Also reachable from the top bar.
- **Keyboard & context menu** — arrow-key move / `Shift`+arrow resize for the focused window, `Cmd/Ctrl + W` to close, `Esc` to dismiss; right-click a title bar for close / minimize / maximize. Arrow keys are never stolen while typing in an input.
- **Accessible** — windows are `role="dialog"` with labelled titles and programmatic focus; `prefers-reduced-motion` is honored.

### Built-in apps

Seven apps ship in the registry — proof that apps are just data:

- **About / Notes / Settings** — the originals (Notes persists per window; Settings switches wallpaper).
- **Terminal** — a playful shell: `help`, `ls`, `open <app>`, `theme <id>`, `echo`, `date`, `clear`. `open settings` really launches a window.
- **Calculator** — keyboard-driven 4-function calc.
- **Files** — a mock Finder over a static virtual tree (read-only).
- **Theme Studio** — live-edit the CSS variable tokens (accent, surfaces, radii); changes apply desktop-wide and persist across reloads.

### Keyboard shortcuts

| Shortcut | Action |
|----------|--------|
| `Cmd/Ctrl + K` | Open Spotlight launcher |
| `Cmd/Ctrl + 1`–`4` | Switch to virtual desktop 1–4 |
| `Cmd/Ctrl + Shift + 1`–`4` | Move focused window to desktop 1–4 |
| `Cmd/Ctrl + W` | Close focused window |
| `Arrow keys` | Move focused window |
| `Shift + Arrow keys` | Resize focused window |
| `Esc` | Close window / dismiss Spotlight or context menu |
| Double-click title bar | Maximize / restore |

## Ideas to extend

- Multi-monitor / virtual desktops (workspaces)
- Window groups / tabs, and richer tiling (thirds, custom grids)
- A proper file/app system with more sample apps
- Per-app state persistence beyond Notes
- Theme editor (live-edit the CSS variable tokens)
