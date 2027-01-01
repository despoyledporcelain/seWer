import QtQuick
import SeWer

Field {
    id: field
    property bool showShortcut: false
    property real overlayAmount: 0
    property bool clearable: true
    property real iconSize: 16
    property real iconMargin: 12
    signal clearRequested()
    implicitWidth: 160
    readonly property bool showIcon: width >= 112
    leftPadding: showIcon ? iconMargin + iconSize + 9 : 10
    rightPadding: clearButton.visible ? clearButton.width + 9 : 12
    placeholderTextColor: Ui.settingsHint
    hoverEnabled: true
    property real focusAmount: activeFocus ? 1 : 0
    Behavior on focusAmount { NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic } }
    onVisibleChanged: if (!visible) focus = false
    ButtonMotion { id: searchFeedback; over: field.hovered; held: false }
    Glyph {
        progress: searchFeedback.motion
        pressure: searchFeedback.pressure
        visible: field.showIcon
        anchors.left: parent.left
        anchors.leftMargin: field.iconMargin
        anchors.verticalCenter: parent.verticalCenter
        width: field.iconSize
        height: width
        name: "search"
        ink: field.activeFocus || field.hovered ? Ui.bright : Ui.settingsHint
        Accessible.ignored: true
    }
    Action {
        id: clearButton
        objectName: field.objectName + "Clear"
        visible: field.clearable && !!field.text
        anchors.right: parent.right
        anchors.rightMargin: 4
        anchors.verticalCenter: parent.verticalCenter
        extent: Math.min(32, field.height - 6)
        rounding: extent / 2
        iconSize: 15
        symbol: "player/search-clear"
        flatStyle: true
        focusPolicy: Qt.TabFocus
        label: Ui.t("Очистить поиск", "Clear search")
        onClicked: {
            field.clearRequested()
            field.forceActiveFocus()
        }
    }
    TextMetrics {
        id: prompt
        font: field.font
        text: field.showShortcut ? field.placeholderText : ""
    }
    Rectangle {
        visible: field.showShortcut && !field.activeFocus && !field.text &&
                 field.width > field.leftPadding + prompt.advanceWidth + width + 24
        anchors.right: parent.right
        anchors.rightMargin: 10
        anchors.verticalCenter: parent.verticalCenter
        width: key.implicitWidth + 12
        height: key.implicitHeight + 5
        radius: 5
        color: Ui.alpha(Ui.glassLight, .07)
        border.color: Ui.glassEdge
        LabelText {
            id: key
            anchors.centerIn: parent
            size: 10
            color: Ui.settingsHint
            text: "Ctrl+F"
        }
    }
    background: Rectangle {
        radius: Math.min(height / 2, Ui.radius * .76)
        color: Ui.alpha(Ui.tint(Ui.neutralGlass ? "#111111" : "#10121c", Ui.glassLight, .045), field.overlayAmount)
        Rectangle {
            anchors.fill: parent
            anchors.margins: -4
            radius: parent.radius + 4
            z: -1
            color: Ui.alpha(Ui.neutralGlass ? "#101010" : "#0c0d14", .32 * field.overlayAmount)
            visible: field.overlayAmount > 0
        }
        border.color: Ui.alpha(Ui.glassLight, .14 + .36 * field.focusAmount + (field.hovered ? .06 : 0))
        Rectangle {
            anchors.fill: parent
            anchors.margins: 1
            radius: Math.max(0, parent.radius - 1)
            opacity: field.focusAmount
            gradient: Gradient {
                GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, .11) }
                GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, .045) }
            }
        }
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            width: parent.width * .58 * field.focusAmount
            height: 1.5; radius: 1
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "transparent" }
                GradientStop { position: .39; color: Ui.glassLight }
                GradientStop { position: .68; color: Ui.glassReflection }
                GradientStop { position: 1; color: "transparent" }
            }
            opacity: field.focusAmount
        }
    }
}
