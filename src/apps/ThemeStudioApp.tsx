import { useEffect, useState } from 'react'
import type { AppProps } from '../os/types'
import {
  DEFAULTS,
  RADIUS_SM,
  RADIUS_WIN,
  applyAll,
  applyToken,
  clearOverrides,
  clearTokens,
  readComputedTheme,
  readOverrides,
  writeOverrides,
  type Overrides,
} from '../os/theme'
import s from './ThemeStudioApp.module.css'

/**
 * ThemeStudioApp — a live theme-token editor. It overrides the global.css :root
 * tokens at runtime by setting inline custom properties on
 * `document.documentElement`. Inline custom properties WIN over the stylesheet
 * :root, so the entire desktop re-themes instantly. This is the one app that
 * legitimately mutates a global — it owns cleanup via the Reset button.
 *
 * The persistence + apply + validation logic lives in `os/theme.ts` so it is
 * shared with main.tsx's boot-time apply (the saved theme must survive a reload
 * even when this window is not open) without duplication.
 *
 * State is LOCAL (never touches the store) and persisted to localStorage under a
 * single fixed key (NOT per-window: the theme is desktop-wide), following the
 * NotesApp try/catch idiom. singleInstance:true so there is only ever one.
 *
 * windowId is genuinely unused (fixed key, no per-window data) → `{}: AppProps`
 * per the established About/Settings pattern (strict noUnusedParameters is on).
 */

export function ThemeStudioApp({}: AppProps) {
  const [theme, setTheme] = useState<Overrides>(DEFAULTS)

  // On mount: restore saved overrides (and re-apply them), else seed the controls
  // from the CURRENT computed token values so they mirror the real theme.
  useEffect(() => {
    const saved = readOverrides()
    if (saved) {
      setTheme(saved)
      applyAll(saved)
    } else {
      setTheme(readComputedTheme())
    }
    // Run once on mount; we deliberately do not re-subscribe.
  }, [])

  function update<K extends keyof Overrides>(key: K, value: Overrides[K]): void {
    const next: Overrides = { ...theme, [key]: value }
    setTheme(next)
    applyToken(key, value)
    writeOverrides(next)
  }

  function handleReset(): void {
    // removeProperty (NOT re-setting defaults) lets global.css :root take over.
    clearTokens()
    clearOverrides()
    setTheme(readComputedTheme())
  }

  return (
    <div className={s.studio}>
      <h2 className={s.sectionTitle}>Colors</h2>
      <div className={s.rows}>
        <ColorRow
          id="ts-accent"
          label="Accent"
          token="--accent"
          value={theme.accent}
          onChange={(v) => update('accent', v)}
        />
        <ColorRow
          id="ts-bg1"
          label="Window surface"
          token="--bg-1"
          value={theme.bg1}
          onChange={(v) => update('bg1', v)}
        />
        <ColorRow
          id="ts-surface2"
          label="Panel surface"
          token="--surface-2"
          value={theme.surface2}
          onChange={(v) => update('surface2', v)}
        />
      </div>

      <h2 className={s.sectionTitle}>Radii</h2>
      <div className={s.rows}>
        <RangeRow
          id="ts-radius-win"
          label="Window radius"
          token="--radius-win"
          min={RADIUS_WIN.min}
          max={RADIUS_WIN.max}
          value={theme.radiusWin}
          onChange={(v) => update('radiusWin', v)}
        />
        <RangeRow
          id="ts-radius-sm"
          label="Small radius"
          token="--radius-sm"
          min={RADIUS_SM.min}
          max={RADIUS_SM.max}
          value={theme.radiusSm}
          onChange={(v) => update('radiusSm', v)}
        />
      </div>

      <h2 className={s.sectionTitle}>Preview</h2>
      <div className={s.preview} aria-hidden="true">
        <span className={s.previewPill}>Accent</span>
        <span className={s.previewChip}>Panel</span>
      </div>

      <div className={s.actions}>
        <button type="button" className={s.reset} onClick={handleReset}>
          Reset to defaults
        </button>
      </div>
    </div>
  )
}

/* ---------------- Control rows ---------------- */

interface ColorRowProps {
  id: string
  label: string
  token: string
  value: string
  onChange: (value: string) => void
}

function ColorRow({ id, label, token, value, onChange }: ColorRowProps) {
  return (
    <div className={s.row}>
      <label className={s.rowLabel} htmlFor={id}>
        <span className={s.rowName}>{label}</span>
        <code className={s.rowToken}>{token}</code>
      </label>
      <input
        id={id}
        type="color"
        className={s.color}
        value={value}
        aria-label={`${label} (${token})`}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  )
}

interface RangeRowProps {
  id: string
  label: string
  token: string
  min: number
  max: number
  value: number
  onChange: (value: number) => void
}

function RangeRow({ id, label, token, min, max, value, onChange }: RangeRowProps) {
  return (
    <div className={s.row}>
      <label className={s.rowLabel} htmlFor={id}>
        <span className={s.rowName}>{label}</span>
        <code className={s.rowToken}>{token}</code>
      </label>
      <div className={s.rangeWrap}>
        <input
          id={id}
          type="range"
          className={s.range}
          min={min}
          max={max}
          step={1}
          value={value}
          aria-label={`${label} (${token}), pixels`}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <span className={s.num}>{value}px</span>
      </div>
    </div>
  )
}
