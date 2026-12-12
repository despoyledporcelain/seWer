import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import './styles.css'
import App, { ExternalPanelWindow } from './app.jsx'
import { MotionConfig } from 'framer-motion'
import MotionIcon from './shared/ui/motion-icon.jsx'
import { reducedMotionNow, subscribeReducedMotion } from './shared/motion/motion-preference.js'
import { useReducedMotion } from './shared/motion/use-motion-preference.js'

/* bridge.js импортируется из app.jsx — фасад window.electronAPI к этому
   моменту уже стоит (порядок модулей: bridge → react → app) */
const panelKind = /^#panel-(equalizer|lyrics|party)$/.exec(window.location.hash)?.[1]
const root = document.getElementById('root')
if (panelKind) {
  document.body.append(root)
  document.getElementById('app-shell').remove()
}
const windowButtons = document.querySelectorAll('#titlebar .win-btn')

if (!panelKind) {
  let dragged = false
  window.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return
    dragged = event.pointerType === 'mouse' && event.altKey
    if (!dragged) return
    event.preventDefault()
    event.stopImmediatePropagation()
    window.electronAPI.startWindowDrag()
  }, true)
  window.addEventListener('click', event => {
    if (!dragged || event.detail === 0) return
    dragged = false
    event.preventDefault()
    event.stopImmediatePropagation()
  }, true)
}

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
