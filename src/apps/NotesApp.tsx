import { useEffect, useRef, useState } from 'react'
import type { AppProps } from '../os/types'
import s from './apps.module.css'

/**
 * NotesApp — a per-window scratchpad. State is LOCAL (this app never touches the
 * store) and persisted to localStorage under a per-window key, so two Notes
 * windows keep independent text — proving multi-instance support. windowId is
 * genuinely used (storage key + seed), so no strict unused-param warning.
 *
 * Writes are debounced 300ms to avoid hammering localStorage on every keypress.
 */
export function NotesApp({ windowId }: AppProps) {
  const storageKey = `notes:${windowId}`

  const [text, setText] = useState<string>(() => readNote(storageKey))
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  // Mirror the freshest text so the unmount flush below sees the last edit
  // without re-subscribing the unmount effect on every keystroke.
  const latest = useRef(text)
  latest.current = text

  // Debounced persistence. The cleanup here only CANCELS the pending timer when
  // text changes — it does not write. (Writing here would fire on every
  // keystroke's dep-change cleanup and defeat the 300ms debounce.)
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      writeNote(storageKey, text)
    }, 300)
    return () => {
      if (timer.current) clearTimeout(timer.current)
    }
  }, [text, storageKey])

  // Flush the last edit synchronously when the window actually unmounts (close
  // or minimize both unmount this subtree). Without this, an edit made within
  // the 300ms debounce window before closing would be silently dropped.
  useEffect(() => {
    return () => {
      if (timer.current) clearTimeout(timer.current)
      writeNote(storageKey, latest.current)
    }
  }, [storageKey])

  return (
    <div className={s.notes}>
      <textarea
        className={s.notesArea}
        value={text}
        spellCheck={false}
        placeholder="Type a note…"
        aria-label="Note text"
        onChange={(e) => setText(e.target.value)}
      />
      <div className={s.notesFoot}>
        <span className={s.num}>{text.length}</span> chars
      </div>
    </div>
  )
}

function readNote(key: string): string {
  try {
    return localStorage.getItem(key) ?? ''
  } catch {
    // localStorage can throw in private mode / sandboxed contexts — degrade.
    return ''
  }
}

function writeNote(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignore quota / access errors — the note still lives in component state */
  }
}
