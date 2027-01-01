pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import SeWer

Rectangle {
    id: root
    objectName: "effectsPane"
    property bool inSidebar: false
    radius: Ui.radius
    color: "transparent"
    GlassSurface { anchors.fill: parent; inset: true; z: -1 }
    readonly property var space: Ui.prefs.spatial
    readonly property var presets: ["flat","bass","vocal","treble","punch","air","rock","electro"]
    readonly property var names: [Ui.t("Сброс","Reset"),Ui.t("Бас","Bass"),Ui.t("Вокал","Vocal"),
        Ui.t("Верх","Treble"),"Punch","Air",Ui.t("Рок","Rock"),"Electro"]
    readonly property var scenes: [Ui.t("Выкл.","Off"),Ui.t("Близко","Near"),Ui.t("Зал","Hall"),Ui.t("Вихрь","Swirl")]
    readonly property int sceneIndex: !space.enabled ? 0 : space.mode === "orbit" ? 3 :
        space.x === 0 && space.z === -0.48 && space.room === 0 && space.mix === 48 && space.width === 25 ? 1 :
        space.x === 0 && space.z === -0.88 && space.room === 82 && space.mix === 72 && space.width === 100 ? 2 : -1
    readonly property var shapes: Player.eqPresets ?? ({})
    property string previewPreset: ""
    readonly property int presetIndex: !Ui.prefs.eqOn ? 0 : !shapes.flat ? presets.indexOf(previewPreset) :
        presets.findIndex(name => shapes[name].every((gain, i) => gain === Ui.prefs.eqGains[i]))
    property int tab: 0
    readonly property bool spatial: tab === 1
    readonly property bool powered: spatial ? !!space.enabled : !!Ui.prefs.eqOn
    readonly property int selected: spatial ? sceneIndex : presetIndex
    readonly property bool narrow: width < 234
    readonly property bool shortPanel: height < 575
    property real mix: spatial ? 1 : 0
    property real flash: 1
    property real reveal: Ui.reduced ? 1 : 0
    readonly property real hueStep: Math.max(0, selected) / (spatial ? 3 : 7)
    property color tint: Ui.tint(Ui.tint(Ui.accent, Ui.endAccent, hueStep), Ui.ink, 0.27)
    Behavior on tint { ColorAnimation { duration: Ui.reduced ? 0 : 360 } }
    Behavior on mix {
        NumberAnimation { duration: Ui.reduced ? 0 : 400; easing.type: Easing.InOutCubic }
    }
    NumberAnimation {
        id: sweep
        target: root; property: "flash"
        from: 0; to: 1; duration: 580
    }
    NumberAnimation {
        id: open
        target: root; property: "reveal"
        from: 0; to: 1; duration: 530; easing.type: Easing.OutCubic
    }
    Component.onCompleted: if (!Ui.reduced) open.start()
    function pulse() {
        if (!Ui.reduced) sweep.restart()
    }
    function select(i: int) {
        if (spatial) {
            if (i === 0) Player.setSpatial("enabled",false)
            else Player.setSpatial("preset",["","near","hall","swirl"][i])
        } else {
            previewPreset = presets[i]
            Player.preset(presets[i])
        }
        pulse()
    }
    onTabChanged: {
        effectsScroll.cancelFlick()
        effectsScroll.contentY = 0
        pulse()
    }
    component MixRail: RowLayout {
        id: row
        required property string label
        required property real number
        property int low: 0
        property int high: 100
        property string suffix: "%"
        signal change(real value)
        Layout.fillWidth: true
        spacing: 6
        opacity: enabled ? 1 : 0.4
        LabelText {
            text: row.label
            size: 12
            Layout.preferredWidth: root.narrow ? 64 : 90
            Layout.minimumWidth: 0
        }
        Rail {
            id: slider
            Layout.fillWidth: true
            Layout.minimumWidth: 36
            Layout.preferredWidth: 70
            Layout.preferredHeight: 27
            accent: root.tint
            trackColor: Ui.alpha(Ui.ink, 0.14)
            thickness: 4
            label: row.label
            from: row.low; to: row.high; stepSize: 1
            snapMode: Rail.SnapAlways
            reduced: Ui.reduced
            value: row.number
            onMoved: row.change(value)
            Behavior on value {
                enabled: !slider.pressed && !Ui.reduced
                NumberAnimation { duration: 320; easing.type: Easing.InOutCubic }
            }
        }
        LabelText {
            text: (row.low < 0 && row.number > 0 ? "+" : "") + row.number + row.suffix
            size: 11; font.weight: Font.Bold
            color: root.tint
            horizontalAlignment: Text.AlignRight
            Layout.preferredWidth: 41
        }
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: root.narrow ? 9 : 13
        spacing: root.shortPanel ? 7 : 11
        RowLayout {
            Layout.fillWidth: true
            spacing: 4
            LabelText {
                text: Ui.eq; size: root.narrow ? 15 : 18; font.weight: Font.Bold
                Layout.fillWidth: true; Layout.minimumWidth: 0
            }
            Action {
                symbol: "equalizer/power"; label: root.spatial ? Ui.t("Сцена","Stage") : Ui.eq
                selected: root.powered; extent: 32; iconSize: 18; rounding: 16
                paint: selected ? root.tint : Ui.muted
                surface: selected ? Ui.selected : Ui.fill
                onClicked: {
                    if (root.spatial) Player.setSpatial("enabled", !root.powered)
                    else Player.setOption("eqOn", !root.powered)
                    root.pulse()
                }
            }
            Action { symbol: "party/close"; label: Ui.close; extent: 30; iconSize: 17; flatStyle: true; onClicked: Ui.closePanel("effects") }
        }
        Choice {
            Layout.fillWidth: true
            labels: [Ui.t("Частоты","Bands"),Ui.t("Сцена","Stage")]
            selected: root.tab
            onChosen: i => root.tab = i
        }
        Flickable {
            id: effectsScroll
            Layout.fillWidth: true
            Layout.fillHeight: true
            boundsBehavior: Flickable.StopAtBounds
            clip: true
            contentHeight: body.implicitHeight + 3
            contentWidth: width
            ScrollBar.vertical: LiquidScrollBar {
                view: effectsScroll
                policy: root.inSidebar ? ScrollBar.AlwaysOff : ScrollBar.AsNeeded
                implicitWidth: 4
                wheelStep: 72
                intensity: 0.65
            }
            ColumnLayout {
                id: body
                width: effectsScroll.width
                spacing: root.shortPanel ? 8 : 12
                Rectangle {
                    id: instrument
                    Layout.fillWidth: true
                    Layout.preferredHeight: Math.round(Math.max(168,Math.min(246,root.height * 0.345)))
                    radius: 17
                    clip: true
                    gradient: Gradient {
                        GradientStop { position: 0; color: Ui.alpha(root.tint, Ui.clearGlass ? 0.09 : 0.14) }
                        GradientStop { position: 1; color: Ui.settingsWell }
                    }
                    border.color: Ui.alpha(root.tint,0.14)
                    ThemeBackdrop {
                        width: 140; height: width
                        mode: "halo"; startColor: "transparent"; accent: root.tint
                        scale: 1.65
                        x: (parent.width + 90) * root.flash - 115
                        y: (parent.height - height) / 2
                        opacity: Math.sin(Math.PI * root.flash) * 0.74
                    }
                    RowLayout {
                        x: 13; y: 10
                        width: parent.width - 26
                        spacing: 7
                        Rectangle { width: 6; height: 6; radius: 3; color: root.powered ? root.tint : Ui.muted }
                        LabelText {
                            Layout.fillWidth: true; Layout.minimumWidth: 0
                            size: 13; font.weight: Font.Bold
                            text: root.selected < 0 ? Ui.t("Вручную","Custom") :
                                  root.spatial ? root.scenes[root.sceneIndex] :
                                  root.presetIndex === 0 ? Ui.t("Ровно","Flat") : root.names[root.presetIndex]
                            color: root.tint
                            scale: 1 + 0.035 * Math.sin(root.flash * Math.PI)
                            transformOrigin: Item.Left
                        }
                        LabelText {
                            color: Ui.muted; size: 10
                            text: root.spatial ? (root.sceneIndex === 3 ? (root.space.period ?? 20) + Ui.t(" с"," s") : "L  /  R") :
                                  "±12 " + Ui.t("дБ","dB")
                        }
                    }
                    EqualizerGraph {
                        x: 6 - 24 * root.mix; y: 34
                        width: parent.width - 12; height: parent.height - 42
                        opacity: 1 - root.mix
                        visible: opacity > 0; enabled: !root.spatial
                        scale: 1 - 0.09 * root.mix
                        tint: root.tint; flash: root.flash; reveal: root.reveal
                    }
                    SoundStage {
                        x: 6 + 24 * (1 - root.mix); y: 31
                        width: parent.width - 12; height: parent.height - 39
                        opacity: root.mix
                        visible: opacity > 0; enabled: root.spatial
                        scale: 0.85 + 0.15 * root.mix
                        tint: root.tint; flash: root.flash; reveal: root.mix
                    }
                }
                GridLayout {
                    id: bank
                    Layout.fillWidth: true
                    columns: root.narrow ? 2 : 4
                    rowSpacing: 5; columnSpacing: 5
                    opacity: root.reveal
                    transform: Translate { y: 12 * (1 - root.reveal) }
                    Repeater {
                        model: root.spatial ? root.scenes : root.names
                        delegate: Action {
                            id: chip
                            required property int index
                            required property string modelData
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            Layout.preferredWidth: 1
                            readonly property var shape: root.spatial ? [] : root.shapes[root.presets[index]] ?? []
                            extent: shape.length ? (root.shortPanel ? 38 : 44) : 33
                            label: modelData
                            selected: root.selected === index
                            paint: selected ? Ui.ink : Ui.alpha(Ui.ink, 0.83)
                            surface: selected ? Ui.alpha(root.tint, 0.27) : Ui.fill
                            rounding: 10
                            contentItem: Item {
                                scale: chip.labelScale
                                Column {
                                    anchors.centerIn: parent
                                    spacing: 3
                                    Row {
                                        visible: chip.shape.length > 0
                                        anchors.horizontalCenter: parent.horizontalCenter
                                        spacing: 2
                                        Repeater {
                                            model: chip.shape
                                            delegate: Item {
                                                required property real modelData
                                                required property int index
                                                width: 3; height: 11
                                                transform: Translate {
                                                    y: -3 * Math.sin(Math.PI * Math.max(0, Math.min(1, (chip.motion - index * .5 / chip.shape.length) * 2)))
                                                }
                                                Rectangle {
                                                    width: 3; height: 3; radius: 1.5
                                                    y: 5 - parent.modelData * 0.7
                                                    color: chip.selected ? Ui.ink :
                                                        Ui.tint(Ui.accent, Ui.endAccent, chip.index / 7)
                                                }
                                            }
                                        }
                                    }
                                    LabelText {
                                        anchors.horizontalCenter: parent.horizontalCenter
                                        text: chip.modelData
                                        color: chip.paint
                                        size: root.narrow ? 11 : 10.5
                                        font.weight: Font.DemiBold
                                    }
                                }
                            }
                            scale: selected && !Ui.reduced ? 1 + .055 * Math.sin(root.flash * Math.PI) : 1
                            onClicked: root.select(index)
                        }
                    }
                }
                Item {
                    Layout.fillWidth: true
                    Layout.preferredHeight: spaceControls.implicitHeight * root.mix
                    clip: true
                    opacity: root.mix
                    enabled: root.spatial
                    ColumnLayout {
                        id: spaceControls
                        width: parent.width
                        spacing: 3
                        Repeater {
                            model: [["mix", Ui.t("Смешивание","Mix"),70],["width", Ui.t("Ширина","Width"),65],
                                    ["room", Ui.t("Отражения","Room"),15], ["period", Ui.t("Оборот","Orbit"),20]]
                            delegate: MixRail {
                                required property var modelData
                                visible: modelData[0] !== "period" || root.space.mode === "orbit"
                                label: modelData[1]
                                number: root.space[modelData[0]] ?? modelData[2]
                                low: modelData[0] === "period" ? 4 : 0
                                high: modelData[0] === "period" ? 60 : 100
                                suffix: modelData[0] === "period" ? Ui.t(" с"," s") : "%"
                                onChange: v => Player.setSpatial(modelData[0], v)
                            }
                        }
                    }
                }
                Rectangle { Layout.fillWidth: true; height: 1; color: Ui.alpha(Ui.ink, 0.1) }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 3
                    MixRail {
                        label: Ui.t("Скорость","Speed")
                        low: 75; high: 125
                        number: Player.room.active ? 100 : Math.round(Ui.prefs.speed * 100)
                        enabled: !Player.room.active
                        onChange: v => Player.setOption("speed", v / 100)
                    }
                    MixRail {
                        visible: !root.inSidebar
                        label: Ui.t("Тональность","Pitch")
                        low: -12; high: 12; suffix: ""
                        number: Player.room.active ? 0 : Ui.prefs.pitch
                        enabled: !Player.room.active
                        onChange: v => Player.setOption("pitch", v)
                    }
                    SwitchRow {
                        visible: !root.inSidebar
                        label: Ui.t("Тон со скоростью","Pitch follows rate")
                        checked: Ui.prefs.shiftPitch
                        onToggle: Player.setOption("shiftPitch", !checked)
                    }
                }
                Rectangle { visible: !root.spatial; Layout.fillWidth: true; height: 1; color: Ui.alpha(Ui.ink, .1) }
                SettingRail {
                    visible: !root.spatial
                    label: Ui.t("Кроссфейд", "Crossfade")
                    end: 12; step: .5; defaultValue: 0
                    unit: Ui.t(" с", " s")
                    number: Ui.prefs.crossfade
                    onChange: v => Player.setOption("crossfade", v)
                }
                FadePreview { visible: !root.spatial; Layout.fillWidth: true; implicitHeight: 90 }
            }
        }
    }
}
