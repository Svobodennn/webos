import type { AppDefinition, AppId } from './types'
import { AboutApp } from '../apps/AboutApp'
import { NotesApp } from '../apps/NotesApp'
import { SettingsApp } from '../apps/SettingsApp'

/**
 * The application registry. This plain exported array is the single source the
 * launcher (Dock), the About window counter, and the workspace renderer all
 * read from. Adding a fourth app = write a component + append one entry here;
 * everything else updates automatically. No auto-discovery machinery needed.
 */

const aboutApp: AppDefinition = {
  id: 'about',
  title: 'About webOS',
  icon: '❖', // ❖
  component: AboutApp,
  defaultSize: { width: 360, height: 280 },
  minSize: { width: 280, height: 200 },
  singleInstance: true,
}

const notesApp: AppDefinition = {
  id: 'notes',
  title: 'Notes',
  icon: '✎', // ✎
  component: NotesApp,
  defaultSize: { width: 420, height: 340 },
  minSize: { width: 260, height: 200 },
  singleInstance: false, // multi-instance proof: each window keeps its own note
}

const settingsApp: AppDefinition = {
  id: 'settings',
  title: 'Settings',
  icon: '⚙', // ⚙
  component: SettingsApp,
  defaultSize: { width: 380, height: 320 },
  minSize: { width: 300, height: 240 },
  singleInstance: true,
}

export const APPS: AppDefinition[] = [aboutApp, notesApp, settingsApp]

/** Fast lookup used by Workspace.renderApp to mount a window's app component. */
export const APP_BY_ID = new Map<AppId, AppDefinition>(APPS.map((a) => [a.id, a]))
