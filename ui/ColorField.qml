import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: picker
    required property string label
    required property color value
    signal picked(string hex)
    property bool expanded: false
    property real hue: 0
    property real saturation: 0
    property real brightness: 0
    function sync() {
        if (value.hsvHue >= 0) hue = value.hsvHue
        saturation = value.hsvSaturation
        brightness = value.hsvValue
    }
    function commit() {
        const hex = Qt.hsva(hue, saturation, brightness, 1).toString()
        if (hex !== value.toString()) picked(hex)
    }
    onValueChanged: {
        input.invalid = false
        if (!pad.pressed && !spectrum.pressed) sync()
    }
    onVisibleChanged: if (!visible) {
        expanded = false
        input.reset()
    }
    Keys.onShortcutOverride: event => {
        if (event.key === Qt.Key_Escape && expanded) event.accepted = true
    }
    Keys.onEscapePressed: event => {
        if (!expanded) { event.accepted = false; return }
        expanded = false
        swatch.forceActiveFocus(Qt.TabFocusReason)
    }
    Layout.fillWidth: true
    spacing: 9
    RowLayout {
        Layout.fillWidth: true
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            spacing: 0
            LabelText { text: picker.label; Layout.fillWidth: true; Layout.minimumWidth: 0 }
            LabelText {
                id: errorHint
                objectName: picker.objectName + "-error"
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                visible: input.invalid
                color: "#ffb49a"
                size: 11
                text: Ui.t("Формат #abc или #aabbcc", "Use #abc or #aabbcc")
            }
        }
        Field {
            id: input
            objectName: picker.objectName + "-hex"
            property bool invalid: false
            Layout.preferredWidth: 102
            implicitHeight: 34
            leftPadding: 6
            rightPadding: 6
            horizontalAlignment: TextInput.AlignHCenter
            font.weight: Font.DemiBold
            text: picker.value.toString()
            // Leave room for a bad paste so it can't silently become a valid code.
            maximumLength: 64
            Accessible.name: picker.label + " · HEX"
            Accessible.description: invalid ? errorHint.text : ""
            background: Rectangle {
                radius: 10
                color: input.activeFocus ? Ui.hover : Ui.fill
                border.color: input.invalid ? errorHint.color : input.activeFocus ? Ui.glassLight : Ui.glassEdge
            }
            function reset() {
                invalid = false
                text = Qt.binding(() => picker.value.toString())
            }
            onTextEdited: invalid = false
            Keys.onEscapePressed: { reset(); focus = false }
            onEditingFinished: {
                if (!visible || text === picker.value.toString()) return
                let digits = text.trim().replace(/^#/, "").toLowerCase()
                if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/.test(digits)) {
                    invalid = true
                    return
                }
                if (digits.length === 3) digits = digits.replace(/./g, "$&$&")
                if ("#" + digits !== picker.value.toString()) picker.picked("#" + digits)
                reset()
            }
        }
        Action {
            id: swatch
            objectName: picker.objectName + "-swatch"
            extent: 34
            implicitWidth: 56
            surface: picker.value
            label: Ui.t("Выбрать цвет", "Pick a color") + " · " + picker.label
            Accessible.checkable: true
            Accessible.checked: picker.expanded
            onClicked: { picker.sync(); picker.expanded = !picker.expanded }
            background: Rectangle {
                radius: 10
                color: picker.value
                border.color: picker.expanded || swatch.visualFocus || swatch.hovered ? Ui.ink : "#44ffffff"
                border.width: swatch.visualFocus || picker.expanded ? 2 : 1
                Glyph {
                    progress: swatch.motion
                    pressure: swatch.pressure
                    anchors.centerIn: parent
                    width: 12; height: 12
                    name: "party/back"
                    ink: picker.value.r * .3 + picker.value.g * .59 + picker.value.b * .11 > .55 ? "#16161a" : "white"
                    rotation: picker.expanded ? 90 : -90
                    Behavior on rotation { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
                }
            }
        }
    }
    Rectangle {
        Layout.fillWidth: true
        visible: picker.expanded
        implicitHeight: 172
        radius: Math.min(16, Ui.radius)
        color: Ui.translucentSettings ? Ui.fill : Ui.settingsWell
        Rectangle {
            id: field
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: 12 }
            height: 116
            radius: 9
            objectName: picker.objectName + "-pad"
            activeFocusOnTab: true
            Accessible.role: Accessible.Slider
            Accessible.name: Ui.t("Насыщенность и яркость", "Saturation and brightness")
            Accessible.description: Ui.t("← → Насыщенность %1%, ↑ ↓ Яркость %2%", "← → Saturation %1%, ↑ ↓ Brightness %2%")
                .arg(Math.round(picker.saturation * 100)).arg(Math.round(picker.brightness * 100))
            function adjust(dx: real, dy: real) {
                picker.saturation = Math.max(0, Math.min(1, picker.saturation + dx))
                picker.brightness = Math.max(0, Math.min(1, picker.brightness + dy))
                picker.commit()
            }
            Accessible.onIncreaseAction: adjust(.01, 0)
            Accessible.onDecreaseAction: adjust(-.01, 0)
            Keys.onPressed: event => {
                const step = event.modifiers & Qt.ShiftModifier ? .1 : .01
                switch (event.key) {
                case Qt.Key_Left: adjust(-step, 0); break
                case Qt.Key_Right: adjust(step, 0); break
                case Qt.Key_Down: adjust(0, -step); break
                case Qt.Key_Up: adjust(0, step); break
                default: return
                }
                event.accepted = true
            }
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "#ffffff" }
                GradientStop { position: 1; color: Qt.hsva(picker.hue, 1, 1, 1) }
            }
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient {
                    GradientStop { position: 0; color: "#00000000" }
                    GradientStop { position: 1; color: "#000000" }
                }
            }
            Rectangle {
                visible: field.activeFocus && !pad.pressed
                anchors.fill: parent
                anchors.margins: -4
                radius: field.radius + 4
                color: "transparent"
                border.color: Ui.ink
            }
            Rectangle {
                x: field.width * picker.saturation - 8
                y: field.height * (1 - picker.brightness) - 8
                width: 16; height: 16; radius: 8
                color: picker.value
                border.color: "white"; border.width: 2
                Rectangle { anchors.fill: parent; anchors.margins: -1; radius: 9; color: "transparent"; border.color: "#66000000" }
            }
            MouseArea {
                id: pad
                anchors.fill: parent
                preventStealing: true
                cursorShape: Qt.CrossCursor
                function updateColor(px: real, py: real) {
                    picker.saturation = Math.max(0, Math.min(1, px / width))
                    picker.brightness = Math.max(0, Math.min(1, 1 - py / height))
                    picker.commit()
                }
                onPressed: mouse => { field.forceActiveFocus(Qt.MouseFocusReason); updateColor(mouse.x, mouse.y) }
                onPositionChanged: mouse => { if (pressed) updateColor(mouse.x, mouse.y) }
            }
        }
        Rail {
            id: spectrum
            anchors { left: field.left; right: field.right; top: field.bottom; topMargin: 9 }
            label: Ui.t("Цветовой тон", "Hue")
            accent: "white"
            reduced: Ui.reduced
            stepSize: 1 / 360
            value: picker.hue
            onMoved: { picker.hue = value; picker.commit() }
            background: Rectangle {
                anchors.centerIn: parent
                width: parent.width; height: 10; radius: 5
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: "#ff4242" }
                    GradientStop { position: 1/6; color: "#ffff42" }
                    GradientStop { position: 2/6; color: "#42ff42" }
                    GradientStop { position: 3/6; color: "#42ffff" }
                    GradientStop { position: 4/6; color: "#4242ff" }
                    GradientStop { position: 5/6; color: "#ff42ff" }
                    GradientStop { position: 1; color: "#ff4242" }
                }
            }
        }
    }
}
