/**
 * theme.ts — shared theme-token persistence + application logic.
 *
 * Owns the single source of truth for: the editable token set, their global.css
 * :root defaults, how they are validated on restore, how they are applied to
 * `document.documentElement` (inline custom properties WIN over the stylesheet
 * :root, so the whole desktop re-themes), and the localStorage read/write path.
 *
 * Both ThemeStudioApp (the live editor) and main.tsx (boot-time apply) import
 * from here so the persisted theme survives a reload even when Theme Studio is
 * not open, and so there is no duplicated validation/apply code.
 *
 * Validation contract (so the picker can never desync from the live token):
 *   - colors must be #rrggbb hex; anything else degrades to the default.
 *   - radii are clamped to their slider range and rounded to an integer.
 */

const STORAGE_KEY = 'theme-studio:overrides'

/** The five tokens this studio edits, with global.css :root defaults as fallback. */
export const DEFAULTS = {
  accent: '#f5614e',
  bg1: '#1d2129',
  surface2: '#262b35',
  radiusWin: 12,
  radiusSm: 7,
} as const

/** Slider bounds, shared between RangeRow and the restore-path clamp so they
 *  can never drift. min/max in px. */
export const RADIUS_WIN = { min: 0, max: 24 } as const
export const RADIUS_SM = { min: 0, max: 16 } as const

export interface Overrides {
  accent: string
  bg1: string
  surface2: string
  radiusWin: number
  radiusSm: number
}

/** The actual CSS custom-property names. */
const CSS_VARS = ['--accent', '--bg-1', '--surface-2', '--radius-win', '--radius-sm'] as const

const HEX6 = /^#[0-9a-fA-F]{6}$/

const clamp = (n: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, n))

/** Coerce an unknown to a #rrggbb hex string, falling back when invalid. */
export function sanitizeColor(value: unknown, fallback: string): string {
  return typeof value === 'string' && HEX6.test(value.trim()) ? value.trim().toLowerCase() : fallback
}

/** Coerce an unknown to an integer radius clamped to [lo, hi], falling back when invalid. */
function coerceRadius(value: unknown, lo: number, hi: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp(Math.round(value), lo, hi) : fallback
}

/* ---------------- Token application ---------------- */

/** Apply a single token to documentElement, formatting radii as `<n>px`. */
export function applyToken<K extends keyof Overrides>(key: K, value: Overrides[K]): void {
  const root = document.documentElement.style
  switch (key) {
    case 'accent':
      root.setProperty('--accent', String(value))
      break
    case 'bg1':
      root.setProperty('--bg-1', String(value))
      break
    case 'surface2':
      root.setProperty('--surface-2', String(value))
      break
    case 'radiusWin':
      root.setProperty('--radius-win', `${value}px`)
      break
    case 'radiusSm':
      root.setProperty('--radius-sm', `${value}px`)
      break
  }
}

export function applyAll(o: Overrides): void {
  applyToken('accent', o.accent)
  applyToken('bg1', o.bg1)
  applyToken('surface2', o.surface2)
  applyToken('radiusWin', o.radiusWin)
  applyToken('radiusSm', o.radiusSm)
}

/** Remove all inline overrides so global.css :root takes over again. */
export function clearTokens(): void {
  for (const cssVar of CSS_VARS) {
    document.documentElement.style.removeProperty(cssVar)
  }
}

/* ---------------- Reading the live computed theme ---------------- */

/** Read the CURRENT computed token values so controls mirror the live theme. */
export function readComputedTheme(): Overrides {
  const cs = getComputedStyle(document.documentElement)
  return {
    accent: sanitizeColor(cs.getPropertyValue('--accent'), DEFAULTS.accent),
    bg1: sanitizeColor(cs.getPropertyValue('--bg-1'), DEFAULTS.bg1),
    surface2: sanitizeColor(cs.getPropertyValue('--surface-2'), DEFAULTS.surface2),
    radiusWin: readPx(cs, '--radius-win', DEFAULTS.radiusWin),
    radiusSm: readPx(cs, '--radius-sm', DEFAULTS.radiusSm),
  }
}

function readPx(cs: CSSStyleDeclaration, token: string, fallback: number): number {
  const n = parseInt(cs.getPropertyValue(token).trim(), 10)
  return Number.isFinite(n) ? n : fallback
}

/* ---------------- Persistence (NotesApp try/catch idiom) ---------------- */

export function readOverrides(): Overrides | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<Overrides>
    // Validate defensively — stored JSON could be stale/partial/hand-edited. A
    // bad color/radius must degrade to the default so the picker and the applied
    // token can never diverge.
    return {
      accent: sanitizeColor(parsed.accent, DEFAULTS.accent),
      bg1: sanitizeColor(parsed.bg1, DEFAULTS.bg1),
      surface2: sanitizeColor(parsed.surface2, DEFAULTS.surface2),
      radiusWin: coerceRadius(parsed.radiusWin, RADIUS_WIN.min, RADIUS_WIN.max, DEFAULTS.radiusWin),
      radiusSm: coerceRadius(parsed.radiusSm, RADIUS_SM.min, RADIUS_SM.max, DEFAULTS.radiusSm),
    }
  } catch {
    // Bad JSON / private mode / sandbox — degrade to "no saved theme".
    return null
  }
}

export function writeOverrides(o: Overrides): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(o))
  } catch {
    /* ignore quota / access errors — the live overrides still apply this session */
  }
}

export function clearOverrides(): void {
  try {
    localStorage.removeItem(STORAGE_KEY)
  } catch {
    /* ignore — nothing more we can do */
  }
}

/**
 * Apply the saved theme at boot, BEFORE React renders, so a persisted theme
 * survives a reload even when Theme Studio is not open. No-op when there is no
 * saved theme (global.css :root defaults remain in force).
 */
export function applySavedTheme(): void {
  const saved = readOverrides()
  if (saved) applyAll(saved)
}
