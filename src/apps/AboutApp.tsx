import { useOSStore } from '../os/store'
import type { AppProps } from '../os/types'
import s from './apps.module.css'

/**
 * AboutApp — static presentation plus one live readout (open-window count).
 *
 * Note the empty destructure `{}: AppProps`: under noUnusedParameters, both an
 * unused named param AND `_: AppProps` would be flagged, so we destructure to
 * nothing. The component genuinely does not need windowId.
 */
export function AboutApp({}: AppProps) {
  const count = useOSStore((st) => st.windows.length)

  return (
    <div className={s.about}>
      <h1 className={s.aboutTitle}>webOS</h1>
      <p className={s.aboutBody}>
        Draggable, resizable windows on a zustand store, zero UI dependencies.
        Pointer Events all the way down.
      </p>
      <dl className={s.aboutMeta}>
        <div className={s.metaRow}>
          <dt>Open windows</dt>
          <dd className={s.num}>{count}</dd>
        </div>
        <div className={s.metaRow}>
          <dt>Version</dt>
          <dd className={s.num}>0.1.0</dd>
        </div>
      </dl>
    </div>
  )
}
