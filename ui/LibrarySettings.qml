pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "account"
        heading: ""
        GridLayout {
            Layout.fillWidth: true
            columns: width >= accountButtons.implicitWidth + (Player.online ? 270 : 170) ? 2 : 1
            columnSpacing: 14
            rowSpacing: 12
            RowLayout {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                spacing: 16
                ProfileAvatar {
                    id: accountPortrait
                    objectName: "accountPortrait"
                    visible: Player.online
                    nickname: Player.username
                    color: Ui.tint("#1c1c24", Ui.accent, 0.18)
                    readonly property string original: Player.accountAvatar
                    readonly property string large: original.replace("-large.", "-t500x500.")
                    property bool useOriginal: false
                    avatarUrl: useOriginal ? original : large
                    onOriginalChanged: useOriginal = false
                    onLoadFailed: if (!useOriginal && large !== original) useOriginal = true

                    readonly property bool needsProfile: visible && !original && !Player.sessionState
                    onNeedsProfileChanged: if (needsProfile) Player.requestAccountAvatar()
                    implicitWidth: 96
                    implicitHeight: implicitWidth
                    radius: Math.min(20, Ui.radius * 1.4)
                    Layout.alignment: Qt.AlignVCenter

                    Rectangle {
                        anchors.fill: parent
                        radius: accountPortrait.radius
                        color: "transparent"
                        border.color: "#24ffffff"
                    }
                }
                ColumnLayout {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    Layout.alignment: Qt.AlignVCenter
                    spacing: 4
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: qsTr("SoundCloud")
                        size: 18
                        font.weight: Font.Bold
                    }
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: Player.online ? Player.username : Ui.t("Аккаунт не подключён", "Not connected")
                        size: Player.online ? 15 : 13
                        color: Ui.settingsHint
                    }
                    LabelText {
                        Layout.fillWidth: true
                        visible: !!text
                        wrapMode: Text.Wrap
                        color: Ui.settingsHint
                        size: 12
                        text: Player.sessionState === "expired" || Player.sessionState === "denied"
                              ? Ui.t("Войди снова для синхронизации", "Sign in again to sync")
                              : Player.sessionState === "checking" ? Ui.t("Подключение…", "Checking connection…")
                              : Player.sessionState === "network" ? Ui.t("Нет связи. Подключение возобновится автоматически.", "Offline. Will retry automatically")
                              : Player.sessionState === "limited" ? Ui.t("SoundCloud ограничил запросы", "SoundCloud rate limit reached") : ""
                    }
                }
            }
            ColumnLayout {
                id: accountButtons
                Layout.alignment: Qt.AlignRight | Qt.AlignVCenter
                spacing: 8
                RowLayout {
                    Layout.alignment: Qt.AlignRight
                    spacing: 8
                    SettingButton {
                        visible: Player.online && !!Player.sessionState && Player.sessionState !== "checking"
                        enabled: !Player.signingIn && Player.sessionState !== "limited"
                        text: Player.sessionState === "network" || Player.sessionState === "limited"
                              ? Ui.t("Повторить", "Retry") : Ui.t("Войти", "Sign in")
                        primary: true
                        onClicked: Player.signInSoundCloud()
                    }
                    SettingButton {
                        objectName: "soundCloudSignIn"
                        enabled: !Player.signingIn
                        Layout.preferredWidth: clearButton.implicitWidth
                        text: Player.online ? Ui.t("Выйти", "Sign out") :
                              Player.signingIn ? Ui.t("Вход…", "Please wait…") : Ui.t("Войти", "Sign in")
                        label: text + " · SoundCloud"
                        primary: !Player.online
                        onClicked: {
                            if (Player.online) Player.signOutSoundCloud()
                            else Player.signInSoundCloud()
                        }
                    }
                }
                RowLayout {
                    id: sessionActions
                    property bool confirming: false
                    Layout.alignment: Qt.AlignRight
                    spacing: 8
                    enabled: !Player.signingIn
                    onEnabledChanged: if (!enabled) confirming = false
                    onVisibleChanged: if (!visible) confirming = false
                    Connections {
                        target: Player
                        function onAccountChanged() { sessionActions.confirming = false }
                    }
                    SettingButton {
                        objectName: "confirmForgetSession"
                        visible: sessionActions.confirming
                        text: Ui.t("Да", "Yes")
                        paint: "#ff8088"
                        surface: "#40ff3045"
                        onClicked: {
                            if (!sessionActions.confirming) return
                            sessionActions.confirming = false
                            Player.forgetSoundCloudSession()
                        }
                    }
                    SettingButton {
                        objectName: "cancelForgetSession"
                        visible: sessionActions.confirming
                        text: Ui.t("Нет", "No")
                        onClicked: sessionActions.confirming = false
                    }
                    SettingButton {
                        id: clearButton
                        objectName: "forgetSoundCloudSession"
                        text: Ui.t("Удалить сессию", "Clear session")
                        label: text + " · SoundCloud"
                        onClicked: sessionActions.confirming = !sessionActions.confirming
                    }
                }
            }
        }
        LabelText {
            Layout.fillWidth: true
            visible: Player.pendingLikes > 0
            color: Ui.settingsHint
            size: 12
            wrapMode: Text.Wrap
            text: Ui.t("Лайки ждут синхронизации · ", "Likes waiting to sync · ") + Player.pendingLikes
        }
        SettingChoice {
            objectName: "librarySource"
            visible: Player.online
            label: Ui.t("Источник музыки", "Music source")
            labels: [Ui.t("Локальная музыка", "Local music"), qsTr("SoundCloud")]
            selected: Ui.prefs.sourceMode === "sc" ? 1 : 0
            onChosen: i => {
                if (i !== selected) Player.selectSource(i ? "sc" : "local")
                Ui.playlistCloud = i === 1
            }
        }
        SettingButton {
            visible: Player.online && Ui.prefs.sourceMode === "sc"
            enabled: !Player.fetching
            text: Ui.t("Обновить лайки", "Refresh likes")
            symbol: "lyrics/refresh"
            onClicked: {
                if (Player.source !== "sc") Player.selectSource("sc")
                if (!Player.fetching) Player.refresh()
            }
        }
    }
    SettingGroup {
        id: spotifyCard
        objectName: "spotify"
        readonly property string stage: Player.spotify.stage
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            text: spotifyCard.stage === "search" || spotifyCard.stage === "paused"
                  ? (spotifyCard.stage === "paused" ? Ui.t("На паузе", "Paused") : Ui.t("Поиск в SoundCloud", "Searching SoundCloud"))
                    + " · " + Player.spotify.processed + " / " + Player.spotify.total
                  : spotifyCard.stage === "review" ? Ui.t("Выбор версий", "Choose versions")
                  : spotifyCard.stage === "select" ? Ui.t("Список загружен. Выбери плейлисты для поиска.", "Ready to select playlists.")
                  : spotifyCard.stage === "reading" ? Ui.t("Загрузка…", "Loading…")
                  : spotifyCard.stage === "saving" ? Ui.t("Сохранение…", "Saving…")
                  : Ui.t("Вставь ссылку или войди в Spotify для лайков и длинных плейлистов. seWer в фоне выберет первые совпадения в SoundCloud.",
                         "Paste a link or sign in to Spotify for likes and long playlists. seWer picks the first SoundCloud matches in the background.")
        }
        RowLayout {
            Layout.fillWidth: true
            Field {
                id: spotifyLink
                objectName: "spotifyLink"
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                visible: spotifyCard.stage === "idle" || spotifyCard.stage === "done"
                placeholderText: "https://open.spotify.com/playlist/…"
                maximumLength: 2048
                onAccepted: if (spotifyOpen.enabled) spotifyOpen.clicked()
            }
            SettingButton {
                id: spotifyOpen
                objectName: "spotifyOpen"
                primary: true
                enabled: !spotifyLink.visible || !!spotifyLink.text.trim()
                text: spotifyLink.visible ? Ui.t("Импортировать", "Import") :
                      spotifyCard.stage === "review" ? Ui.t("Проверить", "Review") : Ui.t("Открыть", "Open")
                onClicked: {
                    if (spotifyLink.visible) Player.spotify.loadLink(spotifyLink.text)
                    Ui.spotifyRequested()
                }
            }
        }
        RowLayout {
            visible: spotifyCard.stage === "idle" || spotifyCard.stage === "done"
            SettingButton {
                text: Ui.t("Войти в Spotify", "Sign in to Spotify")
                onClicked: Player.spotify.openBrowser(spotifyLink.text)
            }
            SettingButton {
                text: Ui.t("Из архива", "From file")
                label: Ui.t("Импорт лайков и плейлистов из ZIP или JSON", "Import likes and playlists from ZIP or JSON")
                onClicked: spotifyFiles.open()
            }
        }
        Native.FileDialog {
            id: spotifyFiles
            fileMode: Native.FileDialog.OpenFiles
            title: Ui.t("Данные аккаунта Spotify", "Spotify account data")
            nameFilters: [qsTr("Spotify (*.zip *.json)")]
            onAccepted: {
                Player.spotify.load(selectedFiles)
                Ui.spotifyRequested()
            }
        }
    }
    SettingGroup {
        objectName: "local"
        LabelText {
            Layout.fillWidth: true
            Layout.topMargin: -9
            text: Ui.prefs.musicFolder || Ui.t("Папка не выбрана","No folder selected")
            color: Ui.settingsHint
            elide: Text.ElideMiddle
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            uniformCellSizes: true
            SettingButton {
                text: Ui.addFolder
                Layout.fillWidth: true
                symbol: "topbar/source-folder"
                onClicked: Ui.folderRequested()
            }
            SettingButton {
                text: Ui.t("Добавить файлы", "Add files")
                Layout.fillWidth: true
                symbol: "party/plus"
                onClicked: Ui.filesRequested()
            }
        }
        SettingButton {
            text: Ui.t("Убрать папку из библиотеки","Unlink")
            Layout.fillWidth: true
            visible: !!Ui.prefs.musicFolder
            onClicked: Player.setFolder("")
        }
        Rectangle { Layout.fillWidth: true; implicitHeight: 1; Layout.topMargin: 5; color: "#15ffffff" }
        SettingRail {
            defaultValue: 30
            label: Ui.t("Минимальная длительность трека","Minimum track duration")
            number: Ui.prefs.minDuration
            start: 0; end: 180; unit: Ui.t(" с"," s")
            onChange: v => { Player.setOption("minDuration", v); rescan.restart() }
            Timer { id: rescan; interval: 600; onTriggered: Player.scan() }
        }
    }
    SettingGroup {
        objectName: "downloads"
        RowLayout {
            Layout.fillWidth: true
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: Ui.prefs.downloadsFolder || Ui.t("Загрузки","Downloads")
                elide: Text.ElideMiddle
                color: Ui.settingsHint
            }
            SettingButton {
                text: Ui.t("Папка загрузок","Download folder")
                onClicked: Ui.downloadsRequested()
            }
        }
        SwitchRow {
            label: Ui.t("Автовоспроизведение станций","Station autoplay")
            checked: Ui.prefs.stationAutoplay
            onToggle: Player.setOption("stationAutoplay", !checked)
        }
    }
    SettingGroup {
        objectName: "connection"
        RowLayout {
            Layout.fillWidth: true
            SettingButton {
                extent: 32
                enabled: Player.happStatus !== "checking"
                text: enabled ? Ui.t("Найти Happ", "Find Happ") : Ui.t("Поиск…", "Checking…")
                onClicked: Player.findHapp()
            }
            LabelText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                color: Ui.settingsHint
                text: Player.happStatus === "missing" ? Ui.t("Запусти Happ и повтори поиск", "Start Happ and try again") :
                      Player.happStatus === "failed" ? Ui.t("SoundCloud недоступен через Happ", "Cannot reach SoundCloud via Happ") :
                      Player.happStatus === "ready" ? Ui.t("Подключение проверено", "Connection verified") : ""
            }
        }
        SwitchRow {
            enabled: Player.happStatus !== "checking"
            label: Ui.t("Локальный прокси для SoundCloud и импорта Spotify", "Local HTTP proxy for SoundCloud and Spotify import")
            checked: Ui.prefs.scLocalProxy
            onToggle: Player.setOption("scLocalProxy", !checked)
        }
        RowLayout {
            visible: Ui.prefs.scLocalProxy
            LabelText { Layout.fillWidth: true; text: Ui.t("Порт прокси · 127.0.0.1","Proxy port · 127.0.0.1") }
            Field {
                id: port
                enabled: Player.happStatus !== "checking"
                Layout.preferredWidth: 92
                Accessible.name: Ui.t("Порт прокси", "Proxy port")
                text: String(Ui.prefs.scLocalProxyPort)
                maximumLength: 5
                validator: IntValidator { bottom: 1; top: 65535 }
                onActiveFocusChanged: if (!activeFocus) {
                    if (acceptableInput) Player.setOption("scLocalProxyPort", Number(text))
                    text = Qt.binding(() => String(Ui.prefs.scLocalProxyPort))
                }
                onAccepted: focus = false
            }
        }
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            visible: Ui.prefs.scLocalProxy
            size: 12
            color: Ui.settingsHint
            text: Ui.t("Если окно входа уже открыто, закрой его и войди снова.", "Proxy applied immediately. Reopen the sign-in window.")
        }
    }
}
