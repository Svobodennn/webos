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
    store.ts            # zustand store: windows, focus stack (topZ), open/close/move/resize/min/max
    apps.tsx            # the app registry — APPS: AppDefinition[]
  hooks/
    useDrag.ts          # pointer-based drag (reports deltas, cleans up listeners)
    useResize.ts        # pointer-based resize (respects minSize)
  components/
    Desktop.tsx         # the "screen": top bar + workspace + dock; maps store windows -> <Window>
    Window.tsx          # window chrome: titlebar, controls, body; wires drag/resize/focus
    Dock.tsx            # app launcher + running indicators
    TopBar.tsx          # brand + live clock + menu
  apps/
    AboutApp.tsx        # explains the project
    NotesApp.tsx        # scratch textarea (local state)
    SettingsApp.tsx     # wallpaper switcher (store.setWallpaper)
  styles/
    global.css          # reset + theme tokens (CSS vars) + wallpapers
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

## Ideas to extend

- Window **snapping** / tiling (drag to edge → half-screen)
- **Persistence** — serialize the store to `localStorage` and restore the session
- Right-click **context menus**, keyboard shortcuts (Cmd+W to close)
- **Keyboard window move/resize** — arrow keys to move and resize the focused window (future work; Escape-to-close already lands)
- A **start menu** / spotlight search
- Multi-monitor / virtual desktops
