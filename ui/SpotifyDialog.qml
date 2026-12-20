pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Popup {
    id: dialog
    objectName: "spotifyDialog"
    parent: Overlay.overlay
    anchors.centerIn: parent
    width: Math.min(650, parent.width - 36)
    height: Math.min(full ? 530 : 320, parent.height - 44)
    padding: 22
    modal: true
    focus: true
    closePolicy: saving ? Popup.NoAutoClose : Popup.CloseOnEscape
    // Let search continue independently, including while settings are unloaded.
    property bool starting: false
    onOpened: starting = job.stage === "reading"
    onRunningChanged: if (running && starting) close()
    onClosed: {
        if (job.searching) job.pause()
        if (done || (reviewing && job.groups === 0)) job.reset()
    }
    background: Rectangle { radius: 20; color: Ui.popup; border.color: Ui.hover }

    readonly property SpotifyImport job: Player.spotify
    readonly property bool picking: job.stage === "select"
    readonly property bool reviewing: job.stage === "review"
    readonly property bool running: job.stage === "search"
    readonly property bool paused: job.stage === "paused"
    readonly property bool saving: job.stage === "saving"
    readonly property bool done: job.stage === "done"
    readonly property bool full: reviewing || (picking && job.groups > 2)
    property bool confirmReset: false
    property int candidate: -1
    property int choice: -1
    property string original: ""
    readonly property var errors: ({
        link: Ui.t("Нужна ссылка вида open.spotify.com/playlist/…", "Use an open.spotify.com/playlist/… link."),
        file: Ui.t("Не удалось открыть файл.", "Could not open this file."),
        format: Ui.t("Выбери ZIP с данными аккаунта Spotify, YourLibrary.json или Playlist*.json.", "Choose the Spotify account data ZIP, YourLibrary.json or Playlist*.json."),
        empty: Ui.t("Нет треков с названием и исполнителем.", "No songs with both a title and an artist."),
        region: Ui.t("Spotify недоступен в этом регионе. Проверь подключение в настройках библиотеки.", "Spotify is unavailable in this region. Check the connection in Library settings."),
        unavailable: Ui.t("Spotify не показал треки. Проверь ссылку и доступ к плейлисту.", "Spotify did not return tracks. Check the link and playlist visibility."),
        spotify_network: Ui.t("Не удалось подключиться к Spotify.", "Could not reach Spotify."),
        login: Ui.t("Войди в SoundCloud в настройках библиотеки.", "Sign in to SoundCloud in Library settings."),
        expired: Ui.t("Войди в SoundCloud снова.", "Sign in to SoundCloud again."),
        denied: Ui.t("SoundCloud отклонил запрос.", "SoundCloud denied the request."),
        limited: Ui.t("Лимит запросов SoundCloud. Продолжи позже.", "SoundCloud rate limit reached. Resume later."),
        profile: Ui.t("Не удалось записать библиотеку на диск.", "Could not save your library to disk."),
        list_changed: Ui.t("Плейлист изменился. Открой версии заново.", "Playlist changed. Reopen versions."),
        no_results: Ui.t("По этому запросу нет доступных треков.", "No playable tracks for this search.")
    })
    contentItem: ColumnLayout {
        spacing: 12
        RowLayout {
            Layout.fillWidth: true
            Action {
                visible: dialog.candidate >= 0
                symbol: "party/back"
                label: Ui.t("Назад", "Back")
                onClicked: { dialog.job.pause(); dialog.candidate = -1 }
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: dialog.candidate >= 0 ? Ui.t("Выбери версию", "Choose a version")
                      : dialog.done ? Ui.t("Импорт завершён", "Import complete")
                      : dialog.reviewing ? Ui.t("Совпадения в SoundCloud", "SoundCloud matches")
                      : Ui.t("Импорт из Spotify", "Import from Spotify")
                size: 20
                font.weight: Font.Bold
            }
            Action {
                objectName: "spotifyClose"
                visible: !dialog.saving
                symbol: "party/close"
                label: Ui.close
                extent: 32
                onClicked: dialog.close()
            }
        }
        SpotifyMatches {
            visible: (dialog.picking || dialog.reviewing) && dialog.candidate < 0
            Layout.fillHeight: true
            Layout.fillWidth: true
            onInspect: (id, name, chosen) => {
                dialog.original = name
                dialog.choice = chosen
                dialog.candidate = id
                dialog.confirmReset = false
            }
        }
        Loader {
            active: dialog.candidate >= 0
            visible: active
            Layout.fillHeight: true
            Layout.fillWidth: true
            sourceComponent: SpotifyCandidates {
                jobId: dialog.candidate
                original: dialog.original
                choice: dialog.choice
                onFinished: dialog.candidate = -1
            }
        }
        ColumnLayout {
            visible: dialog.running || dialog.paused
            Layout.fillHeight: true
            Layout.fillWidth: true
            spacing: 10
            Item { Layout.fillHeight: true }
            LabelText {
                text: (dialog.paused ? Ui.t("На паузе", "Paused") : Ui.t("Поиск в SoundCloud", "Searching SoundCloud"))
                      + " · " + dialog.job.processed + " / " + dialog.job.total
                font.weight: Font.Bold
                size: 16
            }
            Rectangle {
                Layout.fillWidth: true
                implicitHeight: 6
                radius: 3
                color: Ui.hover
                Rectangle {
                    width: parent.width * dialog.job.processed / Math.max(1, dialog.job.total)
                    height: parent.height
                    radius: 3
                    color: Ui.accent
                }
            }
            LabelText { text: dialog.job.current; Layout.fillWidth: true; Layout.minimumWidth: 0 }
            LabelText {
                Layout.fillWidth: true
                color: Ui.muted
                wrapMode: Text.Wrap
                text: Ui.t("Окно можно закрыть. Прогресс сохранится до выхода из seWer.", "You can close this panel. Progress is kept until you quit seWer.")
            }
            Item { Layout.fillHeight: true }
        }
        LabelText {
            visible: dialog.job.stage === "reading" || dialog.saving || dialog.done
            Layout.fillWidth: true
            Layout.fillHeight: true
            wrapMode: Text.Wrap
            maximumLineCount: 5
            text: dialog.done ? Ui.t("Сохранено плейлистов · ", "Playlists saved · ") + dialog.job.saved.length
                                + "\n" + dialog.job.saved.slice(0, 4).join("  ·  ")
                  : dialog.saving ? Ui.t("Сохранение…", "Saving…") : Ui.t("Загрузка…", "Loading…")
        }
        LabelText {
            visible: !!text
            color: Ui.orange
            Layout.fillWidth: true
            Layout.fillHeight: dialog.job.stage === "idle"
            wrapMode: Text.Wrap
            text: dialog.job.error ? dialog.errors[dialog.job.error] || Ui.t("Ошибка сети. Попробуй ещё раз.", "Network error. Try again.")
                  : !Player.online && (dialog.picking || dialog.paused) ? dialog.errors.login : ""
        }
        RowLayout {
            visible: dialog.candidate < 0 && !dialog.saving
            Layout.fillWidth: true
            spacing: 8
            SettingButton {
                visible: !dialog.running && !dialog.done && dialog.job.stage !== "idle" &&
                         !(dialog.reviewing && dialog.job.groups === 0)
                text: dialog.confirmReset ? Ui.t("Да, сбросить", "Confirm reset") : Ui.t("Сбросить", "Reset")
                onClicked: {
                    if (!dialog.confirmReset && (dialog.reviewing || dialog.paused)) dialog.confirmReset = true
                    else { dialog.job.reset(); dialog.close() }
                }
            }
            Item { Layout.fillWidth: true }
            SettingButton {
                visible: dialog.picking && dialog.job.fromLink
                text: Ui.t("Открыть целиком", "Open full list")
                onClicked: {
                    dialog.job.openBrowser()
                    dialog.close()
                }
            }
            SettingButton {
                visible: dialog.paused && dialog.job.processed > 0
                text: Ui.t("Завершить поиск", "Finish early")
                onClicked: dialog.job.review()
            }
            SettingButton {
                objectName: "spotifyStart"
                visible: dialog.picking || dialog.paused
                enabled: Player.online && (dialog.paused || dialog.job.selected > 0)
                text: dialog.paused ? Ui.t("Продолжить", "Resume") : Ui.t("Импортировать в фоне", "Import in background")
                primary: true
                onClicked: { dialog.confirmReset = false; dialog.starting = true; dialog.job.start() }
            }
            SettingButton {
                visible: dialog.running
                text: Ui.t("Пауза", "Pause")
                onClicked: dialog.job.pause()
            }
            SettingButton {
                objectName: "spotifySave"
                visible: dialog.reviewing
                enabled: dialog.job.selected > 0 && !dialog.job.searching && !Player.editor.busy
                text: Ui.t("Сохранить", "Save")
                primary: true
                onClicked: dialog.job.save()
            }
            SettingButton {
                objectName: "spotifyFinish"
                visible: dialog.done || dialog.job.stage === "idle"
                text: dialog.done ? Ui.playlists : Ui.close
                primary: true
                onClicked: {
                    const open = dialog.done
                    dialog.job.reset()
                    dialog.close()
                    if (open) Ui.navigate("playlists")
                }
            }
        }
    }
}
