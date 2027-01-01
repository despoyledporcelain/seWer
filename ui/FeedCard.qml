import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: card
    required property int index
    required property var song
    required property string actor
    required property string actorId
    required property bool repost
    required property bool liked
    required property var samples
    readonly property string key: "sc:" + song.id
    readonly property bool current: Player.currentKey === key
    readonly property bool pausedIcon: current && Player.playing && !Player.room.guest
    readonly property bool pending: Player.pendingTrackKey === key
    readonly property bool failed: Player.failedTrackKey === key
    readonly property string author: song.uploaderUsername || song.artist || "SoundCloud"
    readonly property real artSize: Math.min(120, Math.floor(width * .18))
    implicitHeight: body.y + body.height
    function loadWave() {
        if (index >= 0 && !samples.length) Player.feed.requestWaveform(index)
    }
    Component.onCompleted: Qt.callLater(loadWave)
    ListView.onReused: Qt.callLater(loadWave)

    component ProfileLink: Action {
        id: link
        Layout.minimumWidth: 0
        implicitWidth: Math.ceil(caption.implicitWidth) + leftPadding + rightPadding + 1
        implicitHeight: Math.max(22, caption.implicitHeight)
        opacity: 1
        flatStyle: true
        Accessible.role: enabled ? Accessible.Link : Accessible.StaticText
        label: enabled ? Ui.t("Открыть профиль %1", "Open %1’s profile").arg(text) : text
        background: Rectangle {
            color: "transparent"
            border.color: link.visualFocus ? Ui.bright : "transparent"
            radius: 4
        }
        contentItem: LabelText {
            id: caption
            text: link.text
            size: 13
            font.weight: Font.DemiBold
            font.underline: link.enabled && (link.hovered || link.visualFocus)
            color: font.underline ? Ui.bright : Ui.settingsHint
        }
        HoverHandler { enabled: link.enabled; cursorShape: Qt.PointingHandCursor }
    }

    RowLayout {
        id: byline
        width: parent.width
        spacing: 7
        FeedIcon {
            progress: bylineLink.motion
            pressure: bylineLink.pressure
            visible: !card.repost
            Layout.preferredWidth: 15; Layout.preferredHeight: 15
        }
        Glyph {
            progress: bylineLink.motion
            pressure: bylineLink.pressure
            visible: card.repost
            Layout.preferredWidth: 15; Layout.preferredHeight: 15
            name: "player/repeat"
            ink: Ui.muted
        }
        ProfileLink {
            id: bylineLink
            objectName: "feedByline" + card.index
            visible: !!text
            text: card.repost ? card.actor : card.actor || card.author
            enabled: !!card.actorId
            onClicked: Ui.openFeedProfile(card.index, card.repost)
        }
        LabelText {
            Layout.fillWidth: true
            size: 12
            color: Ui.settingsHint
            text: card.repost ? (card.actor ? Ui.t("сделал репост", "reposted") : Ui.t("Репост", "Repost")) :
                Ui.t("выложил трек", "posted a track")
        }
    }

    Rectangle {
        id: body
        width: parent.width
        y: byline.height + 10
        height: Math.max(174, 136 + 38 * Ui.scale)
        radius: Ui.radius
        color: "transparent"
        GlassSurface {
            objectName: "feedGlass" + card.index
            anchors.fill: parent
            inset: true
            corner: body.radius
            bodyOpacity: Ui.panelBodyOpacity
        }
        Rectangle {
            visible: card.current
            anchors.fill: parent
            radius: body.radius
            color: "transparent"
            border.color: Ui.alpha(Ui.accent, .6)
        }
        TrackWarmup {
            trackKey: card.key
            hovered: (coverHover.hovered || playButton.hovered || trackLink.hovered) &&
                     !(card.ListView.view && card.ListView.view.moving)
        }

        Art {
            id: art
            x: 15; y: 15
            width: card.artSize
            height: width
            url: card.song.coverUrl
            sleeveKey: card.key
            radius: Math.min(8, Ui.radius)
            pixels: 256
            TapHandler { onTapped: Ui.openRow(card.index, card.key, true) }
            HoverHandler { id: coverHover; cursorShape: Qt.PointingHandCursor }
        }
        ColumnLayout {
            anchors { left: art.right; leftMargin: 22; right: parent.right; rightMargin: 15
                      top: parent.top; topMargin: 14; bottom: parent.bottom; bottomMargin: 11 }
            spacing: 10
            RowLayout {
                Layout.fillWidth: true
                spacing: 14
                Action {
                    id: playButton
                    objectName: "feedPlay" + card.index
                    extent: 37
                    rounding: extent / 2
                    iconSize: 17
                    surface: card.current ? Ui.bright : Ui.ink
                    paint: "#111116"
                    symbol: card.pending ? "lyrics/refresh" : card.pausedIcon ? "pause" : "play"
                    label: card.pausedIcon ? Ui.t("Пауза", "Pause") : Ui.t("Воспроизвести", "Play")
                    enabled: !card.pending
                    onClicked: Player.feed.play(card.index)
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    spacing: 0
                    RowLayout {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        spacing: 5
                        ProfileLink {
                            objectName: "feedAuthor" + card.index
                            enabled: !!card.song.artistId
                            text: card.author
                            onClicked: Ui.openFeedProfile(card.index, false)
                        }
                        LabelText {
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            size: 12
                            color: Ui.settingsHint
                            text: card.song.artist && card.song.artist !== card.author ? "· " + card.song.artist : ""
                        }
                    }
                    Action {
                        id: trackLink
                        objectName: "feedTrack" + card.index
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        label: card.song.title + " · " + card.author
                        extent: Math.max(24, title.implicitHeight)
                        onClicked: Ui.openRow(card.index, card.key, true)
                        background: Rectangle {
                            color: "transparent"
                            border.color: trackLink.visualFocus ? Ui.bright : "transparent"
                            radius: 5
                        }
                        contentItem: LabelText {
                            id: title
                            size: 16
                            font.weight: Font.ExtraBold
                            color: trackLink.hovered ? Ui.bright : Ui.ink
                            text: card.song.title
                        }
                    }
                }
                Rectangle {
                    visible: !!card.song.genre && card.width >= 490
                    Layout.alignment: Qt.AlignTop
                    Layout.preferredWidth: Math.min(tag.implicitWidth + 18, card.width * .23)
                    implicitHeight: tag.implicitHeight + 5
                    radius: height / 2
                    color: Ui.fill
                    LabelText {
                        id: tag
                        anchors.centerIn: parent
                        width: parent.width - 16
                        text: "# " + card.song.genre
                        size: 11
                        font.bold: true
                    }
                }
            }
            FeedWaveform {
                objectName: "feedWave" + card.index
                Layout.fillWidth: true
                Layout.fillHeight: true
                row: card.index
                trackKey: card.key
                current: card.current
                samples: card.samples
                duration: card.song.duration * 1000
            }
            RowLayout {
                spacing: 7
                Action {
                    objectName: "feedLike" + card.index
                    symbol: card.liked ? "heart1" : "heart0"
                    paint: card.liked ? "#ff839f" : Ui.ink
                    label: card.liked ? Ui.t("Убрать лайк", "Unlike") : Ui.t("Нравится", "Like")
                    extent: 30; iconSize: 15
                    onClicked: Player.feed.toggleLike(card.index)
                }
                Action {
                    objectName: "feedQueue" + card.index
                    symbol: "queue/queue-add"
                    label: Ui.t("В очередь", "Add to queue")
                    extent: 30; iconSize: 17
                    onClicked: Player.feed.enqueue(card.index)
                }
                LabelText {
                    Layout.fillWidth: true
                    color: Ui.muted; size: 12
                    text: card.failed ? (Player.failedTrackProtected ? "DRM" : Ui.t("Трек недоступен", "Track unavailable")) : ""
                }
                Glyph {
                    visible: !!card.song.playCount
                    name: "play"; ink: Ui.muted
                    Layout.preferredWidth: 10; Layout.preferredHeight: 10
                }
                LabelText {
                    size: 12; color: Ui.muted
                    text: Ui.countLabel(card.song.playCount || 0)
                }
            }
        }
    }
}
