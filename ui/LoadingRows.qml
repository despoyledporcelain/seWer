import QtQuick
import SeWer

Column {
    id: root
    spacing: 14
    clip: true
    Repeater {
        model: 6
        delegate: Row {
            required property int index
            spacing: 14
            Rectangle { width: 46; height: 46; radius: 9; color: Ui.fill }
            Column {
                topPadding: 7
                spacing: 9
                Rectangle { width: root.width * (0.32 + index % 3 * 0.09); height: 12; radius: 6; color: Ui.fill }
                Rectangle { width: root.width * 0.22; height: 9; radius: 5; color: Ui.fill }
            }
        }
    }
}
