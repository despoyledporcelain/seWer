import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "fade"
        icon: "equalizer/open-crossfade"
        FadePreview { Layout.fillWidth: true }
        LabelText {
            Layout.fillWidth: true
            color: Ui.settingsHint
            size: 12
            wrapMode: Text.Wrap
            text: Ui.t("Потяни границу от центра, чтобы увеличить время перехода.", "Drag away from the center to increase the overlap.")
        }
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
                model: [Ui.t("Быстрый","Cut"),Ui.t("Короткий","Short"),Ui.t("Радио","Radio"),Ui.t("Плавный","Flow"),Ui.t("Микс","Mix"),"DJ"]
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
                        scale: preset.labelScale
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
        SettingChoice {
            label: Ui.t("Как меняется громкость", "Volume curve")
            labels: [Ui.t("Равная мощность","Equal power"),Ui.t("Плавно","Smooth"),Ui.t("Линейно","Linear")]
            selected: ["power","smooth","linear"].indexOf(Ui.prefs.crossfadeCurve)
            onChosen: i => Player.setOption("crossfadeCurve", ["power","smooth","linear"][i])
        }
        SwitchRow {
            label: Ui.t("Сокращать переход на коротких треках","Shorten transition for short tracks")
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
        objectName: "equalizer"
        SwitchRow {
            label: Ui.t("Включить эквалайзер", "Enable equalizer")
            checked: Ui.prefs.eqOn
            onToggle: Player.setOption("eqOn", !checked)
        }
        EqualizerGraph {
            Layout.fillWidth: true
            Layout.preferredHeight: 170
            tint: Ui.bright
            flash: 1
            reveal: 1
        }
        GridLayout {
            columns: 4
            Layout.fillWidth: true
            Repeater {
                model: ["flat","bass","vocal","treble","punch","air","rock","electro"]
                delegate: SettingButton {
                    required property int index
                    required property string modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    text: [Ui.t("Сброс","Reset"),Ui.t("Бас","Bass"),Ui.t("Вокал","Vocal"),Ui.t("Высокие","Treble"),
                           "Punch","Air",Ui.t("Рок","Rock"),"Electro"][index]
                    selected: index === 0 ? !Ui.prefs.eqOn : Ui.prefs.eqOn &&
                              Player.eqPresets[modelData].every((v,i) => v === Ui.prefs.eqGains[i])
                    onClicked: Player.preset(modelData)
                }
            }
        }
    }
    SettingGroup {
        objectName: "sound"
        SwitchRow {
            label: Ui.t("При запуске продолжать трек с места остановки","Resume the last track on launch")
            checked: Ui.prefs.autoplay
            onToggle: Player.setOption("autoplay", !checked)
        }
        SettingChoice {
            label: Ui.t("Повтор", "Repeat")
            labels: [Ui.t("Выкл.", "Off"), Ui.t("Весь список", "All tracks"), Ui.t("Один трек", "One track")]
            selected: Ui.prefs.repeat
            onChosen: i => Player.setOption("repeat", i)
        }
        SwitchRow {
            label: Ui.t("Перемешать треки", "Shuffle tracks")
            checked: Ui.prefs.shuffle
            onToggle: Player.setOption("shuffle", !checked)
        }
        SettingRail {
            label: Ui.t("Скорость воспроизведения", "Playback speed")
            enabled: !Player.room.active
            number: Player.room.active ? 100 : Math.round(Ui.prefs.speed * 100)
            start: 75; end: 125; defaultValue: 100; unit: "%"
            onChange: v => Player.setOption("speed", v / 100)
        }
        SwitchRow {
            label: Ui.t("Сохранять высоту звука при изменении скорости", "Preserve pitch when changing speed")
            enabled: !Player.room.active
            checked: !Ui.prefs.shiftPitch
            onToggle: Player.setOption("shiftPitch", checked)
        }
    }
}
