import QtQuick
import SeWer

Item {
    id: glass
    property real corner: Ui.radius
    readonly property real frostLevel: Ui.prefs.hyperglassFrost / 100
    readonly property real darkness: Ui.prefs.hyperglassTint / 100
    readonly property color pigment: Ui.tint("#111116", Ui.accent, 0.045)
    readonly property color baseColor: Ui.alpha(pigment, darkness)
    readonly property color matte: Qt.tint(baseColor, Ui.alpha("#292b34", frostLevel * .55))
    readonly property bool clear: frostLevel === 0 && darkness === 0
    readonly property bool hardware: GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown

    Rectangle {
        anchors.fill: parent
        radius: glass.corner
        visible: glass.clear || !glass.hardware || finish.status === ShaderEffect.Error
        border.color: "#45ffffff"
        Rectangle {
            x: glass.corner
            width: Math.max(0, parent.width - x * 2)
            height: 1
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "#04ffffff" }
                GradientStop { position: 0.17; color: "#77ffffff" }
                GradientStop { position: 0.48; color: "#08ffffff" }
                GradientStop { position: 0.93; color: Ui.alpha(Ui.accent, 0.45) }
                GradientStop { position: 1; color: "#00ffffff" }
            }
        }
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.tint(glass.matte, Ui.alpha(Ui.accent, glass.frostLevel * 0.28)) }
            GradientStop { position: 0.6; color: Qt.tint(glass.matte, Ui.alpha("#a8b7ce", glass.frostLevel * 0.12)) }
            GradientStop { position: 1; color: Qt.tint(glass.matte, Ui.alpha("#080912", glass.frostLevel * 0.19)) }
        }
    }
    ShaderEffect {
        id: finish
        anchors.fill: parent
        visible: !glass.clear && glass.hardware && status !== ShaderEffect.Error
        property vector2d dimensions: Qt.vector2d(width, height)
        property real radiusPx: glass.corner
        property real frost: glass.frostLevel
        property real shade: glass.darkness
        property color base: glass.baseColor
        property color accent: Ui.accent
        fragmentShader: "qrc:/sewer/assets/glass.frag.qsb"
    }
}
