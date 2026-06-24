import { useEffect, useMemo, useRef, useState } from 'react'
import { useOSStore } from '../os/store'
import { APPS } from '../os/apps'
import type { AppDefinition } from '../os/types'
import s from './Spotlight.module.css'

/**
 * Spotlight — the Cmd/Ctrl+K command palette (spotlight feature).
 *
 * A modal overlay that filters the static APPS registry by title and launches
 * the selected app via store.openApp (the same action the Dock uses, so
 * singleInstance focus/restore behaviour is preserved). All palette state
 * (query, activeIndex) is LOCAL and dies on unmount, so each open starts fresh.
 * It reads only the stable openApp action from the store — no OSState fields.
 *
 * Keyboard: ArrowUp/Down move the selection (clamped, no wrap), Enter launches
 * the active result (no-op when empty), Escape closes. Escape/Enter stop
 * propagation so they never reach the focused window behind the backdrop.
 */
export interface SpotlightProps {
  onClose: () => void
}

export function Spotlight({ onClose }: SpotlightProps) {
  const openApp = useOSStore((st) => st.openApp)

  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  // True once an app launch has happened; the launch focuses the new window via
  // store.focusedId, so on that path we must NOT restore the prior DOM focus.
  const launchedRef = useRef(false)

  const results = useMemo<AppDefinition[]>(() => {
    const q = query.trim().toLowerCase()
    if (q === '') return APPS
    return APPS.filter((a) => a.title.toLowerCase().includes(q))
  }, [query])

  // Reset the highlight whenever the result set changes shape.
  useEffect(() => {
    setActiveIndex((i) => clampIndex(i, results.length))
  }, [results.length])

  // Autofocus the input on mount AND remember who had focus, so we can hand it
  // back when the palette closes WITHOUT launching an app. Otherwise (Esc or
  // backdrop dismissal) DOM focus falls to <body>, the focused window's
  // focus-effect doesn't re-run (its `focused` value never changed), and its
  // keyboard shortcuts go dead until the user clicks it again. Capturing in the
  // effect is correct: by mount the window root still holds focus, and
  // input.focus() runs after the capture.
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null
    inputRef.current?.focus()
    return () => {
      // On a launch the new window owns focus (via store.focusedId) — don't
      // override it. Covers both Esc and backdrop dismissal (both unmount us).
      // isConnected guards against the element having been removed meanwhile.
      if (
        !launchedRef.current &&
        previouslyFocused &&
        previouslyFocused.isConnected
      ) {
        previouslyFocused.focus()
      }
    }
  }, [])

  const commit = (app: AppDefinition | undefined) => {
    if (!app) return // empty results -> no-op
    launchedRef.current = true
    openApp(app)
    onClose()
  }

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation()
      onClose()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIndex((i) => clampIndex(i + 1, results.length))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIndex((i) => clampIndex(i - 1, results.length))
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      commit(results[activeIndex])
    }
  }

  const listId = 'spotlight-list'

  return (
    <div
      className={s.backdrop}
      // A click on the backdrop (outside the panel) dismisses the palette.
      onPointerDown={onClose}
    >
      <div
        className={s.panel}
        role="combobox"
        aria-expanded="true"
        aria-haspopup="listbox"
        aria-controls={listId}
        // Keep clicks inside the panel from bubbling to the backdrop dismiss.
        onPointerDown={(e) => e.stopPropagation()}
      >
        <input
          ref={inputRef}
          className={s.input}
          type="text"
          value={query}
          placeholder="Search apps…"
          aria-label="Search apps"
          aria-autocomplete="list"
          aria-activedescendant={
            results[activeIndex] ? `spotlight-opt-${results[activeIndex].id}` : undefined
          }
          spellCheck={false}
          autoComplete="off"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
        />

        <ul className={s.list} id={listId} role="listbox" aria-label="Apps">
          {results.length === 0 ? (
            <li className={s.empty} role="presentation">
              No apps match “{query.trim()}”
            </li>
          ) : (
            results.map((app, i) => (
              <li
                key={app.id}
                id={`spotlight-opt-${app.id}`}
                role="option"
                aria-selected={i === activeIndex}
                className={s.option}
                data-active={i === activeIndex}
                // Hover previews selection; pointerup launches.
                onPointerEnter={() => setActiveIndex(i)}
                onClick={() => commit(app)}
              >
                <span className={s.glyph} aria-hidden="true">
                  {app.icon}
                </span>
                <span className={s.optionTitle}>{app.title}</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  )
}

/** Clamp an index into [0, len-1]; 0 when the list is empty. */
function clampIndex(i: number, len: number): number {
  if (len <= 0) return 0
  if (i < 0) return 0
  if (i > len - 1) return len - 1
  return i
}
