pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    objectName: "playerPane"
    readonly property bool full: Ui.prefs.playerCoverMode === "full" && Ui.hasTrack
    readonly property Item coverTarget: full ? backgroundArt : cover
    property real arrival: 1
    property bool sharedFlight: false
    // Keep the entire entry reserved for Hero Clone, including its handoff.
    readonly property real artPhase: Ui.reduced || sharedFlight || departure > 0 ? 1 :
        Math.max(0, Math.min(1, (arrival - 0.06) / 0.86))
    readonly property real artPull: Math.pow(1 - artPhase, 3)
    readonly property real artLift: artPhase === 1 ? 0 : Math.pow(Math.sin(Math.PI * artPhase), 2)
    readonly property real artBounce: Math.pow(artLift, 2) * Math.sin(2 * Math.PI * artPhase)
    readonly property real artScale: 1 - 0.21 * artPull + 0.058 * artLift
    property real departure: 0
    // Move painted elements only. The flight target stays at its final geometry.
    function phase(start: real, end: real, exit: real): real {
        if (Ui.reduced) return 1
        const t = departure > 0 ? 1 - departure / exit : (arrival - start) / (end - start)
        return Math.max(0, Math.min(1, t))
    }
    function rise(t: real): real {
        return 18 * Math.pow(1 - t, 3) - 4 * Math.pow(Math.sin(Math.PI * t), 2)
    }
    readonly property real captionPhase: phase(0.36, 0.86, 0.19)
    readonly property real timelinePhase: phase(0.42, 0.92, 0.28)
    readonly property real transportPhase: phase(0.49, 1, 0.35)
    property real dockReveal: 1
    property real expandedWidth: width
    property real foldedWidth: width
    property real panelReveal: dockReveal
    function interpolate(open: real, closed: real): real {
        return closed + (open - closed) * panelReveal
    }
    readonly property real inset: Math.max(16, Ui.radius)
    readonly property real upper: full ? 0 : Ui.classic ? 1 : dockReveal
    radius: Ui.radius
    color: Ui.playerSurface
    Loader {
        anchors.fill: parent
        active: !root.full && !Ui.inlineText && !Ui.clearGlass && Ui.hasTrack && Ui.prefs.ambientGlow && Ui.prefs.accentMode !== "off"
        sourceComponent: Item {
            clip: true
            ThemeBackdrop {
                anchors.horizontalCenter: parent.horizontalCenter
                y: center.y + center.height / 2 - height / 2 + root.inset
                width: 192
                height: 192
                scale: cover.side * root.artScale / 96
                mode: "halo"
                startColor: "transparent"
                accent: Ui.accent
            }
        }
    }
    Art {
        id: backgroundArt
        anchors.fill: parent
        visible: root.full
        opacity: (Ui.clearGlass ? 0.22 : 1) * (1 - root.artPull)
        scale: 1 - 0.08 * root.artPull
        pixels: 900
        url: visible ? Player.track.coverUrl : ""
        radius: root.radius
    }
    Rectangle {
        anchors.fill: parent
        visible: root.full && !Ui.clearGlass
        radius: root.radius
        gradient: Gradient {
            GradientStop { position: 0; color: Ui.inlineText ? "#99000000" : "transparent" }
            GradientStop { position: 0.5; color: Ui.inlineText ? "#aa000000" : "#1a000000" }
            GradientStop { position: 1; color: "#ec08080d" }
        }
    }
    Item {
        id: stage
        anchors.fill: parent
        anchors.margins: root.inset

        // Measure the two resting captions independently. Neither glyph rounding
        // nor the visibility of a caption can change the cover's trajectory.
        readonly property real available: addFolder.visible ? addFolder.y - 10 : timeline.y - 10
        Caption {
            id: above
            objectName: "upperCaption"
            referenceWidth: root.expandedWidth
            amount: root.upper
            y: 5 * (1 - amount)
            transformOrigin: Item.Top
        }
        Caption {
            id: below
            objectName: "lowerCaption"
            referenceWidth: root.full ? root.width : root.foldedWidth
            amount: 1 - root.upper
            y: stage.available - height - 5 * (1 - amount)
            transformOrigin: Item.Bottom
        }
        Item {
            id: center
            width: parent.width
            y: (above.height + 10) * root.upper
            height: Math.max(0, stage.available - y - (below.height + 10) * (1 - root.upper))
            visible: !root.full || Ui.inlineText
            Loader {
                anchors.fill: parent
                active: Ui.inlineText
                sourceComponent: Component { LyricsPane { inlineMode: true } }
            }
            Item {
                id: cover
                property Item image
                readonly property real artRadius: folding ? Ui.radius * width / Math.max(1, takeoffSide) : Ui.radius
                property string arrivingKey: ""
                property string arrivingUrl: ""
                readonly property string artUrl: !visible ? "" :
                    arrivingKey && Player.pendingTrackKey === arrivingKey ? arrivingUrl : Player.track.coverUrl
                Component.onCompleted: {
                    Ui.playerSlot = cover
                    Ui.mount(cover, Player.pendingTrackKey || Player.currentKey, 900)
                }
                Component.onDestruction: if (image) image.destroy()
                objectName: "squareCover"
                visible: !root.full && !Ui.inlineText
                x: (parent.width - width) / 2
                y: (parent.height - height) / 2 + 38 * root.artPull - 10 * root.artLift
                rotation: -3 * root.artPull + 1.4 * root.artBounce
                opacity: 1 - root.artPull
                transform: Scale {
                    origin.x: cover.width / 2
                    origin.y: cover.height / 2
                    xScale: root.artScale + 0.042 * root.artBounce
                    yScale: root.artScale - 0.042 * root.artBounce
                }
                // Keep the painted texture stable during a fold, even at fractional DPI.
                readonly property real side: Math.min(parent.width, parent.height)
                readonly property bool folding: root.panelReveal > 0 && root.panelReveal < 1
                property real takeoffSide: 1
                onFoldingChanged: if (folding) takeoffSide = side
                width: folding ? Math.min(stage.height, root.foldedWidth - 2 * root.inset) : side
                height: width
                scale: width > 0 ? side / width : 1
                TapHandler {
                    enabled: Ui.hasTrack
                    onDoubleTapped: Ui.collapse()
                }
            }
        }
        component Caption: ColumnLayout {
            required property real amount
            required property real referenceWidth
            width: Math.max(1, referenceWidth - 2 * root.inset)
            x: (stage.width - width) / 2
            height: implicitHeight
            readonly property real fade: Math.min(1, Math.max(0, (amount - 0.42) / 0.58))
            opacity: fade * fade * (3 - 2 * fade) * root.captionPhase
            transform: Translate { y: root.departure > 0 ? -12 * (1 - root.captionPhase) : root.rise(root.captionPhase) }
            visible: opacity > 0
            enabled: amount > 0.8
            // Leave a gap even when only part of the caption fits.
            readonly property real space: (height + 10) * amount - 5 * (1 - amount)
            scale: Math.max(0, Math.min(1, (space - 4) / Math.max(1, height), stage.width / width))
            id: caption
            spacing: 2
            LabelText {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                text: Ui.title
                color: Ui.bright
                size: Math.max(22, Math.min(42, caption.referenceWidth * 0.044))
                MouseArea {
                    anchors.fill: parent
                    onClicked: mouse => {
                        if (mouse.modifiers & Qt.ShiftModifier) Ui.editRequested("track", -1, Ui.title)
                        else { Ui.panelName = "tracks"; Qt.callLater(Ui.locateRequested) }
                    }
                }
            }
            LabelText {
                Layout.fillWidth: true
                horizontalAlignment: Text.AlignHCenter
                visible: !!text
                text: Ui.artist
                color: artistLink.containsMouse ? Ui.accent : Ui.alpha(Ui.bright, 0.74)
                size: Math.max(14, Math.min(20, caption.referenceWidth * 0.029))
                MouseArea {
                    id: artistLink
                    enabled: Player.online && !Player.track.path && !!Player.track.id
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    anchors.fill: parent
                    onClicked: Ui.openArtist(-1)
                }
            }
        }
        Action {
            id: addFolder
            anchors.horizontalCenter: parent.horizontalCenter
            y: timeline.y - height - 10
            visible: !Ui.hasTrack && !Player.library.count && !Player.scanning
            text: Ui.addFolder
            primary: true
            symbol: "topbar/source-folder"
            onClicked: Ui.folderRequested()
        }
        Timeline {
            id: timeline
            opacity: root.timelinePhase
            transform: Translate { y: root.rise(root.timelinePhase) }
            width: parent.width
            y: transport.y - height - 10
            extraHeight: Ui.collapsed || Ui.hasPanels ? 14 * (1 - root.panelReveal) : 14
        }
        Transport {
            id: transport
            opacity: root.transportPhase
            transform: Translate { y: root.rise(root.transportPhase) }
            width: parent.width
            height: root.interpolate(heightAt(root.expandedWidth - 2 * root.inset),
                                     heightAt(root.foldedWidth - 2 * root.inset))
            anchors.bottom: parent.bottom
        }
    }
}
