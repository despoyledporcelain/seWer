import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "words"
        SettingChoice {
            labels: [Ui.t("Встроенная","Sidebar"),Ui.t("В окне","Window")]
            selected: ["sidebar","window"].indexOf(Ui.prefs.lyricsPlacement)
            onChosen: i => Ui.setPlacement("lyrics",["sidebar","window"][i])
        }
        SwitchRow {
            label: Ui.t("Выравнивать по центру","Center lyrics")
            checked: Ui.prefs.lyricsCentered
            onToggle: Player.setOption("lyricsCentered", !checked)
        }
        SwitchRow {
            label: Ui.t("Клавиша F для полного экрана","F for fullscreen")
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
            label: Ui.t("Следовать за песней","Follow playback")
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
            label: Ui.t("Смещение текста","Lyrics offset"); number: Ui.prefs.lyricOffset
            start: -500; end: 500; step: 50; unit: Ui.t(" мс"," ms")
            onChange: v => Player.setOption("lyricOffset", v)
        }
    }
    SettingGroup {
        objectName: "sources"
        SwitchRow {
            label: Ui.t("Искать текст в сети", "Look up lyrics online")
            checked: Ui.prefs.lyricsOnline
            onToggle: {
                if (!checked && !Ui.prefs.lyricsSources.length) Player.setOption("lyricsSources", ["lrclib", "genius"])
                Player.setOption("lyricsOnline", !checked)
            }
        }
        SettingChoice {
            objectName: "lyricsSources"
            visible: Ui.prefs.lyricsOnline
            label: Ui.t("Порядок источников","Source order")
            columns: 2
            readonly property var orders: [["lrclib", "genius"], ["genius", "lrclib"], ["lrclib"], ["genius"]]
            labels: ["LRCLIB → Genius", "Genius → LRCLIB", "LRCLIB", "Genius"]
            selected: orders.findIndex(pair => pair.join() === Ui.prefs.lyricsSources.join())
            onChosen: i => Player.setOption("lyricsSources", orders[i])
        }
    }
}
