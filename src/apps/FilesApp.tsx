import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent } from 'react'
import type { AppProps } from '../os/types'
import s from './FilesApp.module.css'

/**
 * FilesApp — a read-only fake Finder over a STATIC virtual tree. No store, no
 * localStorage, no per-window data, so windowId is genuinely unused → `{}`.
 *
 * Navigation is held in `path` (folder names from root; [] = root). The current
 * folder + its children are derived by walking the tree. `selectedIndex` tracks
 * the keyboard cursor within the current listing. Everything is read-only:
 * folders navigate, files only select.
 */

type Node =
  | { name: string; kind: 'folder'; children: Node[] }
  | { name: string; kind: 'file'; ext?: string }

const file = (name: string, ext?: string): Node => ({ name, kind: 'file', ext })
const folder = (name: string, children: Node[]): Node => ({ name, kind: 'folder', children })

// Module-level static tree. Includes an EMPTY folder ('Old') to exercise the
// empty state, and a nested project to exercise deep breadcrumbs.
const ROOT: Node[] = [
  folder('Documents', [
    file('resume.pdf', 'pdf'),
    file('budget.xlsx', 'xlsx'),
    file('notes.txt', 'txt'),
  ]),
  folder('Pictures', [
    file('vacation.jpg', 'jpg'),
    file('screenshot.png', 'png'),
    folder('Old', []),
  ]),
  folder('Projects', [
    folder('webos', [
      file('README.md', 'md'),
      file('package.json', 'json'),
      folder('src', [file('App.tsx', 'tsx'), file('main.tsx', 'tsx')]),
    ]),
  ]),
  folder('Music', [file('intro.mp3', 'mp3'), file('outro.wav', 'wav')]),
  file('readme.txt', 'txt'),
]

function iconFor(node: Node): string {
  if (node.kind === 'folder') return '📁'
  switch (node.ext) {
    case 'pdf':
      return '📕'
    case 'txt':
    case 'md':
      return '📄'
    case 'jpg':
    case 'jpeg':
    case 'png':
      return '🖼️'
    case 'xlsx':
    case 'csv':
      return '📊'
    case 'json':
    case 'ts':
    case 'tsx':
      return '🧩'
    default:
      return '📄'
  }
}

/** Walk the tree along `path`, returning the children of the folder at the end. */
function childrenAt(path: string[]): Node[] {
  let level: Node[] = ROOT
  for (const segment of path) {
    const next = level.find((n) => n.kind === 'folder' && n.name === segment)
    if (!next || next.kind !== 'folder') return []
    level = next.children
  }
  return level
}

export function FilesApp({}: AppProps) {
  const [path, setPath] = useState<string[]>([])
  const [selectedIndex, setSelectedIndex] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)

  const children = useMemo(() => childrenAt(path), [path])

  // Focus the list root on mount so arrow-key navigation works the instant the
  // window opens, instead of only after the user clicks inside (the window root
  // otherwise holds focus and onKeyDown never fires here).
  useEffect(() => {
    rootRef.current?.focus()
  }, [])

  function enterFolder(name: string) {
    setPath((prev) => [...prev, name])
    setSelectedIndex(0)
  }

  function goUp() {
    setPath((prev) => (prev.length === 0 ? prev : prev.slice(0, -1)))
    setSelectedIndex(0)
  }

  function goToDepth(depth: number) {
    setPath((prev) => prev.slice(0, depth))
    setSelectedIndex(0)
  }

  function activate(node: Node, index: number) {
    if (node.kind === 'folder') {
      enterFolder(node.name)
    } else {
      setSelectedIndex(index)
    }
  }

  // Every handled key calls stopPropagation() so the event does NOT bubble to
  // Window's React onKeyDown (useWindowKeyboard), which would otherwise move or
  // resize the whole window by 16px on each arrow press.
  function onKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    switch (e.key) {
      case 'ArrowDown': {
        e.preventDefault()
        e.stopPropagation()
        setSelectedIndex((i) => Math.min(i + 1, Math.max(children.length - 1, 0)))
        break
      }
      case 'ArrowUp': {
        e.preventDefault()
        e.stopPropagation()
        setSelectedIndex((i) => Math.max(i - 1, 0))
        break
      }
      case 'ArrowRight':
      case 'Enter': {
        e.preventDefault()
        e.stopPropagation()
        const node = children[selectedIndex]
        if (node && node.kind === 'folder') enterFolder(node.name)
        break
      }
      case 'ArrowLeft':
      case 'Backspace': {
        e.preventDefault()
        e.stopPropagation()
        goUp()
        break
      }
    }
  }

  return (
    <div className={s.files} ref={rootRef} tabIndex={0} onKeyDown={onKeyDown} aria-label="File browser">
      <nav className={s.breadcrumb} aria-label="Breadcrumb">
        <button
          type="button"
          className={s.crumb}
          aria-label="Home"
          onClick={() => goToDepth(0)}
        >
          ⌂
        </button>
        {path.map((segment, i) => (
          <span key={`${segment}-${i}`} className={s.crumbGroup}>
            <span className={s.sep} aria-hidden="true">
              ›
            </span>
            <button
              type="button"
              className={s.crumb}
              onClick={() => goToDepth(i + 1)}
            >
              {segment}
            </button>
          </span>
        ))}
      </nav>

      {children.length === 0 ? (
        <div className={s.empty}>This folder is empty</div>
      ) : (
        <ul className={s.list}>
          {children.map((node, index) => {
            const selected = index === selectedIndex
            return (
              <li key={node.name}>
                <button
                  type="button"
                  className={s.row}
                  data-selected={selected}
                  aria-selected={selected}
                  aria-label={node.kind === 'folder' ? `Folder ${node.name}` : `File ${node.name}`}
                  onClick={() => activate(node, index)}
                >
                  <span className={s.icon} aria-hidden="true">
                    {iconFor(node)}
                  </span>
                  <span className={s.name}>{node.name}</span>
                  {node.kind === 'folder' && (
                    <span className={s.chevron} aria-hidden="true">
                      ›
                    </span>
                  )}
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
