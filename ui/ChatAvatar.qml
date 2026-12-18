import QtQuick
import SeWer

Rectangle {
    id: face
    property string nickname
    property string avatarUrl
    signal loadFailed()

    implicitWidth: 42
    implicitHeight: width
    radius: width / 2
    color: Ui.tint(Ui.fill, Ui.accent, .20)

    LabelText {
        anchors.centerIn: parent
        visible: !cover.ready
        text: face.nickname.trim().slice(0, 1).toUpperCase()
        font.weight: Font.Bold
        size: Math.round(face.width * 0.36)
        Accessible.ignored: true
    }
    Cover {
        id: cover
        anchors.fill: parent
        source: face.avatarUrl
        onLoadFailed: face.loadFailed()
        radius: face.radius
        pixels: Math.max(96, face.implicitWidth * 2)
        Accessible.ignored: true
    }
}
