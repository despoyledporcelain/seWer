import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "fade"
        icon: "equalizer/open-crossfade"
        SettingRail {
            defaultValue: 0
            label: Ui.t("Длительность","Duration")
            start: 0; end: 12; step: 0.5
            number: Ui.prefs.crossfade
            unit: Ui.t(" с"," s")
            onChange: v => Player.setOption("crossfade", v)
        }
        GridLayout {
            Layout.fillWidth: true
            columns: 3
            rowSpacing: 7; columnSpacing: 7
            Repeater {
                model: [Ui.t("Срез","Cut"),Ui.t("Короткий","Short"),Ui.t("Радио","Radio"),"Flow",Ui.t("Микс","Mix"),"DJ"]
                delegate: SettingButton {
                    id: preset
                    required property int index
                    required property string modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    extent: 40
                    readonly property real seconds: [0.5,2,3,5,8,12][index]
                    label: modelData + " · " + seconds + Ui.t(" с"," s")
                    onClicked: Player.fadePreset(index)
                    contentItem: RowLayout {
                        spacing: 3
                        LabelText {
                            Layout.leftMargin: 12
                            Layout.fillWidth: true
                            font.weight: Font.DemiBold
                            fontSizeMode: Text.HorizontalFit
                            minimumPixelSize: 10
                            text: preset.modelData
                        }
                        LabelText {
                            Layout.rightMargin: 12
                            color: Ui.settingsHint
                            size: 12
                            text: preset.seconds + Ui.t(" с"," s")
                        }
                    }
                }
            }
        }
    }
    SettingGroup {
        objectName: "curve"
        SettingChoice {
            labels: [Ui.t("Равная мощность","Equal power"),Ui.t("Плавно","Smooth"),Ui.t("Линейно","Linear")]
            selected: ["power","smooth","linear"].indexOf(Ui.prefs.crossfadeCurve)
            onChosen: i => Player.setOption("crossfadeCurve", ["power","smooth","linear"][i])
        }
        SwitchRow {
            label: Ui.t("Сокращать переход для коротких треков","Shorten transition for short tracks")
            checked: Ui.prefs.crossfadeSmart
            onToggle: Player.setOption("crossfadeSmart", !checked)
        }
        SettingRail {
            defaultValue: 0
            label: Ui.t("Пропустить вступление","Skip intro")
            start: 0; end: 10; step: 0.5
            number: Ui.prefs.crossfadeIntro
            unit: Ui.t(" с"," s")
            onChange: v => Player.setOption("crossfadeIntro", v)
        }
    }
    SettingGroup {
        objectName: "sound"
        SwitchRow {
            label: Ui.t("Продолжать при запуске","Resume on launch")
            checked: Ui.prefs.autoplay
            onToggle: Player.setOption("autoplay", !checked)
        }
        SettingButton {
            text: Ui.eq
            symbol: "player/equalizer"
            onClicked: {
                if (Ui.panelName === "effects") Ui.navigate("player")
                else Ui.togglePanel("effects")
            }
        }
    }
}
