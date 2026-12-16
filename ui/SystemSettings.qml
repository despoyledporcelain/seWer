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
            label: Ui.t("Сворачивать в трей при закрытии","Minimize to tray on close")
            checked: Ui.prefs.minimizeToTray
            onToggle: Player.setOption("minimizeToTray", !checked)
        }
    }
    SettingGroup {
        objectName: "motion"
        SwitchRow {
            label: Ui.t("Уменьшить движение","Reduce motion")
            checked: Ui.reduced
            onToggle: Player.setOption("reduceMotion", !checked)
        }
    }
}
