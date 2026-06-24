import type { RefObject } from 'react'
import type { WindowInstance } from '../os/types'
import { useResize } from '../hooks/useResize'
import type { ResizeEdge } from '../hooks/useResize'
import s from './Window.module.css'

interface ResizeHandlesProps {
  win: WindowInstance
  workspaceRef: RefObject<HTMLElement>
}

/** Edge -> CSS-module class. Edges are thin strips; corners are small squares. */
const EDGE_CLASS: Record<ResizeEdge, string> = {
  n: 'hN',
  s: 'hS',
  e: 'hE',
  w: 'hW',
  ne: 'hNE',
  nw: 'hNW',
  se: 'hSE',
  sw: 'hSW',
}

// Corners are listed last so they paint above the edges (higher within the
// stacking order) — the corner hit-area always wins over the edge it overlaps.
const EDGES: ResizeEdge[] = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']

/**
 * ResizeHandles — eight transparent strips/corners absolutely positioned around
 * the window. Each forwards its pointerdown to useResize with its edge id.
 */
export function ResizeHandles({ win, workspaceRef }: ResizeHandlesProps) {
  const { onResizePointerDown } = useResize(win, workspaceRef)

  return (
    <>
      {EDGES.map((edge) => (
        <div
          key={edge}
          className={s[EDGE_CLASS[edge]]}
          onPointerDown={(e) => onResizePointerDown(e, edge)}
        />
      ))}
    </>
  )
}
