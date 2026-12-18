import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "words"
        SettingChoice {
            labels: [Ui.t("Встроенный","Sidebar"),Ui.t("В окне","Window")]
            selected: ["sidebar","window"].indexOf(Ui.prefs.lyricsPlacement)
            onChosen: i => Ui.setPlacement("lyrics",["sidebar","window"][i])
        }
        SwitchRow {
            label: Ui.t("Выравнивать по центру","Center lyrics")
            checked: Ui.prefs.lyricsCentered
            onToggle: Player.setOption("lyricsCentered", !checked)
        }
        SwitchRow {
            label: Ui.t("Открывать текст на весь экран по клавише F","F for fullscreen")
            checked: Ui.prefs.lyricsShortcut
            onToggle: Player.setOption("lyricsShortcut", !checked)
        }
        SettingRail {
            defaultValue: 22
            label: Ui.t("Размер текста","Lyrics size"); number: Ui.prefs.lyricsSize
            start: 15; end: 36; unit: " px"
            onChange: v => Player.setOption("lyricsSize", v)
        }
    }
    SettingGroup {
        objectName: "sync"
        SwitchRow {
            objectName: "lyricsFollow"
            label: Ui.t("Прокручивать текст вслед за музыкой","Follow playback")
            checked: Ui.prefs.lyricsFollow
            onToggle: Player.setOption("lyricsFollow", !checked)
        }
        SettingChoice {
            label: Ui.t("Подсветка текста","Highlight")
            labels: [Ui.t("По словам","By word"),Ui.t("По строкам","By line")]
            selected: Ui.prefs.lyricsSync === "line" ? 1 : 0
            onChosen: i => Player.setOption("lyricsSync",i ? "line" : "word")
        }
        SettingChoice {
            label: Ui.t("Эффект активной строки","Active line effect")
            labels: [Ui.t("Без эффекта","Plain"),Ui.t("Свечение","Glow"),Ui.t("Подъём","Lift")]
            selected: ["plain","glow","lift"].indexOf(Ui.prefs.lyricsEffect)
            onChosen: i => Player.setOption("lyricsEffect", ["plain","glow","lift"][i])
        }
        SettingRail {
            defaultValue: 0
            label: Ui.t("Сдвиг текста по времени","Lyrics offset"); number: Ui.prefs.lyricOffset
            start: -500; end: 500; step: 50; unit: Ui.t(" мс"," ms")
            onChange: v => Player.setOption("lyricOffset", v)
        }
    }
    SettingGroup {
        objectName: "sources"
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            text: !Ui.prefs.lyricsOnline || !Ui.prefs.lyricsSources.length
                ? Ui.t("Только локальные файлы и сохранённые тексты.", "Local files and cached lyrics only.")
                : Ui.t("Перетащи источник за полоски. Верхний имеет приоритет. Если выключить оба, останутся только сохранённые тексты и локальные файлы.",
                       "Drag your preferred source to the top. Turn both off to use only cached lyrics and local files.")
        }
        Item {
            id: sources
            objectName: "lyricsSources"
            Layout.fillWidth: true
            implicitHeight: 112
            readonly property var keys: ["lrclib", "genius"]
            readonly property var activeKeys: Ui.prefs.lyricsOnline ? Ui.prefs.lyricsSources : []
            readonly property int first: Ui.prefs.lyricsSources[0] === "genius" ? 1 : 0
            property int preview: -1
            signal chosen(int index)
            onChosen: index => Player.setOption("lyricsSources", [keys[index], keys[1 - index]])
            function toggle(i: int) {
                const key = keys[i]
                if (activeKeys.includes(key)) {
                    if (activeKeys.length === 1) Player.setOption("lyricsOnline", false)
                    else Player.setOption("lyricsSources", [keys[1-i]])
                } else {
                    Player.setOption("lyricsSources", Array.from(activeKeys).concat([key]))
                    if (!Ui.prefs.lyricsOnline) Player.setOption("lyricsOnline", true)
                }
            }
            Repeater {
                model: ["LRCLIB", "Genius"]
                delegate: Rectangle {
                    id: card
                    required property int index
                    required property string modelData
                    readonly property int slot: index === sources.first ? 0 : 1
                    property real offset: slot * 60
                    width: sources.width
                    height: 52
                    radius: Math.min(14, Ui.radius)
                    y: grab.held ? offset : 60 * (index === (sources.preview < 0 ? sources.first : sources.preview) ? 0 : 1)
                    z: grab.pressed ? 1 : 0
                    color: grab.pressed ? Ui.tint("#24242b", Ui.accent, .20) : Ui.fill
                    Behavior on y { enabled: !grab.pressed && !Ui.reduced; NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                    SwitchRow {
                        anchors { left: parent.left; right: parent.right; verticalCenter: parent.verticalCenter; leftMargin: 48; rightMargin: 14 }
                        label: card.modelData
                        checked: sources.activeKeys.includes(sources.keys[card.index])
                        onToggle: sources.toggle(card.index)
                    }
                    MouseArea {
                        id: grab
                        width: parent.width - 74
                        height: parent.height
                        enabled: sources.activeKeys.length === 2
                        cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                        preventStealing: true
                        property real origin: 0
                        property bool held: false
                        activeFocusOnTab: enabled
                        Accessible.role: Accessible.Button
                        Accessible.name: Ui.t("Поменять источники местами", "Swap sources")
                        Accessible.onPressAction: sources.chosen(1 - sources.first)
                        Keys.onSpacePressed: sources.chosen(1 - sources.first)
                        Keys.onUpPressed: sources.chosen(card.index)
                        Keys.onDownPressed: sources.chosen(1 - card.index)
                        onPressed: mouse => {
                            origin = mouse.y
                            card.offset = 60 * card.slot
                            held = true
                        }
                        onPositionChanged: mouse => {
                            if (!pressed) return
                            card.offset = Math.max(0, Math.min(60, mapToItem(sources, mouse.x, mouse.y).y - origin))
                            sources.preview = card.offset < 30 ? card.index : 1 - card.index
                        }
                        onReleased: {
                            if (sources.preview >= 0 && sources.preview !== sources.first) sources.chosen(sources.preview)
                            held = false
                            sources.preview = -1
                        }
                        onCanceled: { held = false; sources.preview = -1 }
                        Column {
                            x: 16; anchors.verticalCenter: parent.verticalCenter; spacing: 4
                            Repeater {
                                model: 3
                                Rectangle { width: 15; height: 2; radius: 1; color: grab.activeFocus ? Ui.bright : Ui.settingsHint }
                            }
                            opacity: grab.enabled ? 1 : .3
                        }
                    }
                }
            }
        }
    }
}
