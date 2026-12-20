import QtQuick

Canvas {
    width: 48
    height: 48
    onPaint: {
        const c = getContext("2d")
        c.reset()
        c.save()
        c.scale(width / 48, height / 48)
        c.fillStyle = "#fff"
        c.shadowColor = "#ccffffff"
        c.shadowBlur = 6
        c.beginPath()
        c.moveTo(22, 7)
        for (let i=0; i<4; ++i) {
            c.quadraticCurveTo(24, 1, 26, 7)
            c.bezierCurveTo(30, 18, 30, 18, 41, 22)
            c.translate(24,24)
            c.rotate(Math.PI/2)
            c.translate(-24,-24)
        }
        c.fill()
        c.restore()
    }
}
