import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    spacing: 14
    SettingGroup {
        objectName: "account"
        heading: ""
        RowLayout {
            Layout.fillWidth: true
            spacing: 12
            ColumnLayout {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                spacing: 3
                LabelText {
                    text: qsTr("SoundCloud")
                    size: 18
                    font.weight: Font.Bold
                }
                LabelText {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    text: Player.online ? Player.username : Ui.t("Аккаунт не подключён", "Not connected")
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
                          : Player.sessionState === "checking" ? Ui.t("Проверяю подключение…", "Checking connection…")
                          : Player.sessionState === "network" ? Ui.t("Нет связи. Повторю автоматически", "Offline. Will retry automatically")
                          : Player.sessionState === "limited" ? Ui.t("SoundCloud ограничил запросы", "SoundCloud rate limit reached") : ""
                }
            }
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
                Layout.minimumWidth: 94
                text: Player.online ? Ui.t("Выйти", "Sign out") :
                      Player.signingIn ? Ui.t("Подожди…", "Please wait…") : Ui.t("Войти", "Sign in")
                label: text + " · SoundCloud"
                primary: !Player.online
                onClicked: {
                    if (Player.online) Player.signOutSoundCloud()
                    else Player.signInSoundCloud()
                }
            }
        }
        LabelText {
            Layout.fillWidth: true
            visible: Player.pendingLikes > 0
            color: Ui.settingsHint
            size: 12
            wrapMode: Text.Wrap
            text: Ui.t("Лайки в очереди на синхронизацию · ", "Likes waiting to sync · ") + Player.pendingLikes
        }
        SettingButton {
            objectName: "forgetSoundCloudSession"
            enabled: !Player.signingIn
            text: Ui.t("Удалить сессию", "Clear session")
            label: text + " · SoundCloud"
            onClicked: Player.forgetSoundCloudSession()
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
        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            uniformCellSizes: true
            SettingButton {
                text: Ui.t("Обновить","Rescan")
                symbol: "lyrics/refresh"
                Layout.fillWidth: true
                enabled: !Player.scanning
                onClicked: Player.scan()
            }
            SettingButton {
                text: Ui.t("Отвязать","Unlink")
                Layout.fillWidth: true
                visible: !!Ui.prefs.musicFolder
                onClicked: Player.setFolder("")
            }
            SettingButton {
                text: Ui.t("Избранное", "Favorites")
                symbol: "player/diamond-heart"
                Layout.fillWidth: true
                onClicked: { Player.selectSource("favorites"); Ui.navigate("tracks") }
            }
        }
        Rectangle { Layout.fillWidth: true; implicitHeight: 1; Layout.topMargin: 5; color: "#15ffffff" }
        SettingRail {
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
                text: enabled ? Ui.t("Найти Happ", "Find Happ") : Ui.t("Проверяю…", "Checking…")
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
            label: Ui.t("Локальный HTTP-прокси для SoundCloud", "Local HTTP proxy for SoundCloud")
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
            text: Ui.t("Прокси применяется сразу. Открой окно входа заново.", "Proxy applied immediately. Reopen the sign-in window.")
        }
    }
}
