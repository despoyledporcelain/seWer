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
            label: Ui.t("Меньше анимаций","Reduce motion")
            checked: Ui.reduced
            onToggle: Player.setOption("reduceMotion", !checked)
        }
    }
}
