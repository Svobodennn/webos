/**
 * Virtual desktops (workspaces) — the single source of truth for the workspace
 * count and the shared clamp helper.
 *
 * Everything that needs to know "how many workspaces are there" — the store,
 * the persist merge/back-compat path, the TopBar WorkspaceSwitcher, the Desktop
 * hotkeys and the WindowContextMenu "Move to workspace" list — imports from
 * HERE so the magic number lives in exactly one place. Change WORKSPACE_COUNT
 * and the whole feature scales.
 */

/** How many fixed virtual desktops exist. Workspace indices are 0..COUNT-1. */
export const WORKSPACE_COUNT = 4 as const

/** A workspace index in the range 0..WORKSPACE_COUNT-1. */
export type WorkspaceIndex = number

/**
 * Coerce any value into a valid workspace index (0..WORKSPACE_COUNT-1).
 *
 * Shared by store.moveWindowToWorkspace / switchWorkspace (defending against
 * stray callers) and persistConfig.merge (back-compat: an old persisted window
 * with no `workspace` field, or a hand-edited / out-of-range value, lands on a
 * sane workspace instead of breaking the render). Non-finite -> 0; otherwise
 * truncated and clamped to the valid range.
 */
export function clampWorkspace(n: unknown): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return 0
  return Math.min(WORKSPACE_COUNT - 1, Math.max(0, Math.trunc(n)))
}

/** [0, 1, …, WORKSPACE_COUNT-1] — for rendering the switcher / context-menu list. */
export const WORKSPACE_INDICES: number[] = Array.from(
  { length: WORKSPACE_COUNT },
  (_, i) => i,
)
