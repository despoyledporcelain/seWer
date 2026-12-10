import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import './styles.css'
import App, { ExternalPanelWindow } from './app.jsx'
import { MotionConfig } from 'framer-motion'
import MotionIcon from './MotionIcon.jsx'
import { reducedMotionNow, subscribeReducedMotion } from './motion-preference.js'
import { useReducedMotion } from './use-motion-preference.js'

/* bridge.js импортируется из app.jsx — фасад window.electronAPI к этому
   моменту уже стоит (порядок модулей: bridge → react → app) */
const panelKind = /^#panel-(equalizer|lyrics|party)$/.exec(window.location.hash)?.[1]
const root = document.getElementById('root')
if (panelKind) {
  document.body.append(root)
  document.getElementById('app-shell').remove()
}
const windowButtons = document.querySelectorAll('#titlebar .win-btn')

function syncMotionPreference() {
  document.documentElement.toggleAttribute('data-reduced-motion', reducedMotionNow())
}
syncMotionPreference()
subscribeReducedMotion(syncMotionPreference)

function AppRoot() {
  const reduced = useReducedMotion()
  return <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>
    {panelKind ? <ExternalPanelWindow kind={panelKind} /> : <App />}
    {Array.from(windowButtons, button => createPortal(
      <MotionIcon name={button.dataset.win === 'close' ? 'topbar/window-close' : 'topbar/window-minimize'}
        size="var(--topbar-icon-size)"/>,
      button,
      button.dataset.win,
    ))}
  </MotionConfig>
}

createRoot(root).render(<AppRoot />)
