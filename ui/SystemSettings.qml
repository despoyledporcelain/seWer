import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "language"
        SettingChoice {
            labels: [qsTr("Русский"),qsTr("English")]
            selected: Ui.ru ? 0 : 1
            onChosen: i => Player.setOption("language", i ? "EN" : "RU")
        }
    }
    SettingGroup {
        id: icons
        objectName: "appIcon"
        readonly property var names: Ui.ru
            ? ["Волна","Вспышка","Поток","Старт","W","Диск","Эхо","Нота","Фаза","Искра","Сердце","Слушать"]
            : ["Wave","Flash","Flow","Play","W","Disc","Echo","Note","Phase","Spark","Heart","Listen"]
        readonly property var black: Player.appIcons.filter(key => key === "icon" || key.endsWith("-dark"))
        readonly property var white: Player.appIcons.filter(key => key.endsWith("-light"))
        readonly property bool light: white.includes(Ui.prefs.appIcon)
        readonly property var variants: light ? white : black
        readonly property int current: variants.indexOf(Ui.prefs.appIcon)
        trailing: LabelText {
            text: icons.names[icons.current] || ""
            size: 12
            color: Ui.muted
        }
        SettingChoice {
            objectName: "appIconColor"
            labels: [Ui.t("Чёрная","Black"), Ui.t("Белая","White")]
            selected: icons.light ? 1 : 0
            onChosen: i => Player.setOption("appIcon", (i ? icons.white : icons.black)[Math.max(0, icons.current)])
        }
        GridLayout {
            Layout.fillWidth: true
            columns: 6
            columnSpacing: 4
            rowSpacing: 4
            Repeater {
                model: icons.visible ? icons.variants : []
                delegate: SettingButton {
                    id: tile
                    required property int index
                    required property string modelData
                    objectName: "appIcon-" + modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 48
                    extent: Math.min(60, width)
                    label: icons.names[index]
                    hint: label
                    selected: Ui.prefs.appIcon === modelData
                    Accessible.checked: selected
                    surface: selected ? Ui.highlightSurface : "transparent"
                    onClicked: Player.setOption("appIcon", modelData)
                    contentItem: Rectangle {
                        color: "transparent"
                        radius: tile.rounding
                        border.color: tile.selected ? Ui.accent : "transparent"
                        border.width: 2
                        Image {
                            anchors.centerIn: parent
                            width: Math.min(parent.width, parent.height) * .76
                            height: width
                            source: "qrc:/sewer/assets/" + tile.modelData + ".png"
                            scale: 1 + .085 * tile.motion - .15 * tile.pressure
                            sourceSize.width: 128
                            mipmap: true
                        }
                    }
                }
            }
        }
    }
    WindowPresets {}
    SettingGroup {
        objectName: "windows"
        SwitchRow {
            label: Ui.t("Запускать вместе с Windows","Start with Windows")
            checked: Ui.prefs.startWithWindows
            onToggle: Player.setOption("startWithWindows", !checked)
        }
        SwitchRow {
            label: Ui.t("При закрытии сворачивать в трей","Minimize to tray on close")
            checked: Ui.prefs.minimizeToTray
            onToggle: Player.setOption("minimizeToTray", !checked)
        }
    }
    SettingGroup {
        objectName: "desktopIsland"
        SettingChoice {
            label: Ui.t("Показывать поверх окон", "Show above other windows")
            labels: [Ui.t("Выкл.", "Off"), Ui.t("При сворачивании", "When minimized"), Ui.t("Всегда", "Always")]
            selected: Ui.prefs.desktopIsland
            onChosen: i => Player.setOption("desktopIsland", i)
        }
        SwitchRow {
            label: Ui.t("Скрывать в полноэкранных играх и приложениях", "Hide in full-screen games and apps")
            checked: Ui.prefs.islandHideFullscreen
            onToggle: Player.setOption("islandHideFullscreen", !checked)
        }
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            text: Ui.t("Наведи курсор на капсулу, чтобы раскрыть плеер. Нажми на обложку, чтобы открыть seWer.",
                       "Hover over the capsule to show controls. Click the artwork to open seWer.")
        }
    }
    SettingGroup {
        objectName: "motion"
        SwitchRow {
            objectName: "showTooltips"
            label: Ui.t("Подсказки при наведении", "Show tooltips on hover")
            checked: Ui.showTooltips
            onToggle: Player.setOption("showTooltips", !checked)
        }
        SwitchRow {
            label: Ui.t("Меньше анимаций","Reduce motion")
            checked: Ui.reduced
            onToggle: Player.setOption("reduceMotion", !checked)
        }
    }
}
