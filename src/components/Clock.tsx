import { useEffect, useState } from 'react'
import s from './TopBar.module.css'

/**
 * Clock — self-contained live clock for the top bar. Ticks every second and
 * renders via Intl.DateTimeFormat (short weekday + day + HH:MM, 24h). The
 * tabular-nums style (in TopBar.module.css) keeps the width fixed so the bar
 * never reflows on each tick. Intentionally silent for screen readers.
 */
export function Clock() {
  const [now, setNow] = useState(() => new Date())
  // Build the formatter once; it is locale-aware via the host environment.
  const [fmt] = useState(
    () =>
      new Intl.DateTimeFormat(undefined, {
        weekday: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
  )

  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(id)
  }, [])

  return <span className={s.clock}>{fmt.format(now)}</span>
}
