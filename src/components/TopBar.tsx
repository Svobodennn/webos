import { useEffect, useState } from 'react'
import { useOSStore } from '../os/store'
import { Clock } from './Clock'
import { WorkspaceSwitcher } from './WorkspaceSwitcher'
import s from './TopBar.module.css'

const WALLPAPERS: { id: string; label: string }[] = [
  { id: 'aurora', label: 'Aurora' },
  { id: 'graphite', label: 'Graphite' },
  { id: 'dawn', label: 'Dawn' },
]

export interface TopBarProps {
  /** Open the Spotlight palette (spotlight feature). Optional launcher button. */
  onOpenSpotlight?: () => void
}

/**
 * TopBar — the fixed reference plane (grid row 1). Glass chrome, always above
 * every window. Left: wordmark + focused window title (macOS menubar feel).
 * Right: an optional Spotlight launcher, a compact wallpaper quick-switch and
 * the live clock. The primary wallpaper control lives in Settings; this stays
 * uncluttered.
 */
export function TopBar({ onOpenSpotlight }: TopBarProps) {
  const wallpaper = useOSStore((st) => st.wallpaper)
  const setWallpaper = useOSStore((st) => st.setWallpaper)
  const focusedTitle = useOSStore((st) => {
    const f = st.windows.find((w) => w.id === st.focusedId)
    return f?.title ?? ''
  })

  return (
    <header className={s.topbar}>
      <div className={s.left}>
        <span className={s.wordmark}>webOS</span>
        <WorkspaceSwitcher />
        {focusedTitle && (
          <span className={s.context} title={focusedTitle}>
            {focusedTitle}
          </span>
        )}
      </div>

      <div className={s.right}>
        {onOpenSpotlight && (
          <button
            type="button"
            className={s.launchBtn}
            aria-label="Open Spotlight"
            title="Spotlight (Cmd/Ctrl+K)"
            onClick={onOpenSpotlight}
          >
            <span aria-hidden="true">⌕</span>
          </button>
        )}
        <WallpaperDots current={wallpaper} onPick={setWallpaper} />
        <Clock />
      </div>
    </header>
  )
}

/** Three tiny swatch buttons — a quick wallpaper switch in the top bar. */
function WallpaperDots({
  current,
  onPick,
}: {
  current: string
  onPick: (id: string) => void
}) {
  return (
    <div className={s.dots} role="group" aria-label="Wallpaper">
      {WALLPAPERS.map((w) => (
        <button
          key={w.id}
          type="button"
          className={s.dot}
          data-wallpaper={w.id}
          data-selected={current === w.id}
          aria-label={`${w.label} wallpaper`}
          aria-pressed={current === w.id}
          title={w.label}
          onClick={() => onPick(w.id)}
        />
      ))}
    </div>
  )
}

/**
 * Clock — self-contained, ticks once per second. Uses tabular-nums (in CSS) so
 * the width never jitters. No aria-live: a silently updating clock avoids
 * screen-reader chatter.
 */
function makeFormatter() {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  })
}

export function ClockLabel() {
  const [now, setNow] = useState(() => new Date())
  const [fmt] = useState(makeFormatter)

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  return fmt.format(now)
}
