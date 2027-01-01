pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Action {
    id: card
    required property int index
    required property var modelData
    property int firstIndex: 0
    objectName: "searchPlaylist" + (firstIndex + index)
    readonly property real side: width - 12
    readonly property color tone: Qt.hsla((Number(modelData.id) * .618034) % 1, .32, .43, 1)
    implicitHeight: side + 16 + 44 * Ui.scale
    label: [modelData.title, modelData.owner].filter(Boolean).join(" · ")
    flatStyle: true
    rounding: 14
    required property ListView view
    onClicked: Ui.openSearchPlaylist(firstIndex + index, Math.max(0, view.contentY - view.originY))
    contentItem: Item {
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            y: 3
            width: card.side * .83
            height: 24
            color: Ui.alpha(Ui.bright, .2)
            radius: 10
        }
        Art {
            id: cover
            anchors.horizontalCenter: parent.horizontalCenter
            y: 9 - 3 * card.motion + 3 * card.pressure
            scale: 1 - .04 * card.pressure
            width: card.side
            height: width
            url: card.modelData.cover || ""
            pixels: 360
            radius: 12
            Rectangle {
                visible: !cover.ready
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient {
                    GradientStop { position: 0; color: Ui.tint(card.tone, Ui.accent, .18) }
                    GradientStop { position: 1; color: Ui.tint("#111116", card.tone, .32) }
                }
                Glyph {
                    progress: card.motion
                    pressure: card.pressure
                    anchors.centerIn: parent
                    name: "playlists"
                    ink: Ui.alpha(Ui.ink, .75)
                    width: parent.width * .32
                    height: width
                }
            }
            PlaylistLike {
                anchors { right: parent.right; top: parent.top; margins: 7 }
                playlist: card.modelData
                surface: "#bc08080c"
            }
            Rectangle {
                visible: card.modelData.count >= 0
                anchors { right: parent.right; bottom: parent.bottom; margins: 7 }
                width: amount.implicitWidth + 16
                height: amount.implicitHeight + 6
                radius: 7
                color: "#b3000000"
                LabelText {
                    id: amount
                    anchors.centerIn: parent
                    text: {
                        const n = card.modelData.count
                        if (!Ui.ru) return n === 1 ? qsTr("1 track") : qsTr("%1 tracks").arg(n)
                        const ending = n % 100
                        if (ending >= 11 && ending <= 14) return qsTr("%1 треков").arg(n)
                        if (n % 10 === 1) return qsTr("%1 трек").arg(n)
                        if (n % 10 >= 2 && n % 10 <= 4) return qsTr("%1 трека").arg(n)
                        return qsTr("%1 треков").arg(n)
                    }
                    size: 11
                    font.weight: Font.Bold
                }
            }
        }
        Column {
            x: 7
            y: card.side + 16
            width: parent.width - 14
            spacing: 1
            LabelText { width: parent.width; text: card.modelData.title; font.weight: Font.Bold; size: 14 }
            LabelText { width: parent.width; text: card.modelData.owner || ""; color: Ui.settingsHint; size: 12 }
        }
    }
}
