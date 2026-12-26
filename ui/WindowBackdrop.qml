pragma ComponentBehavior: Bound
import QtQuick
import SeWer

ThemeBackdrop {
    id: root
    required property int material
    property bool dimmed: true
    visible: !Ui.clearGlass
    readonly property string backgroundMode: material > 1 ? "default" : Ui.prefs.theme.bgMode
    mode: backgroundMode
    startColor: Ui.windowColor(material)
    endColor: colors ? colors.edge : Ui.prefs.theme.bgColor2
    accent: colors ? colors.main : "transparent"
    lights: colors?.lights ?? []
    glowStrength: (Ui.prefs.theme.bgGlow ?? 100) / 100
    angle: Ui.prefs.theme.bgAngle
    radius: Ui.radius

    // Crossfade two static textures. Only opacity changes during playback transitions.
    readonly property var colors: backgroundMode === "cover" ? Ui.coverPalette : null
    property var current: null
    property var previous: null
    onColorsChanged: {
        const old = current
        current = colors
        if (!colors || !old || !visible || Ui.reduced || Player.background || glowStrength === 0) {
            fade.stop()
            previous = null
            return
        }
        const weight = previous ? outgoing.opacity : 0
        previous = weight > 0 ? {
            main: Ui.tint(old.main, previous.main, weight),
            edge: Ui.tint(old.edge, previous.edge, weight),
            lights: weight > .5 ? previous.lights : old.lights
        } : old
        fade.restart()
    }
    Loader {
        id: outgoing
        anchors.fill: parent
        active: !!root.previous
        sourceComponent: ThemeBackdrop {
            mode: "cover"
            startColor: root.previous ? Ui.coverBase(root.previous) : root.startColor
            endColor: root.previous?.edge ?? "transparent"
            accent: root.previous?.main ?? "transparent"
            lights: root.previous?.lights ?? []
            glowStrength: root.glowStrength
            radius: root.radius
        }
        NumberAnimation on opacity {
            id: fade
            running: false
            from: 1; to: 0
            duration: Ui.reduced ? 0 : 560
            easing.type: Easing.InOutCubic
            onFinished: root.previous = null
        }
    }
    Rectangle {
        anchors.fill: parent
        visible: root.dimmed && !Ui.translucentSettings
        color: Ui.alpha("#000000", (Ui.prefs.theme.bgShade ?? 0) / 100)
        radius: Ui.radius
    }
}
