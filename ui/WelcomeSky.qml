import QtQuick
import SeWer

// Draw the filaments only on resize or palette changes.
Canvas {
    property color tint: Ui.tint("#ac91ff", Ui.accent, 0.25)
    onTintChanged: requestPaint()
    onPaint: {
        const c = getContext("2d")
        c.reset()
        const w = width, h = height, mid = w / 2
        const halo = c.createRadialGradient(mid, h/2, 0, mid, h/2, h/2)
        halo.addColorStop(0, "#88fff5ef")
        halo.addColorStop(0.26, Ui.alpha(tint, 0.36))
        halo.addColorStop(1, Ui.alpha(tint, 0))
        c.fillStyle = halo
        c.fillRect(0, 0, w, h)
        const ribbon = c.createLinearGradient(0, 0, w, 0)
        ribbon.addColorStop(0, "transparent")
        ribbon.addColorStop(0.18, "#ffae85")
        ribbon.addColorStop(0.5, "#fff6ee")
        ribbon.addColorStop(0.82, tint)
        ribbon.addColorStop(1, "transparent")
        c.strokeStyle = ribbon
        for (let i = 0; i < 38; ++i) {
            const f = i / 37
            c.globalAlpha = 0.09 + 0.32 * Math.pow(f, 4)
            c.beginPath()
            c.moveTo(0, h * (0.32 + f * 0.34))
            c.bezierCurveTo(w * 0.24, h * (1.35 - f), w * 0.27, h * (-0.46 + f), mid, h/2)
            c.bezierCurveTo(w * 0.73, h * (1.46 - f), w * 0.76, h * (-0.35 + f), w, h * (0.68 - f * 0.34))
            c.stroke()
        }
        c.fillStyle = "#fff"
        for (let j = 1; j <= 92; ++j) {
            const x = (j * 0.618034) % 1
            const y = (j * j * 0.1317) % 1
            c.globalAlpha = Math.sin(x*Math.PI) * Math.sin(y*Math.PI) * 0.75
            const d = 0.7 + j % 4 * 0.4
            c.fillRect(w*x, h*y, d, d)
        }
    }
}
