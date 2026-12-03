import { createRoot } from 'react-dom/client'
import { createPortal } from 'react-dom'
import './styles.css'
import App, { ExternalPanelWindow } from './app.jsx'
import { MotionConfig } from 'framer-motion'
import MotionIcon from './MotionIcon.jsx'

/* bridge.js импортируется из app.jsx — фасад window.electronAPI к этому
   моменту уже стоит (порядок модулей: bridge → react → app) */
const panelKind = /^#panel-(equalizer|lyrics|party)$/.exec(window.location.hash)?.[1]
const root = document.getElementById('root')
if (panelKind) {
  document.body.append(root)
  document.getElementById('app-shell').remove()
}
const windowButtons = document.querySelectorAll('#titlebar .win-btn')

createRoot(root).render(
  <MotionConfig reducedMotion="user">
    {panelKind ? <ExternalPanelWindow kind={panelKind} /> : <App />}
    {Array.from(windowButtons, button => createPortal(
      <MotionIcon name={button.dataset.win === 'close' ? 'topbar/window-close' : 'topbar/window-minimize'}
        size="var(--topbar-icon-size)"/>,
      button,
      button.dataset.win,
    ))}
  </MotionConfig>,
)
