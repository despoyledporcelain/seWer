import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import SeWer

Rectangle {
    id: root
    objectName: "effectsPane"
    radius: Ui.radius
    color: Ui.playerSurface
    readonly property var space: Ui.prefs.spatial
    property int tab: 0

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 14
        spacing: 10
        RowLayout {
            LabelText { text: Ui.eq; size: 18; Layout.fillWidth: true }
            Action { symbol: "equalizer/power"; label: Ui.eq; selected: Ui.prefs.eqOn; extent: 30; onClicked: Player.setOption("eqOn", !selected) }
            Action { symbol: "party/close"; label: Ui.close; extent: 30; onClicked: Ui.closePanel("effects") }
        }
        Choice {
            Layout.fillWidth: true
            labels: [Ui.t("Полосы","Bands"),Ui.t("Пространство","Spatial")]
            selected: root.tab
            onChosen: i => root.tab = i
        }
        Flickable {
            id: effectsScroll
            ScrollBar.vertical: LiquidScrollBar { id: effectsBar; view: effectsScroll; wheelStep: 78; intensity: 0.68 }
            Layout.fillWidth: true
            Layout.fillHeight: true
            boundsBehavior: Flickable.StopAtBounds
            clip: true
            contentHeight: body.implicitHeight
            contentWidth: width
            ColumnLayout {
                id: body
                width: parent.width
                spacing: 12
                GridLayout {
                    id: presets
                    transform: Translate { y: effectsBar.displacement(presets.y + presets.height / 2) }
                    visible: root.tab === 0
                    Layout.fillWidth: true
                    columns: 4
                    rowSpacing: 4
                    columnSpacing: 4
                    Repeater {
                        model: ["flat","bass","vocal","treble","punch","air","rock","electro"]
                        delegate: Action {
                            required property string modelData
                            required property int index
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            Layout.preferredWidth: 1
                            extent: 30
                            textSize: 11
                            text: [Ui.t("Сброс","Reset"),Ui.t("Бас","Bass"),Ui.t("Вокал","Vocal"),Ui.t("Верх","Treble"),
                                   "Punch","Air",Ui.t("Рок","Rock"),"Electro"][index]
                            onClicked: Player.preset(modelData)
                        }
                    }
                }
                RowLayout {
                    id: bands
                    transform: Translate { y: effectsBar.displacement(bands.y + bands.height / 2) }
                    Layout.fillWidth: true
                    visible: root.tab === 0
                    spacing: 0
                    Repeater {
                        model: ["60","170","350","1k","3.5k","8k","15k"]
                        delegate: ColumnLayout {
                            id: band
                            required property string modelData
                            required property int index
                            Layout.fillWidth: true
                            Layout.preferredWidth: 1
                            LabelText {
                                Layout.alignment: Qt.AlignHCenter
                                text: eq.value > 0 ? "+" + eq.value : String(eq.value)
                                size: 11
                                color: Ui.bright
                            }
                            Rail {
                                id: eq
                                Layout.alignment: Qt.AlignHCenter
                                Layout.preferredHeight: Math.max(100, Math.min(190, root.height - 416))
                                orientation: Qt.Vertical
                                from: -12; to: 12; stepSize: 1
                                snapMode: Slider.SnapAlways
                                accent: Ui.accent
                                value: Ui.prefs.eqOn ? Ui.prefs.eqGains[band.index] : 0
                                onMoved: Player.setBand(band.index, value)
                                label: qsTr("%1 Hz").arg(band.modelData)
                                reduced: Ui.reduced
                            }
                            LabelText { text: band.modelData; Layout.alignment: Qt.AlignHCenter; color: Ui.muted; size: 11 }
                        }
                    }
                }
                ColumnLayout {
                    id: spatial
                    transform: Translate { y: effectsBar.displacement(spatial.y + spatial.height / 2) }
                    visible: root.tab === 1
                    Layout.fillWidth: true
                    spacing: 8
                    Choice {
                        Layout.fillWidth: true
                        labels: [Ui.t("Выкл.","Off"),Ui.t("Близко","Near"),Ui.t("Зал","Hall"),Ui.t("Вихрь","Swirl")]
                        selected: !root.space.enabled ? 0 : root.space.mode === "orbit" ? 3 : root.space.room > 60 ? 2 : 1
                        onChosen: i => i ? Player.setSpatial("preset", ["","near","hall","swirl"][i]) : Player.setSpatial("enabled",false)
                    }
                    Rectangle {
                        Layout.fillWidth: true
                        Layout.preferredHeight: 116
                        radius: 12
                        color: Ui.fill
                        Glyph { width: 23; height: 23; anchors.centerIn: parent; name: "examples/headphones"; ink: Ui.muted }
                        Rectangle {
                            width: 14; height: 14; radius: 7
                            color: Ui.accent
                            x: (parent.width - width) * (1 + (root.space.x ?? 0.62)) / 2
                            y: (parent.height - height) * (1 + (root.space.z ?? 0)) / 2
                        }
                        MouseArea {
                            anchors.fill: parent
                            onPressed: mouse => change(mouse.x, mouse.y)
                            onPositionChanged: mouse => { if (pressed) change(mouse.x, mouse.y) }
                            function change(px: real, py: real) {
                                Player.setSpatial("enabled", true)
                                Player.setSpatial("x", Math.max(-1, Math.min(1, px / width * 2 - 1)))
                                Player.setSpatial("z", Math.max(-1, Math.min(1, py / height * 2 - 1)))
                            }
                        }
                    }
                    Repeater {
                        model: [["mix", Ui.t("Смешивание","Mix"),70],["width", Ui.t("Ширина","Width"),65],
                                ["room", Ui.t("Отражения","Room"),15], ["period", Ui.t("Оборот","Orbit"),20]]
                        delegate: SettingRail {
                            required property var modelData
                            visible: modelData[0] !== "period" || root.space.mode === "orbit"
                            label: modelData[1]
                            number: root.space[modelData[0]] ?? modelData[2]
                            start: modelData[0] === "period" ? 4 : 0
                            end: modelData[0] === "period" ? 60 : 100
                            unit: modelData[0] === "period" ? Ui.t(" с"," s") : "%"
                            onChange: v => Player.setSpatial(modelData[0], v)
                        }
                    }
                }
                SettingRail {
                    id: speedRail
                    transform: Translate { y: effectsBar.displacement(speedRail.y + speedRail.height / 2) }
                    label: Ui.t("Скорость","Speed")
                    start: 75; end: 125; unit: "%"
                    number: Player.room.active ? 100 : Math.round(Ui.prefs.speed * 100)
                    enabled: !Player.room.active
                    onChange: v => Player.setOption("speed", v / 100)
                }
                SettingRail {
                    id: pitchRail
                    transform: Translate { y: effectsBar.displacement(pitchRail.y + pitchRail.height / 2) }
                    label: Ui.t("Тональность","Pitch")
                    start: -12; end: 12
                    number: Player.room.active ? 0 : Ui.prefs.pitch
                    enabled: !Player.room.active
                    onChange: v => Player.setOption("pitch", v)
                }
                SwitchRow {
                    id: pitchSwitch
                    transform: Translate { y: effectsBar.displacement(pitchSwitch.y + pitchSwitch.height / 2) }
                    label: Ui.t("Тон со скоростью","Pitch follows rate")
                    checked: Ui.prefs.shiftPitch
                    onToggle: Player.setOption("shiftPitch", !checked)
                }
                Action {
                    id: fadeButton
                    transform: Translate { y: effectsBar.displacement(fadeButton.y + fadeButton.height / 2) }
                    Layout.fillWidth: true
                    text: Ui.t("Кроссфейд","Crossfade")
                    symbol: "equalizer/open-crossfade"
                    onClicked: { Ui.section = "playback"; Ui.navigate("settings") }
                }
            }
        }
    }
}
