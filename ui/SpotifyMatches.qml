pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    readonly property SpotifyImport job: Player.spotify
    readonly property bool picking: job.stage === "select"
    signal inspect(int id, string name, int chosen)
    spacing: 10
    RowLayout {
        Layout.fillWidth: true
        LabelText {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            wrapMode: Text.Wrap
            color: Ui.muted
            text: root.picking
                  ? Ui.t("Выбрано плейлистов · ", "Playlists selected · ") + root.job.selected + " / " + root.job.groups
                    + (root.job.skipped ? Ui.t("   Пропущено записей · ", "   Entries skipped · ") + root.job.skipped : "")
                  : Ui.t("Выбрано %1 из %2   ·   Проверить %3   ·   Не найдено %4",
                         "Selected %1 of %2   ·   Review %3   ·   Missing %4")
                    .arg(root.job.selected).arg(root.job.processed)
                    .arg(root.job.uncertain).arg(root.job.missing)
        }
        SettingButton {
            visible: !root.picking || root.job.groups > 1
            extent: 32
            text: root.picking ? (root.job.selected === root.job.groups ? Ui.t("Снять все", "Clear all") : Ui.t("Выбрать все", "Select all"))
                  : root.job.unresolvedOnly ? Ui.t("Все треки", "All tracks") : Ui.t("Проверить", "Review")
            selected: !root.picking && root.job.unresolvedOnly
            onClicked: {
                if (root.picking) root.job.selectAll(root.job.selected !== root.job.groups)
                else root.job.filter(!root.job.unresolvedOnly)
            }
        }
    }
    ListView {
        id: list
        objectName: "spotifyRows"
        Layout.fillWidth: true
        Layout.fillHeight: true
        clip: true
        spacing: 5
        reuseItems: true
        model: root.job
        boundsBehavior: Flickable.StopAtBounds
        ScrollBar.vertical: LiquidScrollBar { view: list }
        delegate: Action {
            id: row
            required property int index
            required property string sourceName
            required property string detail
            required property bool included
            required property int jobId
            required property int choice
            required property bool missingTrack
            required property bool uncertainTrack
            objectName: "spotifyRow" + index
            width: list.width - 9
            height: Math.round((root.picking ? 42 : 54) * Math.max(1, Ui.scale))
            selected: included && root.picking
            label: sourceName + " " + detail
            onClicked: {
                if (root.picking) root.job.toggle(index)
                else root.inspect(jobId, sourceName, choice)
            }
            contentItem: RowLayout {
                spacing: 12
                Rectangle {
                    Layout.leftMargin: 13
                    implicitWidth: 20
                    implicitHeight: 20
                    radius: root.picking ? 6 : 10
                    color: row.included ? Ui.accent : Ui.fill
                    border.color: row.included ? "transparent" : Ui.hover
                    Glyph {
                        progress: row.motion
                        pressure: row.pressure
                        anchors.centerIn: parent
                        width: 14
                        height: 14
                        visible: row.included
                        name: "party/check"
                        ink: Ui.foreground
                    }
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    spacing: 1
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: row.sourceName
                        font.weight: Font.Bold
                    }
                    LabelText {
                        visible: !root.picking
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: row.included ? row.detail : row.missingTrack ? Ui.t("Не найдено · изменить запрос", "Not found · edit search")
                                                                          : Ui.t("Выбрать версию", "Choose a version")
                        color: row.included && !row.uncertainTrack ? Ui.muted : Ui.orange
                        size: 12
                    }
                }
                LabelText {
                    visible: root.picking
                    Layout.rightMargin: 14
                    text: row.detail
                    size: 14
                    color: Ui.muted
                }
                Glyph {
                    visible: !root.picking
                    Layout.rightMargin: 14
                    Layout.preferredWidth: 16
                    Layout.preferredHeight: 16
                    name: "party/back"
                    rotation: 180
                    ink: Ui.muted
                    progress: row.motion
                    pressure: row.pressure
                }
            }
        }
        LabelText {
            anchors.centerIn: parent
            visible: root.job.unresolvedOnly && list.count === 0
            text: Ui.t("Все версии проверены", "All versions reviewed")
        }
    }
    LabelText {
        Layout.fillWidth: true
        color: Ui.muted
        size: 12
        wrapMode: Text.Wrap
        text: root.picking ? (root.job.fromLink ? Ui.t("Проверь количество. Spotify может показать только часть длинного плейлиста. ", "Check the count. Spotify may return only part of a long playlist. ") : "")
                            + Ui.t("В поиск SoundCloud уйдут исполнители и названия треков.", "Artist names and song titles will be sent to SoundCloud search.")
              : Ui.t("Нажми на трек, чтобы послушать варианты. Сохранятся только отмеченные треки, без повторов внутри плейлиста.", "Click a track to hear alternatives. Only checked tracks are saved, once per playlist.")
    }
}
