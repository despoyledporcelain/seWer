import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "presence"
        icon: "settings/discord"
        SwitchRow {
            label: Ui.t("Показывать, что я слушаю","Show what I'm listening to")
            checked: Ui.prefs.discordRpc
            onToggle: Player.setOption("discordRpc", !checked)
        }
        LabelText {
            visible: Ui.prefs.discordRpc
            color: Ui.settingsHint
            text: Player.discordConnected ? Ui.t("Подключено","Connected") : Ui.t("Ожидание Discord или трека","Waiting for Discord or a track")
        }
    }
    SettingGroup {
        objectName: "activity"
        SwitchRow {
            label: Ui.t("Показывать обложки SoundCloud","Show SoundCloud covers")
            checked: Ui.prefs.discordCover
            onToggle: Player.setOption("discordCover", !checked)
        }
        SwitchRow {
            label: Ui.t("Скрывать статус на паузе","Hide activity when paused")
            checked: Ui.prefs.discordPause === "hide"
            onToggle: Player.setOption("discordPause", checked ? "show" : "hide")
        }
        SettingChoice {
            label: Ui.t("Время воспроизведения","Playback time")
            labels: [Ui.t("Прогресс","Progress"),Ui.t("С начала","Elapsed"),Ui.t("Без времени","No time")]
            selected: ["progress","elapsed","none"].indexOf(Ui.prefs.discordTimestamp)
            onChosen: i => Player.setOption("discordTimestamp", ["progress","elapsed","none"][i])
        }
    }
}
