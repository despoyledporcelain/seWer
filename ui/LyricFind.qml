pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

RowLayout {
    id: finder
    signal dismissed()
    readonly property string needle: normalize(field.text)
    readonly property var matches: {
        const rows = []
        if (!needle) return rows
        const lyrics = Player.lines
        for (let i = 0; i < lyrics.length; ++i) {
            if (normalize(lyrics[i].text).includes(needle)) rows.push(i)
        }
        return rows
    }
    property int cursor: 0
    readonly property int row: matches[cursor] ?? -1
    readonly property real timestamp: row >= 0 ? (Player.lines[row]?.time ?? -1) : -1
    readonly property bool canSeek: timestamp >= 0 && !Player.room.guest && !Player.resolving
    onMatchesChanged: cursor = 0
    spacing: 4
    function normalize(value: string): string {
        return value.trim().toLowerCase().replace(/ё/g, "е").replace(/\s+/g, " ")
    }
    function selectQuery() {
        field.forceActiveFocus()
        field.selectAll()
    }
    function move(step: int) {
        if (matches.length) cursor = (cursor + step + matches.length) % matches.length
        field.forceActiveFocus()
    }
    function jump() {
        if (!canSeek) return
        Player.seek(Math.max(0, timestamp - Ui.prefs.lyricOffset))
        dismissed()
    }
    function accept(modifiers: int) {
        if (modifiers & Qt.ControlModifier) jump()
        else move(modifiers & Qt.ShiftModifier ? -1 : 1)
    }
    SearchField {
        id: field
        objectName: "lyricFindInput"
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        maximumLength: 160
        clearable: false
        implicitHeight: 34
        rightPadding: count.visible ? count.implicitWidth + 18 : 12
        placeholderText: Ui.t("Найти в тексте", "Find in lyrics")
        Keys.onEscapePressed: finder.dismissed()
        Keys.onReturnPressed: event => finder.accept(event.modifiers)
        Keys.onEnterPressed: event => finder.accept(event.modifiers)
        Keys.onUpPressed: finder.move(-1)
        Keys.onDownPressed: finder.move(1)
        LabelText {
            id: count
            objectName: "lyricFindCount"
            anchors.right: parent.right
            anchors.rightMargin: 10
            anchors.verticalCenter: parent.verticalCenter
            visible: !!finder.needle
            text: finder.matches.length ? (finder.cursor + 1) + " / " + finder.matches.length :
                  field.width < 240 * Ui.scale ? "0" : Ui.t("Нет совпадений", "No matches")
            color: Ui.settingsHint
            size: 12
        }
    }
    Action {
        symbol: "party/back"
        label: Ui.t("Предыдущая строка", "Previous match")
        iconSize: 14
        extent: 30
        flatStyle: true
        rotation: 90
        enabled: finder.matches.length > 1
        onClicked: finder.move(-1)
    }
    Action {
        objectName: "lyricFindNext"
        symbol: "party/back"
        label: Ui.t("Следующая строка", "Next match")
        iconSize: 14
        extent: 30
        flatStyle: true
        rotation: -90
        enabled: finder.matches.length > 1
        onClicked: finder.move(1)
    }
    Action {
        objectName: "lyricFindSeek"
        visible: finder.canSeek
        text: Ui.time(finder.timestamp)
        label: Ui.t("Перейти к строке", "Seek to line") + " · " + text + "  Ctrl+Enter"
        extent: 30
        onClicked: finder.jump()
    }
    Action {
        symbol: "party/close"
        label: Ui.close
        extent: 30
        flatStyle: true
        iconSize: 16
        onClicked: finder.dismissed()
    }
}
