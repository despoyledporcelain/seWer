pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Column {
    id: root
    required property ListView view
    required property int columns
    readonly property bool overview: Ui.searchTab === 0
    readonly property bool best: overview && Player.library.count > 0
    readonly property var users: Player.artists
    readonly property bool paired: best && users.length > 0 && width > 580
    spacing: 12
    topPadding: 4
    bottomPadding: 5

    component Heading: LabelText {
        height: 26
        size: 16
        font.weight: Font.Bold
    }
    component SectionLink: Action {
        id: link
        required property int tab
        required property bool more
        enabled: more
        opacity: 1
        flatStyle: true
        height: 26
        width: childrenRow.implicitWidth + 8
        onClicked: Ui.searchTab = tab
        contentItem: Row {
            id: childrenRow
            spacing: 8
            Heading { text: link.label }
            Glyph {
                progress: link.motion
                pressure: link.pressure
                anchors.verticalCenter: parent.verticalCenter
                visible: link.more
                width: 14; height: 14
                name: "party/back"
                rotation: 180
                ink: Ui.settingsHint
            }
        }
    }

    Grid {
        width: parent.width
        columns: root.paired ? 2 : 1
        spacing: 18
        visible: root.best || root.users.length > 0
        Column {
            visible: root.best
            width: root.paired ? (parent.width - parent.spacing) * .54 : parent.width
            spacing: 8
            Heading { text: Ui.t("Лучшее совпадение", "Top result") }
            Loader {
                width: parent.width
                active: root.best
                sourceComponent: ResultRow {
                    model: Player.library.first
                    index: 0
                    best: true
                }
            }
        }
        Column {
            visible: root.users.length > 0
            width: root.paired ? (parent.width - parent.spacing) * .46 : parent.width
            spacing: 8
            SectionLink {
                visible: root.overview
                label: Ui.t("Артисты", "Artists")
                more: root.paired && root.users.length > 2
                tab: 3
            }
            Grid {
                id: artists
                width: parent.width
                columns: root.paired || width < 500 ? 1 : 2
                spacing: 4
                Repeater {
                    model: root.paired ? root.users.slice(0, 2) : root.users
                    delegate: Action {
                        id: artist
                        required property var modelData
                        required property int index
                        objectName: "artistCard" + index
                        width: (artists.width - (artists.columns - 1) * artists.spacing) / artists.columns
                        height: root.paired ? 49 : 68
                        flatStyle: true
                        label: modelData.name
                        onClicked: Ui.openArtist(index, true)
                        contentItem: RowLayout {
                            spacing: 11
                            ProfileAvatar {
                                Layout.leftMargin: 5
                                implicitWidth: root.paired ? 42 : 54
                                implicitHeight: implicitWidth
                                color: Ui.alpha(Ui.accent, .20)
                                nickname: artist.label
                                avatarUrl: artist.modelData.avatar || ""
                            }
                            ColumnLayout {
                                spacing: 1
                                Layout.fillWidth: true
                                Layout.minimumWidth: 0
                                LabelText {
                                    Layout.fillWidth: true
                                    text: artist.label
                                    font.weight: Font.Bold
                                    size: 14
                                }
                                LabelText {
                                    Layout.fillWidth: true
                                    visible: artist.modelData.followers > 0
                                    text: Ui.countLabel(artist.modelData.followers) + Ui.t(" подписчиков", " followers")
                                    size: 11
                                    color: Ui.settingsHint
                                }
                            }
                            Glyph {
                                progress: artist.motion
                                pressure: artist.pressure
                                Layout.rightMargin: 10
                                Layout.preferredWidth: 14; Layout.preferredHeight: 14
                                name: "party/back"; rotation: 180
                                ink: artist.hovered ? Ui.bright : Ui.muted
                            }
                        }
                    }
                }
            }
        }
    }
    Column {
        visible: root.overview && Player.searchPlaylists.length > 0
        width: parent.width
        spacing: 6
        SectionLink {
            tab: 2
            label: Ui.playlists
            more: Player.morePlaylists || Player.searchPlaylists.length > root.columns
        }
        Row {
            width: parent.width
            spacing: 6
            Repeater {
                model: root.overview ? Player.searchPlaylists.slice(0, root.columns) : []
                delegate: SearchPlaylistCard {
                    view: root.view
                    width: (root.width + 6) / root.columns - 6
                }
            }
        }
    }
    Action {
        anchors.horizontalCenter: parent.horizontalCenter
        visible: !Player.fetching && (Player.artistsFailed ||
            (root.overview && (Player.playlistsFailed || (Player.fetchFailed && !Player.hasMore))))
        text: Ui.t("Повторить поиск", "Retry search")
        onClicked: Player.refresh()
    }
    Heading {
        visible: root.overview && Player.library.count > 1
        text: Ui.library
    }
}
