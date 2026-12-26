pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: glass
    property real corner: Ui.radius
    property bool inset: false
    property bool compact: false
    property bool previewPreset: false
    readonly property bool hyper: Ui.clearGlass || previewPreset
    readonly property real frostLevel: previewPreset ? .38 : Ui.settingsFrost
    readonly property real darkness: previewPreset ? .55 : Ui.prefs.hyperglassTint / 100
    property real bodyOpacity: 1
    // The full-window material and the HyperGlass preset preview are independent of panel styling.
    readonly property bool plain: inset && !previewPreset && Ui.prefs.glassPanels === false
    readonly property bool tinted: !previewPreset && Ui.tintedPanels
    readonly property bool neutral: previewPreset || (Ui.neutralGlass && !tinted)
    readonly property color keyLight: neutral ? "#e1e1e1" : Ui.glassLight
    readonly property color bounceLight: neutral ? "#c6c6c6" : Ui.glassReflection
    readonly property color pigment: tinted ? Ui.tint("#080912", Ui.panelAccent, inset ? .32 : .15) :
                                    Ui.tint(neutral ? "#090909" : "#080912", keyLight, .035)
    readonly property color baseColor: {
        if (!inset) return Ui.alpha(pigment, darkness)
        if (compact) return Ui.alpha(pigment, previewPreset ? .26 : hyper ? .22 : .16)
        if (hyper) return Ui.alpha(pigment, (.26 - .12 * darkness) * bodyOpacity)
        if (Ui.coverTheme) return Ui.alpha(pigment, .21)
        return Ui.translucentSettings ? Ui.alpha(pigment, .14) : Ui.alpha(Ui.panelTone, tinted ? .046 : .026)
    }
    readonly property real haze: frostLevel * (1.3 - .3 * frostLevel)
    readonly property color matte: Qt.tint(baseColor, Ui.alpha(Ui.tint("#686868", keyLight, .08),
                                                               haze * (inset ? .14 : .49)))
    readonly property color edgeShade: inset ? matte : Qt.tint(matte, Ui.alpha("#070707", .33 * darkness))
    readonly property bool hardware: GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
    readonly property bool fallback: !hardware || finish.status === ShaderEffect.Error
    Accessible.ignored: true

    // The light follows the pointer only while it is over a panel. No idle animation.
    HoverHandler {
        id: hover
        parent: glass.parent
        enabled: glass.inset && !glass.plain && !glass.compact && !glass.fallback && glass.visible && !Ui.reduced && !Player.background
        blocking: false
    }
    property real intensity: hover.hovered ? 1 : 0
    Behavior on intensity {
        NumberAnimation { duration: Ui.reduced ? 0 : hover.hovered ? 150 : 320; easing.type: Easing.OutCubic }
    }

    Rectangle {
        anchors.fill: parent
        radius: glass.corner
        visible: glass.plain
        color: Ui.panel
    }
    Rectangle {
        anchors.fill: parent
        radius: glass.corner
        visible: !glass.plain && glass.fallback
        border.color: Ui.alpha(glass.keyLight, glass.compact ? .115 : glass.inset ? .14 : .19)
        Rectangle {
            x: glass.corner
            width: Math.max(0, parent.width - x * 2)
            height: 1
            opacity: glass.compact ? .36 : glass.inset ? .66 : .86
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "#04ffffff" }
                GradientStop { position: 0.17; color: "#77ffffff" }
                GradientStop { position: 0.48; color: "#08ffffff" }
                GradientStop { position: 0.93; color: Ui.alpha(glass.bounceLight, 0.45) }
                GradientStop { position: 1; color: "#00ffffff" }
            }
        }
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.tint(glass.edgeShade, Ui.alpha(glass.keyLight, glass.inset ? .105 : glass.haze * .10)) }
            GradientStop { position: .36; color: Qt.tint(glass.matte, Ui.alpha(glass.keyLight, glass.inset ? .022 : 0)) }
            GradientStop { position: .7; color: glass.matte }
            GradientStop { position: 1; color: Qt.tint(glass.edgeShade, Ui.alpha(glass.bounceLight, glass.inset ? .047 : glass.haze * .07)) }
        }
    }
    ShaderEffect {
        id: finish
        anchors.fill: parent
        visible: !glass.plain && !glass.fallback
        property vector2d dimensions: Qt.vector2d(width, height)
        property real radiusPx: glass.corner
        property real frost: glass.frostLevel
        property real insetPane: glass.inset ? 1 : 0
        property real compactPane: glass.compact ? 1 : 0
        property real hyper: glass.hyper ? 1 : 0
        property real strength: glass.intensity
        property vector2d pointerPos: Qt.vector2d(hover.point.position.x, hover.point.position.y)
        property color base: glass.baseColor
        property color lightTone: glass.keyLight
        property color bounceTone: glass.bounceLight
        fragmentShader: Ui.motionShader("glass.frag.qsb")
    }
}
