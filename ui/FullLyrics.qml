pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: stage
    required property Item player
    readonly property Item pane: Ui.lyricPane
    property bool finding: false
    readonly property string trackKey: Player.currentKey
    onTrackKeyChanged: finding = false
    function findText() {
        if (finding) (finder.item as LyricFind)?.selectQuery()
        else if (Player.lines.length && !pane?.editing) finding = true
    }
    Connections {
        target: Ui
        function onFullTextChanged() { if (!Ui.fullText) stage.finding = false }
    }
    readonly property Item artTarget: artSurface
    readonly property Item wordTarget: words
    readonly property Item artwork: player?.coverTarget ?? null
    readonly property real travel: ramp(0, 1)
    readonly property real lift: 4 * travel * (1 - travel)
    function home(item: Item): rect {
        if (!item) return Qt.rect(width / 2, height / 2, 0, 0)
        // Re-evaluate the ancestor transforms during a window resize or dock slide.
        const tick = opening
        return item.mapToItem(stage, Qt.rect(0, 0, item.width, item.height))
    }
    readonly property rect artStart: home(player?.coverHome ?? null)
    readonly property bool crossing: artStart.x > width * 0.4
    clip: true
    readonly property real gutter: Math.round(Math.min(width * 0.052, 90))
    readonly property real gap: Math.round(Math.min(width * 0.052, 90))
    readonly property bool compact: height < 620
    readonly property real topSpace: compact ? 54 : 70
    readonly property real bottomSpace: compact ? 16 : 30
    readonly property real available: Math.max(1, height - topSpace - bottomSpace)
    readonly property real span: Math.min(1540, width - gutter * 2)
    readonly property real leftInset: (width - span) / 2
    readonly property real deckWidth: Math.floor(Math.min(520, span * 0.38, Math.max(150, available - (compact ? 174 : 208))))
    property color wash: Player.hasColor ? Player.coverColor : Ui.accent
    Behavior on wash { ColorAnimation { duration: Ui.reduced ? 0 : 680 } }
    Rectangle {
        anchors.fill: parent
        opacity: stage.ramp(0, 0.54)
        radius: Ui.radius
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Ui.tint("#111016", stage.wash, 0.22) }
            GradientStop { position: 0.62; color: Ui.tint("#101015", stage.wash, 0.09) }
            GradientStop { position: 1; color: Ui.tint("#0c0c11", stage.wash, 0.055) }
        }
    }

    required property real opening
    function ramp(start: real, end: real): real {
        const x = Math.max(0, Math.min(1, (opening - start) / (end - start)))
        return x * x * (3 - 2 * x)
    }
    readonly property real settle: ramp(0.04, 0.76)
    readonly property real details: ramp(0.32, 0.87)
    MouseArea { anchors.fill: parent }

    // Sample the rendered sleeve once at very low resolution. Bilinear
    // filtering spreads the album palette without decoding another image.
    ShaderEffectSource {
        anchors.fill: parent
        readonly property bool hardware: GraphicsInfo.api !== GraphicsInfo.Software &&
                                         GraphicsInfo.api !== GraphicsInfo.Unknown
        sourceItem: hardware && stage.travel === 1 ? stage.artwork : null
        textureSize: Qt.size(7, 7)
        smooth: true
        scale: 1.52 - 0.28 * stage.settle
        property real strength: sourceItem ? 0.16 : 0
        Behavior on strength { NumberAnimation { duration: Ui.reduced ? 0 : 460 } }
        opacity: strength * stage.ramp(0, 0.68)
    }
    // Let the light travel with the sleeve without resizing a painted texture.
    ThemeBackdrop {
        width: 256
        height: width
        x: deck.x + sleeve.x + sleeve.width / 2 - width / 2
        y: deck.y + sleeve.y + sleeve.height / 2 - height / 2
        scale: stage.deckWidth * (2.65 + 0.45 * stage.settle) / width
        mode: "halo"
        startColor: "transparent"
        accent: stage.wash
        opacity: 0.88 * stage.ramp(0, 0.7)
    }
    ThemeBackdrop {
        width: 192
        height: width
        scale: stage.width / width
        x: stage.width * 0.82 - width / 2
        y: stage.height - height / 2
        mode: "halo"
        startColor: "transparent"
        accent: Ui.endAccent
        opacity: 0.19 * stage.details
    }

    Item {
        id: deck
        x: stage.leftInset
        width: stage.deckWidth
        height: controls.y + controls.height
        y: Math.round(stage.topSpace + Math.max(0, stage.available - height) * 0.35)
        z: stage.crossing ? 2 : 1
        Item {
            id: sleeve
            readonly property real travel: stage.travel
            width: stage.artStart.width * (1 - travel) + deck.width * travel
            height: stage.artStart.height * (1 - travel) + deck.width * travel
            x: (stage.artStart.x - deck.x) * (1 - travel)
            y: (stage.artStart.y - deck.y) * (1 - travel) -
                Math.min(stage.crossing ? 72 : 32, Math.max(0, stage.artStart.y * 0.55)) * stage.lift
            scale: 1 - (stage.crossing ? 0.11 : 0.025) * stage.lift
            rotation: 2.6 * stage.lift * Math.tanh((stage.artStart.x - deck.x) / 140)
            opacity: Ui.inlineText && !stage.player?.full ? stage.ramp(0, 0.55) : 1
            clip: !!stage.player?.full && travel < 1
            // Cover is a QQuickPaintedItem. Resize the projection, not its
            // paint device, and crop rectangular covers without stretching.
            Item {
                id: artSurface
                anchors.centerIn: parent
                width: Math.max(1, deck.width, stage.artStart.width, stage.artStart.height)
                height: width
                scale: Math.max(sleeve.width, sleeve.height) / width
                readonly property real travel: sleeve.travel
                readonly property real corner: width * Math.min(0.065, 26 / Math.max(1, deck.width))
            }
        }
        Column {
            id: description
            width: parent.width
            y: deck.width + (stage.compact ? 14 : 22)
            spacing: 3
            opacity: stage.details
            transform: Translate { y: 16 * (1 - stage.details) }
            LabelText {
                width: parent.width
                text: Ui.title
                maximumLineCount: stage.available - deck.width >= (stage.compact ? 184 : 224) ? 2 : 1
                wrapMode: Text.Wrap
                color: "white"
                font.weight: Font.Bold
                size: Math.max(17, Math.min(26, width * 0.074))
            }
            LabelText {
                width: parent.width
                text: Ui.artist
                size: stage.compact ? 13 : 15
                color: "#ccffffff"
            }
        }
        Timeline {
            id: trackTime
            y: description.y + description.height + (stage.compact ? 10 : 16)
            width: parent.width
            height: bars ? 47 : 36
            opacity: stage.ramp(0.44, 0.9)
        }
        Row {
            id: controls
            anchors.horizontalCenter: parent.horizontalCenter
            y: trackTime.y + trackTime.height + (stage.compact ? 7 : 12)
            spacing: stage.compact ? 10 : 16
            opacity: stage.ramp(0.48, 0.96)
            scale: 0.91 + 0.09 * opacity
            enabled: !Player.room.guest
            Action {
                anchors.verticalCenter: parent.verticalCenter
                symbol: "player/previous"; label: Ui.previous
                extent: 42; iconSize: 24; flatStyle: true
                onClicked: Player.previous()
            }
            Action {
                symbol: Player.playing ? "pause" : "play"
                label: Ui.play
                extent: stage.compact ? 46 : 54
                iconSize: 24
                rounding: width / 2
                surface: "#f7f7fa"
                paint: "#141419"
                scale: Ui.reduced ? 1 : down ? 0.92 : hovered ? 1.06 : 1
                Behavior on scale { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                onClicked: Player.toggle()
            }
            Action {
                anchors.verticalCenter: parent.verticalCenter
                symbol: "player/next"; label: Ui.next
                extent: 42; iconSize: 24; flatStyle: true
                onClicked: Player.next()
            }
        }
    }

    Item {
        id: words
        readonly property int foundRow: (finder.item as LyricFind)?.row ?? -1
        // Lay out the lyrics once at the final width. Only the reveal clock
        // changes while the sleeve moves.
        x: deck.x + deck.width + stage.gap
        y: stage.topSpace
        width: Math.max(1, stage.leftInset + stage.span - x)
        height: stage.available
        opacity: stage.ramp(0.1, 0.25)
        readonly property real reveal: stage.ramp(0.14, 0.98)
        readonly property real cueY: Math.round(Math.min(height * 0.16,
            Math.max(height * 0.09, deck.y - y)))
        z: 1
        enabled: stage.opening === 1
    }
    RowLayout {
        z: 3
        x: stage.leftInset
        width: stage.span
        height: stage.topSpace
        spacing: 4
        opacity: stage.ramp(0.23, 0.69)
        transform: Translate { y: -8 * (1 - stage.details) }
        Action {
            symbol: "lyrics/fullscreen-back"
            text: Ui.t("К плееру", "Back to player")
            iconSize: 16; extent: 32; flatStyle: true
            onClicked: Ui.fullText = false
        }
        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true
            DragHandler {
                target: null
                onActiveChanged: if (active) stage.Window.window?.startSystemMove()
            }
        }
        Loader {
            id: finder
            active: stage.finding
            visible: active
            Layout.preferredWidth: Math.min(stage.span - 172, 520 * Ui.scale)
            sourceComponent: LyricFind { onDismissed: stage.finding = false }
            onLoaded: (item as LyricFind)?.selectQuery()
        }
        Repeater {
            model: stage.finding ? [] : Player.lyricSources
            delegate: Action {
                required property var modelData
                text: modelData.id === "lrclib" ? "LRCLIB" :
                      modelData.state === "aligning" ? Ui.t("Genius · синхронизация…", "Genius · syncing…") :
                      modelData.state.startsWith("sync_") ? "Genius · " + Ui.syncError(modelData.state) + " ↻" :
                      modelData.partial ? Ui.t("Genius · частично", "Genius · partial") :
                      modelData.synced ? "Genius ✓" : "Genius"
                selected: modelData.active
                enabled: modelData.available
                flatStyle: true
                surface: selected ? "#18ffffff" : "transparent"
                paint: selected ? "white" : Ui.muted
                extent: 30; rounding: 15; textSize: 11
                onClicked: Player.pickLyrics(modelData.id)
            }
        }
        Action {
            objectName: "lyricFindOpen"
            visible: !stage.finding
            enabled: Player.lines.length > 0
            symbol: "topbar/search"
            label: Ui.t("Найти в тексте", "Find in lyrics") + "  Ctrl+F"
            flatStyle: true; extent: 32; iconSize: 16
            onClicked: stage.findText()
        }
        Action {
            visible: !stage.finding
            symbol: "edit"; label: Ui.t("Изменить запрос", "Edit search")
            enabled: Ui.hasTrack
            selected: Player.lyricsQuery.manual
            flatStyle: true; extent: 32; iconSize: 15
            onClicked: stage.pane?.editSearch()
        }
        Action {
            visible: !stage.finding
            symbol: "lyrics/refresh"; label: Ui.t("Обновить", "Refresh")
            flatStyle: true; extent: 32; iconSize: 17
            onClicked: Player.requestLyrics(true, true)
        }
    }
}
