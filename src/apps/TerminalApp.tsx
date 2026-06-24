import { useEffect, useRef, useState } from 'react'
import { useOSStore } from '../os/store'
import type { AppDefinition, AppProps } from '../os/types'
import s from './TerminalApp.module.css'

/** One rendered line of shell history. */
type Line = { kind: 'input' | 'output' | 'error'; text: string }

const WALLPAPER_IDS = ['aurora', 'graphite', 'dawn'] as const

const WELCOME: Line = { kind: 'output', text: "webOS shell — type 'help'." }

/**
 * One-line description for each command, also rendered by `help`. Keeping this
 * as data (not a switch) means `help` can never drift out of sync with the set
 * of commands the parser actually understands.
 */
const COMMAND_HELP: { name: string; desc: string }[] = [
  { name: 'help', desc: 'list available commands' },
  { name: 'ls', desc: 'list installed apps' },
  { name: 'open <id|title>', desc: 'open an app by id or title' },
  { name: 'theme <aurora|graphite|dawn>', desc: 'set the desktop wallpaper' },
  { name: 'echo <text>', desc: 'print text back' },
  { name: 'date', desc: 'print the current date and time' },
  { name: 'clear', desc: 'clear the screen' },
  { name: 'about', desc: 'about this system' },
]

/**
 * TerminalApp — a small, friendly fake shell. State is fully LOCAL (no store
 * writes other than openApp/setWallpaper, no persistence). windowId is not
 * needed, so it is destructured to nothing per the strict-mode convention.
 *
 * IMPORT-CYCLE SAFETY: os/apps.tsx imports this component at module top, so we
 * must never import APPS/APP_BY_ID at module scope. openApp comes from the store
 * (which has no dependency on apps.tsx). The APPS registry is pulled in lazily,
 * via a dynamic import INSIDE the async command handler, after all modules have
 * finished evaluating.
 */
export function TerminalApp({}: AppProps) {
  const openApp = useOSStore((st) => st.openApp)
  const setWallpaper = useOSStore((st) => st.setWallpaper)

  const [lines, setLines] = useState<Line[]>([WELCOME])
  const [input, setInput] = useState('')

  // Command history: submitted non-empty commands (newest last). histIndex is a
  // cursor into it; histIndex === cmdHistory.length means "past the end" (the
  // live, editable input). ArrowUp walks back, ArrowDown walks forward to empty.
  const [cmdHistory, setCmdHistory] = useState<string[]>([])
  const [histIndex, setHistIndex] = useState(0)

  const outputRef = useRef<HTMLDivElement | null>(null)
  const inputRef = useRef<HTMLInputElement | null>(null)

  // Auto-scroll to the newest line after every change to the history length.
  useEffect(() => {
    const el = outputRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines.length])

  // Focus the input on mount (autoFocus on the element handles the very first
  // paint; this covers re-mounts) — guarded so it is a no-op if unavailable.
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  function append(...newLines: Line[]) {
    setLines((prev) => [...prev, ...newLines])
  }

  async function run(raw: string): Promise<void> {
    // Echo the typed line exactly as entered (input lines render with a "$ ").
    append({ kind: 'input', text: raw })

    const trimmed = raw.trim()
    if (trimmed === '') return // blank prompt — no error, just the echo

    // Split on the FIRST run of whitespace: cmd (lowercased) + rest (raw, so
    // echo preserves the user's casing).
    const spaceAt = trimmed.search(/\s/)
    const cmd = (spaceAt === -1 ? trimmed : trimmed.slice(0, spaceAt)).toLowerCase()
    const rest = spaceAt === -1 ? '' : trimmed.slice(spaceAt + 1)

    switch (cmd) {
      case 'help': {
        const width = COMMAND_HELP.reduce((m, c) => Math.max(m, c.name.length), 0)
        append(
          ...COMMAND_HELP.map<Line>((c) => ({
            kind: 'output',
            text: `${c.name.padEnd(width)}  ${c.desc}`,
          })),
        )
        break
      }
      case 'ls': {
        const { APPS } = await import('../os/apps')
        const width = APPS.reduce((m, a) => Math.max(m, a.id.length), 0)
        append(
          ...APPS.map<Line>((a) => ({
            kind: 'output',
            text: `${a.id.padEnd(width)}  ${a.title}`,
          })),
        )
        break
      }
      case 'open': {
        const arg = rest.trim()
        if (arg === '') {
          append({ kind: 'error', text: 'usage: open <id|title>' })
          break
        }
        const { APPS } = await import('../os/apps')
        const needle = arg.toLowerCase()
        const def: AppDefinition | undefined = APPS.find(
          (a) => a.id.toLowerCase() === needle || a.title.toLowerCase() === needle,
        )
        if (def) {
          openApp(def)
          append({ kind: 'output', text: `Opening ${def.title}…` })
        } else {
          append({ kind: 'error', text: `no app matching '${arg}'` })
        }
        break
      }
      case 'theme': {
        const arg = rest.trim().toLowerCase()
        if ((WALLPAPER_IDS as readonly string[]).includes(arg)) {
          setWallpaper(arg)
          append({ kind: 'output', text: `theme → ${arg}` })
        } else {
          append({
            kind: 'error',
            text: `theme: expected one of ${WALLPAPER_IDS.join(', ')}`,
          })
        }
        break
      }
      case 'echo': {
        append({ kind: 'output', text: rest })
        break
      }
      case 'date': {
        append({ kind: 'output', text: new Date().toString() })
        break
      }
      case 'clear': {
        setLines([])
        break
      }
      case 'about': {
        append({ kind: 'output', text: 'webOS 0.1.0 — a desktop in the browser.' })
        break
      }
      default: {
        append({ kind: 'error', text: `command not found: ${cmd} (try 'help')` })
        break
      }
    }
  }

  function onSubmit() {
    const raw = input
    setInput('')

    const trimmed = raw.trim()
    if (trimmed !== '') {
      setCmdHistory((prev) => {
        const next = [...prev, trimmed]
        setHistIndex(next.length) // reset cursor to "past the end"
        return next
      })
    } else {
      setHistIndex(cmdHistory.length)
    }

    void run(raw)
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Enter') {
      e.preventDefault()
      onSubmit()
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      if (cmdHistory.length === 0) return
      const next = Math.max(0, histIndex - 1)
      setHistIndex(next)
      setInput(cmdHistory[next] ?? '')
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      if (cmdHistory.length === 0) return
      const next = Math.min(cmdHistory.length, histIndex + 1)
      setHistIndex(next)
      // At/after the end, the input is the live (empty) editable line.
      setInput(next >= cmdHistory.length ? '' : (cmdHistory[next] ?? ''))
      return
    }
  }

  return (
    <div className={s.term}>
      <div
        ref={outputRef}
        className={s.output}
        onClick={() => inputRef.current?.focus()}
      >
        {lines.map((line, i) => (
          <div
            key={i}
            className={
              line.kind === 'error'
                ? s.lineError
                : line.kind === 'input'
                  ? s.lineInput
                  : s.lineOutput
            }
          >
            {line.kind === 'input' ? (
              <>
                <span className={s.promptInline} aria-hidden="true">
                  ${' '}
                </span>
                {line.text}
              </>
            ) : (
              line.text
            )}
          </div>
        ))}
      </div>

      <div className={s.inputRow}>
        <span className={s.prompt} aria-hidden="true">
          $
        </span>
        <input
          ref={inputRef}
          className={s.input}
          type="text"
          value={input}
          spellCheck={false}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          // eslint-disable-next-line jsx-a11y/no-autofocus
          autoFocus
          aria-label="Terminal input"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </div>
    </div>
  )
}
