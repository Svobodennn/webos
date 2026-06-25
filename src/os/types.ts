import type { ComponentType } from 'react'

/** Stable id of a registered application. */
export type AppId = string

/** Unique id of a single open window instance. */
export type WindowId = string

export interface Vec2 {
  x: number
  y: number
}

export interface Size {
  width: number
  height: number
}

/** Props every app component receives when mounted inside a window. */
export interface AppProps {
  windowId: WindowId
}

/**
 * Declarative description of an application that can be launched.
 * Apps are registered once (see `os/apps.tsx`) and opened from the Dock / shell.
 */
export interface AppDefinition {
  id: AppId
  title: string
  /** Short glyph shown in the dock — an emoji works great. */
  icon: string
  /** The React component rendered inside the window body. */
  component: ComponentType<AppProps>
  /** Size used when a fresh window of this app is opened. */
  defaultSize: Size
  /** Minimum size the window may be resized to. */
  minSize?: Size
  /** If true, launching again focuses the existing window instead of opening a new one. */
  singleInstance?: boolean
}

/** A live window on the desktop. */
export interface WindowInstance {
  id: WindowId
  appId: AppId
  title: string
  icon: string
  position: Vec2
  size: Size
  minSize: Size
  zIndex: number
  /** Owning virtual desktop (0..WORKSPACE_COUNT-1). */
  workspace: number
  minimized: boolean
  maximized: boolean
  /** Geometry to restore to when un-maximizing. */
  restore?: { position: Vec2; size: Size }
}
