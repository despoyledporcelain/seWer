import { createRoot } from 'react-dom/client'
import './styles.css'
import App, { ExternalPanelWindow } from './app.jsx'
import { MotionConfig } from 'framer-motion'
import { InterfaceTooltip } from './interface-tooltip.jsx'

/* bridge.js импортируется из app.jsx — фасад window.electronAPI к этому
   моменту уже стоит (порядок модулей: bridge → react → app) */
const panelKind = /^#panel-(equalizer|lyrics|party)$/.exec(window.location.hash)?.[1]
const root = document.getElementById('root')
if (panelKind) {
  document.body.append(root)
  document.getElementById('app-shell').remove()
}

createRoot(root).render(
  <MotionConfig reducedMotion="user">
    {panelKind ? <ExternalPanelWindow kind={panelKind} /> : <App />}
    <InterfaceTooltip />
  </MotionConfig>,
)
