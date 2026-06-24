import { useOSStore } from '../os/store'
import type { AppProps } from '../os/types'
import s from './apps.module.css'

/** Wallpaper choices — ids MUST match the store default + global.css selectors. */
const WALLPAPERS: { id: string; label: string; hint: string }[] = [
  { id: 'aurora', label: 'Aurora', hint: 'Slow coral + indigo drift' },
  { id: 'graphite', label: 'Graphite', hint: 'Flat, zero motion' },
  { id: 'dawn', label: 'Dawn', hint: 'Warm coral wash' },
]

/**
 * SettingsApp — the only store-writing app. Picking a wallpaper card calls
 * setWallpaper, which re-renders Desktop's data-wallpaper attribute live.
 * Cards are real <button>s with aria-pressed so they are keyboard-operable.
 */
export function SettingsApp({}: AppProps) {
  const wallpaper = useOSStore((st) => st.wallpaper)
  const setWallpaper = useOSStore((st) => st.setWallpaper)
  const windowCount = useOSStore((st) => st.windows.length)

  return (
    <div className={s.settings}>
      <h2 className={s.sectionTitle}>Wallpaper</h2>
      <div className={s.cards}>
        {WALLPAPERS.map((w) => {
          const selected = wallpaper === w.id
          return (
            <button
              key={w.id}
              type="button"
              className={s.card}
              data-selected={selected}
              aria-pressed={selected}
              onClick={() => setWallpaper(w.id)}
            >
              <span className={s.swatch} data-wallpaper={w.id} aria-hidden="true" />
              <span className={s.cardLabel}>{w.label}</span>
              <span className={s.cardHint}>{w.hint}</span>
            </button>
          )
        })}
      </div>

      <h2 className={s.sectionTitle}>Session</h2>
      <div className={s.statRow}>
        <span>Open windows</span>
        <span className={s.num}>{windowCount}</span>
      </div>
    </div>
  )
}
