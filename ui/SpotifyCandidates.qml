pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    required property int jobId
    required property int choice
    required property string original
    readonly property SpotifyImport job: Player.spotify
    property var entries: job.options(jobId)
    Component.onCompleted: {
        if (entries.length <= 1 && Player.online && query.text.trim())
            job.search(jobId, query.text)
    }
    signal finished()
    spacing: 10
    Connections {
        target: root.job
        function onOptionsChanged(id) {
            if (id !== root.jobId) return
            root.entries = root.job.options(id)
            if (root.choice >= 0) root.choice = 0
        }
    }
    LabelText {
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        text: root.original
        font.weight: Font.Bold
        size: 15
    }
    RowLayout {
        Layout.fillWidth: true
        SearchField {
            id: query
            onClearRequested: query.clear()
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            text: root.original.replace(/ · \d+:\d\d$/, "").replace(" — ", " ")
            maximumLength: 200
            placeholderText: Ui.t("Исполнитель и название", "Artist and title")
            onAccepted: if (search.enabled) search.clicked()
        }
        SettingButton {
            id: search
            text: root.job.searching ? Ui.t("Поиск…", "Searching…") : Ui.t("Найти", "Search")
            enabled: !!query.text.trim() && !root.job.searching && Player.online
            onClicked: root.job.search(root.jobId, query.text)
        }
    }
    ListView {
        id: list
        Layout.fillWidth: true
        Layout.fillHeight: true
        clip: true
        spacing: 6
        model: root.entries
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: LiquidScrollBar { view: list }
        delegate: Rectangle {
            id: version
            required property int index
            required property var modelData
            readonly property bool playing: Player.playing && Player.currentKey === modelData.key
            readonly property bool pending: Player.pendingTrackKey === modelData.key
            width: list.width - 9
            height: Math.max(62, 54 * Ui.scale)
            radius: 12
            color: root.choice === index ? Ui.selected : Ui.fill
            RowLayout {
                anchors.fill: parent
                anchors.margins: 9
                spacing: 10
                Art {
                    Layout.preferredHeight: 40
                    Layout.preferredWidth: 40
                    url: version.modelData.art
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    spacing: 1
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: version.modelData.title
                        font.weight: Font.Bold
                    }
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: version.modelData.length + " · " + version.modelData.artist
                              + (version.modelData.uploader && version.modelData.artist !== version.modelData.uploader
                                 ? " · " + version.modelData.uploader : "")
                        color: Ui.muted
                        size: 12
                    }
                }
                Action {
                    enabled: Player.online && !Player.room.active
                    symbol: version.pending ? "lyrics/refresh" : version.playing ? "pause" : "play"
                    label: Ui.play + " " + version.modelData.title
                    onClicked: root.job.listen(root.jobId, version.index)
                }
                SettingButton {
                    objectName: "spotifyChoose" + version.index
                    enabled: !root.job.searching
                    text: root.choice === version.index ? Ui.t("Оставить", "Keep") : Ui.t("Выбрать", "Choose")
                    onClicked: { root.job.choose(root.jobId, version.index); root.finished() }
                }
            }
        }
        LabelText {
            anchors.centerIn: parent
            width: parent.width
            horizontalAlignment: Text.AlignHCenter
            visible: !list.count && !root.job.searching
            text: Ui.t("Попробуй изменить запрос", "Try changing the search")
            color: Ui.muted
        }
    }
    SettingButton {
        enabled: !root.job.searching
        text: Ui.t("Пропустить трек", "Skip track")
        onClicked: { root.job.choose(root.jobId, -1); root.finished() }
    }
}
