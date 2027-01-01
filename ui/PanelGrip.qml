import QtQuick
import SeWer

FocusScope {
    id: grip
    property DockMotion motion
    objectName: room ? "roomGrip" : belowPlayer ? "stripGrip" : "libraryGrip"
    signal tapped()
    signal dragStarted()
    property bool allowBottom: !room
    property bool room: false
    property bool belowPlayer: false
    property bool starAway: false
    property string dragHint: ""
    property real bassPulse: 0
    implicitHeight: 22
    implicitWidth: 42
    activeFocusOnTab: true
    visible: !Ui.classic
    Accessible.role: Accessible.Grip
    Accessible.name: room ? Ui.t("Переместить комнату", "Move room") : Ui.t("Переместить список", "Move library")
    function moveTo(side: string) {
        if (motion) motion.dockRequested(side)
        else Ui.dock(side)
    }
    Keys.onLeftPressed: moveTo(room ? "right" : "left")
    Keys.onRightPressed: moveTo(room ? "left" : "right")
    Keys.onDownPressed: if (allowBottom) Ui.dock("bottom")
    Keys.onUpPressed: if (belowPlayer) Ui.dock(Ui.prefs.playerLibrarySide)
    Item {
        anchors.centerIn: parent
        width: Math.min(32, parent.width)
        height: Math.min(28, parent.height)
        HoverHandler {
            id: starHover
            onHoveredChanged: if (hovered && !grip.starAway && !Ui.reduced && !drag.active) {
                spin.stop()
                spin.from = star.rotation % 360
                spin.to = star.restAngle + 360
                spin.start()
            }
        }
    }
    ActionHint {
        anchorItem: grip
        caption: grip.dragHint
        requested: starHover.hovered && !grip.starAway && !drag.active
    }
    BrandStar {
        id: star
        visible: !grip.starAway
        readonly property real restAngle: grip.room || grip.belowPlayer ? 0 : 22.5
        rotation: restAngle
        anchors.centerIn: parent
        opacity: starHover.hovered || grip.activeFocus || drag.active ? 1 : 0.68 + 0.32 * grip.bassPulse
        scale: Ui.reduced ? 0.39 : drag.active ? 0.34 : starHover.hovered ? 0.46 : 0.39
        transform: Scale {
            origin.x: star.width / 2
            origin.y: star.height / 2
            xScale: 1 + 0.24 * grip.bassPulse
            yScale: xScale
        }
        NumberAnimation on rotation {
            id: spin
            running: false
            duration: Ui.reduced ? 0 : 680
            easing.type: Easing.InOutCubic
            onFinished: star.rotation = star.restAngle
        }
        Behavior on opacity {
            enabled: grip.bassPulse === 0
            NumberAnimation { duration: Ui.reduced ? 0 : 160 }
        }
        Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.OutBack } }
    }
    HoverHandler { id: hover; cursorShape: drag.active ? Qt.ClosedHandCursor : Qt.OpenHandCursor }
    TapHandler { onTapped: { grip.forceActiveFocus(); grip.tapped() } }
    DragHandler {
        id: drag
        target: null
        property string proposed: ""
        onActiveChanged: {
            if (active) {
                proposed = ""
                grip.dragStarted()
                if (grip.motion) grip.motion.start(grip.room, grip.motion.width - grip.width)
            } else {
                if (grip.motion) grip.motion.finish(proposed)
                else if (proposed) Ui.dock(proposed)
                proposed = ""
            }
        }
        onCanceled: {
            proposed = ""
            if (grip.motion) grip.motion.finish("")
        }
        onTranslationChanged: {
            if (!active) return
            const dx = activeTranslation.x, dy = activeTranslation.y
            const vertical = grip.allowBottom && dy > Math.abs(dx) * 1.25
            if (grip.motion) {
                proposed = grip.motion.pull(vertical ? 0 : dx, dy)
                if (vertical && dy > 58) proposed = "bottom"
                return
            }
            if (Math.abs(dy) > Math.abs(dx) && !grip.room && dy > 58) proposed = "bottom"
            else if (grip.belowPlayer && dy < -46) proposed = Ui.prefs.playerLibrarySide
            else if (Math.abs(dx) > 68) proposed = (dx < 0) !== grip.room ? "left" : "right"
            else proposed = ""
        }
    }
    Rectangle {
        visible: drag.active && !!drag.proposed && (!grip.motion || drag.proposed === "bottom")
        anchors.centerIn: parent
        width: 42
        height: 26
        color: Ui.popup
        radius: 10
        Glyph {
            anchors.centerIn: parent
            width: 18; height: 18
            ink: Ui.bright
            name: "party/back"
            rotation: drag.proposed === "bottom" ? -90 : (drag.proposed === "left") !== grip.room ? 0 : 180
        }
    }
}
