import { useOSStore } from '../os/store'
import s from './SnapOverlay.module.css'

/**
 * SnapOverlay — the single preview rectangle drawn while a window is dragged to
 * a snap zone (snap-tile feature).
 *
 * Rendered as a SIBLING of the Window elements inside Workspace (never inside a
 * Window) so the memo'd Window tree is untouched by preview updates. It listens
 * to ONLY store.snapPreview, so a drag that changes the active zone re-renders
 * just this overlay — no Window re-renders.
 *
 * store.snapPreview carries the already-clamped target RECT that the drag commit
 * will use (useDrag pushes detectSnapZone's clamped rect), so the preview is the
 * SAME rect that gets committed — there is no separate recompute that could
 * diverge at the minSize boundary. Returns null when there is no active preview
 * (the common case).
 */
export function SnapOverlay(): JSX.Element | null {
  const snapPreview = useOSStore((st) => st.snapPreview)

  if (!snapPreview) return null

  const rect = snapPreview

  return (
    <div
      className={s.overlay}
      aria-hidden="true"
      style={{
        transform: `translate3d(${rect.position.x}px, ${rect.position.y}px, 0)`,
        width: rect.size.width,
        height: rect.size.height,
      }}
    />
  )
}
