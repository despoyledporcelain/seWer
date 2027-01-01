pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import SeWer

Row {
    id: root
    property real arrival: 1
    required property var counts
    required property int peak
    required property date today
    required property int selection
    signal picked(int day)
    readonly property bool week: counts.length === 7
    readonly property var locale: Qt.locale(Ui.ru ? "ru_RU" : "en_US")
    function dayLabel(index: int, format: string): string {
        const date = new Date(today)
        date.setDate(date.getDate() + 1 + index - counts.length)
        return date.toLocaleDateString(locale, format)
    }
    function focusDay(index: int) {
        if (index >= 0 && index < buttons.count) buttons.itemAt(index).forceActiveFocus(Qt.TabFocusReason)
    }

    Repeater {
        id: buttons
        model: root.counts.length
        delegate: AbstractButton {
            id: day
            ButtonMotion { id: dayFeedback; over: day.hovered; held: day.down }
            required property int index
            objectName: "recapDay" + index
            readonly property int plays: root.counts[index] || 0
            readonly property bool chosen: root.selection === index
            readonly property real phase: Math.max(0, Math.min(1, (root.arrival - 0.32 * index / buttons.count) / 0.68))
            opacity: Ui.waveFade(phase)
            transform: Translate { y: Ui.waveLift(day.phase) }
            readonly property bool highlighted: hovered || visualFocus || chosen
            width: root.width / root.counts.length
            height: root.height
            hoverEnabled: true
            activeFocusOnTab: index === (root.selection >= 0 ? root.selection : root.counts.length - 1)
            Accessible.name: root.dayLabel(index, "d MMMM") + " · " + Ui.t("Прослушивания", "Plays") + " " + plays
            Accessible.selected: chosen
            onClicked: root.picked(chosen ? -1 : index)
            Keys.onLeftPressed: root.focusDay(index - 1)
            Keys.onRightPressed: root.focusDay(index + 1)
            Keys.onReturnPressed: click()
            Keys.onEnterPressed: click()
            Keys.onEscapePressed: root.picked(-1)
            background: Rectangle {
                radius: 8
                color: day.highlighted ? Ui.fill : "transparent"
                border.color: day.visualFocus ? Ui.bright : "transparent"
            }
            contentItem: Item {
                Rectangle {
                    id: bar
                    transform: Scale { origin.x: bar.width / 2; xScale: 1 + .13 * dayFeedback.motion - .21 * dayFeedback.pressure }
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 26
                    width: Math.min(root.week ? 48 : 16, day.width * 0.62)
                    height: day.plays ? Math.max(5, (day.height - 54) * day.plays / Math.max(1, root.peak)) : 3
                    radius: Math.min(7, width / 2)
                    opacity: !day.plays ? 0.22 : day.highlighted || root.selection < 0 ? 1 : 0.4
                    gradient: Gradient {
                        GradientStop { position: 0; color: day.highlighted ? Ui.ink : Ui.tint(Ui.accent, Ui.ink, 0.55) }
                        GradientStop { position: 1; color: Ui.alpha(Ui.endAccent, 0.55) }
                    }
                    Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 130 } }
                    Behavior on height { NumberAnimation { duration: Ui.reduced ? 0 : 200; easing.type: Easing.OutCubic } }
                }
                LabelText {
                    visible: root.week || day.highlighted
                    anchors.horizontalCenter: bar.horizontalCenter
                    anchors.bottom: bar.top
                    anchors.bottomMargin: 4
                    font.weight: Font.Bold
                    size: 12
                    text: day.plays
                }
                LabelText {
                    anchors.horizontalCenter: parent.horizontalCenter
                    anchors.bottom: parent.bottom
                    anchors.bottomMargin: 3
                    visible: root.week || day.index % 7 === 1 || day.highlighted
                    color: day.highlighted ? Ui.ink : Ui.settingsHint
                    size: 11
                    text: root.dayLabel(day.index, root.week ? "ddd, d" : "d")
                }
            }
        }
    }
}
