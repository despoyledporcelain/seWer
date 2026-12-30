pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: root
    objectName: "playerPane"
    readonly property bool full: Ui.prefs.playerCoverMode === "full" && Ui.hasTrack
    readonly property bool visualizing: Ui.visual.cover && Ui.hasTrack && !Ui.inlineText && !sleeve
    property real visualization: visualizing ? 1 : 0
    Behavior on visualization {
        NumberAnimation { duration: Ui.reduced ? 0 : 390; easing.type: Easing.InOutCubic }
    }
    property real lyricMix: Ui.inlineText ? 1 : 0
    Behavior on lyricMix {
        NumberAnimation { duration: Ui.reduced ? 0 : 440; easing.type: Easing.InOutCubic }
    }
    readonly property Item coverTarget: full ? backgroundArt : cover
    readonly property Item sleeve: Ui.lyricsStage?.artTarget ?? null
    readonly property Item coverHome: full ? fullArtStack : squareHome
    property real arrival: 1
    property bool sharedFlight: false
    // Both layouts keep their current texture until the next one has decoded.
    property string shownUrl: ""
    property string shownKey: ""
    property string sleeveKey: ""
    property var recentKeys: []
    property int direction: 1
    property bool initialized: false
    readonly property string trackKey: Player.currentKey
    readonly property string requestedUrl: Player.track.coverUrl || ""
    readonly property bool canSwap: initialized && visible && !Player.background && !sleeve && !visualizing && Ui.page === "player" &&
        !Ui.reduced && !Ui.inlineText && !Ui.transfer && arrival === 1 && departure === 0
    property real mix: 1
    TrackMotion { id: artworkMotion; phase: root.mix }
    // Let the captions finish even when remote artwork is still downloading.
    property real textMix: 1
    TrackMotion { id: words; phase: root.textMix }
    property string title: ""
    property string artist: ""
    property string oldTitle: ""
    property string oldArtist: ""
    function syncCaption(animate: bool) {
        if (animate && textMix >= .36) {
            oldTitle = title
            oldArtist = artist
        }
        title = Ui.title
        artist = Ui.artist
        if (animate) textSlide.restart()
    }
    NumberAnimation {
        id: textSlide
        target: root; property: "textMix"
        from: 0; to: 1; duration: words.duration
    }
    Connections {
        target: Ui
        function onTitleChanged() { if (root.initialized) Qt.callLater(root.changeArt) }
        function onArtistChanged() { if (root.initialized) Qt.callLater(root.changeArt) }
    }

    function settleArt() {
        slide.stop()
        deadline.stop()
        shownUrl = requestedUrl
        shownKey = trackKey
        sleeveKey = trackKey
        incoming.active = false
        mix = 1
    }
    function changeArt() {
        if (!initialized) return
        if (!canSwap || !shownKey || !trackKey) {
            resetTrack()
            return
        }
        if (shownKey === trackKey) {
            syncCaption(false)
            if ((incoming.active ? incoming.nextUrl : shownUrl) === requestedUrl) return
        }
        if (incoming.active && mix >= .36) {
            shownUrl = incoming.nextUrl
            sleeveKey = shownKey
        }
        slide.stop()
        deadline.stop()
        incoming.active = false
        if (trackKey !== shownKey) {
            direction = trackKey === recentKeys[recentKeys.length - 1] ? -1 : 1
            if (direction === -1) recentKeys.pop()
            else {
                recentKeys.push(shownKey)
                if (recentKeys.length > 32) recentKeys.shift()
            }
            shownKey = trackKey
            syncCaption(true)
        }
        mix = 0
        incoming.nextUrl = requestedUrl
        deadline.start()
        incoming.active = true
    }
    Component.onCompleted: {
        resetTrack()
        initialized = true
    }
    onTrackKeyChanged: if (initialized) Qt.callLater(changeArt)
    onRequestedUrlChanged: if (initialized) Qt.callLater(changeArt)
    function resetTrack() {
        settleArt()
        textSlide.stop()
        textMix = 1
        syncCaption(false)
    }
    onCanSwapChanged: if (initialized && !canSwap) resetTrack()
    onFullChanged: if (initialized) resetTrack()
    Timer { id: deadline; interval: 4000; onTriggered: root.settleArt() }
    NumberAnimation {
        id: slide
        target: root; property: "mix"
        from: 0; to: 1; duration: artworkMotion.duration
        onFinished: root.settleArt()
    }
    // Keep the entire entry reserved for Hero Clone, including its handoff.
    readonly property real artPhase: Ui.reduced || sharedFlight || departure > 0 ? 1 :
        Math.max(0, Math.min(1, (arrival - 0.06) / 0.86))
    readonly property real artPull: Math.pow(1 - artPhase, 3)
    readonly property real artLift: artPhase === 1 ? 0 : Math.pow(Math.sin(Math.PI * artPhase), 2)
    readonly property real artBounce: Math.pow(artLift, 2) * Math.sin(2 * Math.PI * artPhase)
    readonly property real artScale: 1 - 0.105 * artPull + 0.018 * artLift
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
    readonly property real captionPhase: phase(0.18, 0.66, 0.19)
    readonly property real timelinePhase: phase(0.30, 0.78, 0.28)
    readonly property real transportPhase: phase(0.39, 0.92, 0.35)
    property real dockReveal: 1
    property real expandedWidth: width
    property real foldedWidth: width
    property real panelReveal: dockReveal
    function interpolate(open: real, closed: real): real {
        return closed + (open - closed) * panelReveal
    }
    readonly property real inset: Math.max(16, Ui.radius)
    readonly property real upper: full ? 0 : Ui.classic ? 1 : dockReveal
    readonly property real radius: Ui.radius
    Item {
        id: fullArtStack
        anchors.fill: parent
        visible: root.full
        opacity: root.visualization === 1 ? 0 : Ui.coverOpacity * (Ui.clearGlass ? 0.22 : 1)
        layer.enabled: visible && incoming.active && opacity < 1
        Art {
            id: backgroundArt
            parent: root.full && root.sleeve ? root.sleeve : fullArtStack
            anchors.fill: parent
            imageOpacity: 1
            opacity: 1 - root.artPull
            scale: 1 - 0.08 * root.artPull
            pixels: 900
            url: visible ? root.shownUrl : ""
            sleeveKey: visible ? root.sleeveKey : ""
            radius: root.full && root.sleeve ? root.sleeve.corner : root.radius
        }
    }
    Loader {
        id: incoming
        property string nextUrl: ""
        active: false
        parent: root.full ? fullArtStack : cover
        anchors.fill: parent
        opacity: root.full ? artworkMotion.ease(root.mix) : artworkMotion.artIn
        scale: root.full ? 1 : artworkMotion.enterScale
        transform: Translate {
            x: root.full ? 0 : cover.slideDistance * artworkMotion.enter
        }
        function reveal() {
            if (!active || !item || (nextUrl && !item.ready && !item.failed) || slide.running) return
            deadline.stop()
            slide.start()
        }
        onLoaded: reveal()
        sourceComponent: Art {
            imageOpacity: 1
            pixels: 900
            url: incoming.nextUrl
            sleeveKey: root.shownKey
            onFailedChanged: if (failed) incoming.reveal()
            radius: root.full ? root.radius : cover.artRadius
            onReadyChanged: if (ready) incoming.reveal()
        }
    }
    Loader {
        id: visual
        objectName: "coverVisualizer"
        Component.onCompleted: Ui.visual.sourceItem = visual
        parent: root.full ? root : center
        x: root.full ? 0 : cover.x + (cover.width - width) / 2
        y: root.full ? 0 : cover.y + (cover.height - height) / 2
        width: root.full ? root.width : squareHome.width
        height: root.full ? root.height : width
        active: root.visualization > 0 && Ui.visual.reveal < 1 && !root.sleeve
        enabled: root.visualizing
        opacity: root.visualization * (1 - root.artPull) * (1 - root.lyricMix)
        scale: root.full || Ui.reduced ? 1 : .94 + .06 * root.visualization
        z: root.full ? .5 : 1
        sourceComponent: VisualSurface {
            glass: Ui.acrylic && Window.window?.materialId === 3 ? Ui.prefs.acrylicTransparency / 100 :
                   Ui.visual.backdrop
            corner: root.radius
            edgeFade: root.full ? 0 : width * Ui.visual.feather
            lift: root.full ? Math.min(height * .2, Math.max(0, height / 2 - root.inset - below.y / 2)) : 0
            TapHandler { onDoubleTapped: Ui.visual.fullScreen = true }
        }
    }
    Rectangle {
        z: 1
        anchors.fill: parent
        visible: root.full && (!Ui.clearGlass || root.visualization > 0)
        radius: root.radius
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.rgba(0,0,0,0.6 * root.lyricMix) }
            GradientStop { position: 0.5; color: Qt.rgba(0,0,0,0.1 + 0.57 * root.lyricMix) }
            GradientStop { position: 1; color: Ui.monochrome ? "#ec080808" : "#ec08080d" }
        }
    }
    // Keep the glass above full-bleed artwork and below the captions and controls.
    GlassSurface {
        objectName: "playerGlass"
        anchors.fill: parent
        z: 1
        inset: true
        corner: root.radius
        // Keep the rim when both HyperGlass sliders are at zero.
        bodyOpacity: Ui.panelBodyOpacity
    }
    VisualPicker {
        id: visualPicker
        z: 2
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.margins: 10
        visible: Ui.hasTrack
        opacity: root.captionPhase
        enabled: opacity > .8
    }
    Item {
        id: stage
        z: 1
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
        Loader {
            anchors.fill: parent
            anchors.margins: 1 - root.inset
            z: -1
            active: Ui.coverTheme && Ui.prefs.ambientGlow && !root.full && !!root.shownUrl &&
                    !cover.flying && root.visualization < 1 && root.lyricMix < 1 && Ui.prefs.theme.bgGlow > 0
            clip: true
            opacity: (1 - root.visualization) * (1 - root.lyricMix) * (1 - root.artPull) *
                     Math.min(1, Ui.prefs.theme.bgGlow / 100) * Ui.coverOpacity
            sourceComponent: Item {
                ThemeBackdrop {
                    width: 192; height: width
                    x: (parent.width - width) / 2
                    y: root.inset - 1 + center.y + (center.height - height) / 2
                    scale: squareHome.width / 120
                    mode: "sleeve"
                    startColor: "transparent"
                    accent: Ui.coverPalette.main
                    endColor: Ui.coverPalette.edge
                }
            }
        }
        Item {
            id: center
            width: parent.width
            y: (above.height + 10) * root.upper
            height: Math.max(0, stage.available - y - (below.height + 10) * (1 - root.upper))
            visible: !root.full || root.lyricMix > 0
            Loader {
                anchors.fill: parent
                active: Ui.inlineText || root.lyricMix > 0
                enabled: Ui.inlineText
                z: 1
                opacity: root.lyricMix
                scale: 0.94 + 0.06 * root.lyricMix
                transform: Translate { y: 22 * (1 - root.lyricMix) }
                sourceComponent: Component { LyricsPane { inlineMode: true } }
            }
            Item {
                id: squareHome
                anchors.centerIn: parent
                width: Math.min(parent.width, parent.height)
                height: width
            }
            Item {
                id: cover
                readonly property bool flying: !!root.sleeve && !root.full
                parent: flying ? root.sleeve : center
                layer.enabled: visible && incoming.active && Ui.coverOpacity < 1
                property Item image
                readonly property real corner: Ui.radius
                readonly property real artRadius: flying ? root.sleeve.corner : folding ? foldRadius : corner
                property string arrivingKey: ""
                property string arrivingUrl: ""
                readonly property string trackKey: visible ? (arrivingKey && Player.pendingTrackKey === arrivingKey
                    ? arrivingKey : root.sleeveKey) : ""
                readonly property string artUrl: !visible ? "" :
                    arrivingKey && Player.pendingTrackKey === arrivingKey ? arrivingUrl : root.shownUrl
                // At the narrowest size only the margin released by scaling is available.
                readonly property real slideDistance: root.direction * Math.min(width * artworkMotion.distance,
                    width * .08 + (layer.enabled ? 0 : Math.max(0, (stage.width - side) / 2)))
                readonly property real exitOpacity: incoming.active ? artworkMotion.artOut : 1
                readonly property real exitScale: incoming.active ? artworkMotion.leaveScale : 1
                readonly property real exitOffset: incoming.active ? slideDistance * artworkMotion.leave : 0
                Component.onCompleted: {
                    Ui.playerSlot = cover
                    Ui.mount(cover, Player.pendingTrackKey || Player.currentKey, 900)
                }
                Component.onDestruction: if (image) image.destroy()
                objectName: "squareCover"
                visible: !root.full && (flying || root.lyricMix < 1)
                x: (parent.width - width) / 2
                y: (parent.height - height) / 2 + 22 * root.artPull - 4 * root.artLift
                rotation: -1.6 * root.artPull + 0.7 * root.artBounce
                opacity: flying ? Ui.coverOpacity + (1 - Ui.coverOpacity) * root.sleeve.travel :
                    (1 - root.visualization) * (1 - root.lyricMix) * (1 - root.artPull) *
                    (Ui.hasTrack ? Ui.coverOpacity : 1)
                transform: Scale {
                    origin.x: cover.width / 2
                    origin.y: cover.height / 2
                    xScale: root.artScale + 0.024 * root.artBounce
                    yScale: root.artScale - 0.024 * root.artBounce
                }
                // Keep the painted texture stable during a fold, even at fractional DPI.
                readonly property real side: flying ? parent.width : Math.max(0, squareHome.width)
                readonly property bool folding: !flying && root.panelReveal > 0 && root.panelReveal < 1
                property real foldRadius: 0
                onFoldingChanged: if (folding) foldRadius = corner * Math.min(stage.height,
                    root.foldedWidth - 2 * root.inset) / Math.max(1, side)
                width: folding ? Math.min(stage.height, root.foldedWidth - 2 * root.inset) : side
                height: width
                scale: flying ? 1 : (width > 0 ? side / width : 1) * (1 - 0.09 * root.lyricMix)
                Rectangle {
                    anchors.fill: parent
                    visible: !Ui.hasTrack
                    color: "black"
                    radius: cover.artRadius
                }
                Rectangle {
                    anchors.fill: parent
                    visible: Ui.hasTrack && !cover.flying && !Ui.transfer && !incoming.active
                    radius: cover.artRadius
                    color: "transparent"
                    border.color: Ui.alpha(Ui.glassLight, .15)
                    z: 2
                }
                Image {
                    anchors.fill: parent
                    visible: !Ui.hasTrack
                    source: visible ? Ui.appIcon : ""
                    sourceSize: Qt.size(900, 900)
                    mipmap: true
                    Accessible.ignored: true
                }
                TapHandler {
                    enabled: Ui.hasTrack && !root.visualizing
                    onDoubleTapped: Ui.collapse()
                }
            }
        }
        component Caption: Item {
            id: caption
            required property real amount
            required property real referenceWidth
            width: Math.max(1, referenceWidth - 2 * root.inset)
            x: (stage.width - width) / 2
            // Reserve both lines at their nominal size, even when the title
            // shrinks to fit or the track has no artist.
            FontMetrics { id: titleMetrics; font: titleText.font }
            FontMetrics { id: artistMetrics; font: artistText.font }
            height: Math.ceil(titleMetrics.height) + 2 + Math.ceil(artistMetrics.height)
            readonly property real fade: Math.min(1, Math.max(0, (amount - 0.42) / 0.58))
            opacity: fade * fade * (3 - 2 * fade) * root.captionPhase
            transform: Translate { y: root.departure > 0 ? -12 * (1 - root.captionPhase) : root.rise(root.captionPhase) }
            visible: opacity > 0
            enabled: amount > 0.8
            // Leave a gap even when only part of the caption fits.
            readonly property real space: (height + 10) * amount - 5 * (1 - amount)
            scale: Math.max(0, Math.min(1, (space - 4) / Math.max(1, height), stage.width / width))
            readonly property real titleShift: root.direction * words.titleShift * Ui.scale
            readonly property real artistShift: root.direction * words.artistShift * Ui.scale
            LabelText {
                anchors.fill: titleText
                visible: opacity > 0
                opacity: words.titleOut
                transform: Translate { y: caption.titleShift * words.leave }
                text: root.oldTitle
                font: titleText.font
                color: titleText.color
                maximumLineCount: 1
                horizontalAlignment: Text.AlignHCenter
                fontSizeMode: Text.HorizontalFit
                minimumPixelSize: titleText.minimumPixelSize
                Accessible.ignored: true
            }
            LabelText {
                anchors.fill: artistText
                visible: opacity > 0
                opacity: words.artistOut
                transform: Translate { y: caption.artistShift * words.leave }
                text: root.oldArtist
                font: artistText.font
                color: artistText.color
                maximumLineCount: 1
                horizontalAlignment: Text.AlignHCenter
                Accessible.ignored: true
            }
            LabelText {
                id: titleText
                objectName: "playerTitle"
                anchors.horizontalCenter: parent.horizontalCenter
                readonly property real clearance: caption === above && visualPicker.visible
                    ? Math.max(0, root.width - visualPicker.x + 6 - root.inset) : 0
                width: Math.max(1, parent.width - 2 * clearance)
                height: Math.ceil(titleMetrics.height)
                maximumLineCount: 1
                horizontalAlignment: Text.AlignHCenter
                text: root.title
                opacity: words.titleIn
                transform: Translate { y: caption.titleShift * words.enter }
                color: Ui.tint(Ui.ink, Ui.glassLight, .14)
                font.weight: Font.ExtraBold
                font.letterSpacing: -0.35 * Ui.scale
                size: Math.max(22, Math.min(38, caption.referenceWidth * 0.053))
                fontSizeMode: Text.HorizontalFit
                minimumPixelSize: Math.round(19 * Ui.scale)
                MouseArea {
                    anchors.fill: parent
                    enabled: Ui.hasTrack
                    cursorShape: Qt.PointingHandCursor
                    onClicked: mouse => {
                        if (mouse.modifiers & Qt.ShiftModifier) Ui.editRequested("track", -1, Ui.title)
                        else Ui.locateTrack()
                    }
                }
            }
            LabelText {
                id: artistText
                anchors.bottom: parent.bottom
                width: parent.width
                height: Math.ceil(artistMetrics.height)
                maximumLineCount: 1
                horizontalAlignment: Text.AlignHCenter
                visible: !!text
                text: root.artist
                opacity: words.artistIn
                transform: Translate { y: caption.artistShift * words.enter }
                color: artistLink.containsMouse ? Ui.ink : Ui.tint(Ui.glassLight, Ui.ink, Ui.clearGlass ? .56 : .14)
                font.weight: Font.DemiBold
                size: Math.max(14, Math.min(20, caption.referenceWidth * 0.029))
                MouseArea {
                    id: artistLink
                    enabled: !!artistText.text && Player.online && !Player.track.path && !!Player.track.id
                    hoverEnabled: true
                    cursorShape: Qt.PointingHandCursor
                    anchors.fill: parent
                    onClicked: Ui.openArtist(-1, false)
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
