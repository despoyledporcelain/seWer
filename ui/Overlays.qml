pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

Item {
    id: root
    property int rowIndex: -1
    readonly property bool menuOpen: menu.visible
    readonly property bool downloadOpen: download.active
    readonly property bool dialogOpen: menuOpen || downloadOpen || edit.visible || themeDialog.active || spotifyDialog.active || commands.active || recapCard.active || verification.active
    property var trackInfo: ({})
    property string likePage: ""
    property string mode: ""
    property string initial: ""
    readonly property var messages: ({
        "login": Ui.t("Сначала войди в SoundCloud", "Sign in to SoundCloud first"),
        "spotify_link": Ui.t("Нужна ссылка на плейлист Spotify", "Enter a Spotify playlist link"),
        "spotify_ready": Ui.t("Spotify · плейлист сохранён. Версии можно сменить на карточке.", "Spotify · saved. Change versions on the playlist card."),
        "spotify_empty": Ui.t("Spotify · нет совпадений. Открой импорт в библиотеке.", "Spotify · no matches. Open import in Library settings."),
        "spotify_paused": Ui.t("Spotify · импорт на паузе", "Spotify · import paused"),
        "account_mismatch": Ui.t("Открыт другой аккаунт SoundCloud. Для смены аккаунта сначала выйди из текущего", "Different SoundCloud account. Sign out before switching accounts"),
        "unverified": Ui.t("SoundCloud не подтвердил изменение. Обнови список", "SoundCloud didn’t confirm the change. Refresh the list"),
        "likes_save_failed": Ui.t("Не удалось сохранить лайки на этом компьютере", "Couldn’t save likes on this computer"),
        "webview_failed": Ui.t("Не удалось открыть окно входа. Проверь Microsoft Edge WebView2 Runtime", "Couldn't open sign-in. Check Microsoft Edge WebView2 Runtime"),
        "login_timeout": Ui.t("Время ожидания входа истекло", "SoundCloud sign-in timed out"),
        "session_save_failed": Ui.t("Вход выполнен. Не удалось сохранить сеанс на этом компьютере", "Signed in. The session couldn't be saved on this computer"),
        "session_delete_failed": Ui.t("Не удалось удалить сессию SoundCloud", "Couldn't clear the SoundCloud session"),
        "session_deleted": Ui.t("Сохранённая сессия SoundCloud удалена", "Saved SoundCloud session cleared"),
        "network": Ui.t("Ошибка сети. Попробуй ещё раз", "Network error. Try again"),
        "folder": Ui.t("Папка недоступна", "Folder unavailable"),
        "profile": Ui.t("Не удалось записать настройки", "Couldn't save settings"),
        "font_error": Ui.t("Выбери исправный TTF до 8 МБ", "Choose a valid TTF up to 8 MB"),
        "theme_limit": Ui.t("Сохранено 24 темы. Удали одну, чтобы добавить новую.", "24 themes saved. Remove one to add another."),
        "expired": Ui.t("Сеанс SoundCloud истёк. Войди снова", "SoundCloud session expired. Sign in again"),
        "denied": Ui.t("SoundCloud отклонил запрос", "SoundCloud denied the request"),
        "like_401": Ui.t("SoundCloud не принял авторизацию для лайка (401)", "SoundCloud refused like authorization (401)"),
        "like_verification": Ui.t("Не удалось завершить проверку. Открой трек в SoundCloud.", "Verification incomplete. Open the track on SoundCloud."),
        "verification_required": Ui.t("Не удалось завершить проверку SoundCloud. Попробуй позже.", "SoundCloud verification incomplete. Try again later."),
        "verification_cancelled": Ui.t("Проверка отменена", "Verification cancelled"),
        "limited": Ui.t("Слишком много запросов", "Too many requests"),
        "no_track": Ui.t("Выбери трек", "Choose a track"),
        "queued": Ui.t("Добавлено в очередь", "Added to queue"),
        "queued_next": Ui.t("Трек будет следующим", "Playing next"),
        "added": Ui.t("Добавлено в плейлист", "Added to playlist"),
        "end": Ui.t("Конец очереди", "End of queue"),
        "duplicate": Ui.t("Трек уже в плейлисте", "Already in this playlist"),
        "list_name": Ui.t("Выбери другое название", "Choose a different name"),
        "link_copied": Ui.t("Ссылка скопирована", "Link copied"),
        "no_download": Ui.t("Автор не открыл скачивание", "Download unavailable"),
        "stream_unavailable": Ui.t("Не удалось получить аудиопоток SoundCloud для этого трека", "Couldn't get a SoundCloud stream for this track"),
        "stream_proxy_failed": Ui.t("Поток получен, но аудио не открылось через прокси", "Stream found, but audio failed to open through the proxy"),
        "stream_timeout": Ui.t("Истекло время ожидания аудиопотока SoundCloud", "SoundCloud playback timed out"),
        "station_empty": Ui.t("Для станции нет похожих треков", "No related tracks for this station"),
        "file_exists": Ui.t("Файл уже существует. Выбери другое имя", "File already exists. Choose another name"),
        "file_name": Ui.t("Укажи имя файла", "Enter a file name"),
        "not_audio": Ui.t("Сервер вернул не аудио. Файл не сохранён", "The response wasn't audio. No file was saved"),
        "downloaded": Ui.t("Трек скачан", "Track downloaded"),
        "cancelled": Ui.t("Скачивание отменено", "Download cancelled"),
        "too_big": Ui.t("Файл больше 2 ГБ", "File is larger than 2 GB"),
        "mp3": Ui.t("Не удалось перекодировать в MP3", "Couldn't convert to MP3"),
        "mp3_unavailable": Ui.t("MP3-кодировщик недоступен", "MP3 encoder is unavailable"),
        "busy": Ui.t("Дождись окончания скачивания", "Wait for the current download to finish"),
        "invalid_code": Ui.t("Неверный код комнаты", "Invalid room code"),
        "join_failed": Ui.t("Не удалось войти в комнату", "Couldn't connect to the room"),
        "closed": Ui.t("Комната закрыта", "Room closed"),
        "cloud_only": Ui.t("Нужен трек SoundCloud", "Select a SoundCloud track"),
        "format": Ui.t("Формат не поддерживается", "Unsupported file format"),
        "filtered": Ui.t("Проверь минимальную длительность в настройках", "Check the minimum duration in settings"),
        "list_saved": Ui.t("Плейлист сохранён", "Playlist saved"),
        "list_deleted": Ui.t("Плейлист удалён", "Playlist deleted"),
        "list_incomplete": Ui.t("Получена только часть треков. Редактирование недоступно", "Some tracks are missing. Editing disabled"),
        "list_changed": Ui.t("Плейлист изменился. Открой его заново", "Playlist changed. Reopen it before saving"),
        "list_unverified": Ui.t("Сохранение не удалось проверить. Открой плейлист заново", "Could not verify the save. Reopen the playlist"),
        "art_error": Ui.t("Выбери другое изображение до 24 МБ", "Choose another image up to 24 MB"),
        "art_failed": Ui.t("Треки сохранены. Повтори загрузку обложки", "Tracks saved. Retry the artwork upload"),
        "decode": Ui.t("Не удалось воспроизвести трек", "Unable to play this track"),
        "audio_device": Ui.t("Аудиоустройство недоступно", "Audio output unavailable")
    })
    Connections {
        target: Ui
        function onRecapCardRequested(snapshot) {
            if (root.dialogOpen) return
            recapCard.snapshot = snapshot
            recapCard.active = true
        }
        function onCommandsRequested() {
            if (!root.dialogOpen && !Player.editor.active && !Ui.visual.staging && !Ui.visual.choosing)
                commands.active = true
        }
        function onFolderRequested() { folder.open() }
        function onDownloadsRequested() { downloads.open() }
        function onFilesRequested() { files.open() }
        function onSpotifyRequested() { spotifyDialog.active = true }
        function onFeedMenu(key, x, y) {
            feedActions.key = key
            feedActions.x = x
            feedActions.y = y
            feedActions.open()
        }
        function onRowMenu(index, x, y) {
            menu.pickerOpen = false
            root.rowIndex = index
            root.trackInfo = Player.rowInfo(index)
            if (!root.trackInfo.key) return
            menu.anchorX = x
            menu.anchorY = y
            menu.open()
        }
        function onEditRequested(kind, index, initial) {
            if (kind === "track") {
                root.trackInfo = Player.rowInfo(index)
                if (!root.trackInfo.key) return
            }
            root.mode = kind
            root.initial = initial
            root.rowIndex = index
            input.text = initial
            edit.open()
            if (input.visible) { input.forceActiveFocus(); input.selectAll() }
            else if (edit.clearing) cancelEdit.forceActiveFocus(Qt.TabFocusReason)
        }
    }
    Connections {
        target: Ui.themes
        function onSaveRequested() {
            if (!root.dialogOpen) themeDialog.active = true
        }
        function onApplied(title) {
            root.likePage = ""
            openTrack.reconnect = false
            openTrack.undoTheme = true
            toastLabel.text = Ui.t("Тема «%1»", "Theme “%1”").arg(title)
            timer.restart()
        }
    }
    Loader {
        id: themeDialog
        active: false
        sourceComponent: ThemeDialog { onClosed: themeDialog.active = false }
        onLoaded: (item as ThemeDialog)?.open()
    }
    ListEditor { messages: root.messages }
    Loader {
        id: recapCard
        active: false
        property var snapshot
        sourceComponent: RecapDialog {
            snapshot: recapCard.snapshot
            onClosed: {
                recapCard.active = false
                recapCard.snapshot = null
            }
        }
        onLoaded: (item as RecapDialog)?.open()
    }
    Loader {
        id: commands
        active: false
        sourceComponent: CommandPalette {
            onClosed: {
                execute()
                commands.active = false
            }
        }
        onLoaded: (item as CommandPalette)?.open()
    }
    Loader {
        id: spotifyDialog
        active: false
        sourceComponent: SpotifyDialog {
            onClosed: spotifyDialog.active = false
        }
        onLoaded: (item as SpotifyDialog)?.open()
    }
    Loader {
        id: download
        anchors.fill: parent
        active: false
        property var selection: ({})
        sourceComponent: DownloadDialog {
            track: download.selection
            messages: root.messages
            onClosed: download.active = false
        }
        onLoaded: (item as DownloadDialog)?.open()
    }
    Native.FolderDialog { id: folder; title: Ui.addFolder; onAccepted: Player.setFolder(selectedFolder) }
    Native.FolderDialog { id: downloads; title: Ui.t("Папка загрузок","Downloads"); onAccepted: Player.setDownloads(selectedFolder) }
    Native.FileDialog {
        id: files
        fileMode: Native.FileDialog.OpenFiles
        nameFilters: [qsTr("Audio (*.mp3 *.flac *.ogg *.wav *.m4a *.aac *.opus *.wma)")]
        onAccepted: Player.addFiles(selectedFiles)
    }
    Popup {
        id: feedActions
        property string key
        margins: 8
        padding: 5
        background: PopupSurface { radius: 10 }
        contentItem: Action {
            text: Ui.t("В очередь", "Add to queue")
            symbol: "queue/queue-add"
            onClicked: {
                const index = Player.feed.indexOfKey(feedActions.key)
                if (index >= 0) Player.feed.enqueue(index)
                feedActions.close()
            }
        }
    }
    Popup {
        id: menu
        objectName: "trackContextMenu"
        Connections {
            target: Player.library
            function onModelAboutToBeReset() {
                menu.close()
                if (root.mode === "track" && root.rowIndex >= 0) edit.close()
            }
            function onRowsMoved() { menu.checkRow() }
            function onRowsInserted() { menu.checkRow() }
            function onRowsRemoved() { menu.checkRow() }
        }
        function checkRow() {
            if (root.rowIndex < 0 || (!visible && !edit.visible)) return
            if (Player.rowInfo(root.rowIndex).key === root.trackInfo.key) return
            close()
            if (root.mode === "track") edit.close()
        }
        property real anchorX: 0
        property real anchorY: 0
        property bool pickerOpen: false
        readonly property real mainWidth: 218 + Math.max(0, Math.round(160 * (Ui.scale - 1)))
        readonly property real mainX: Math.max(8, Math.min(anchorX, root.width - mainWidth - 8))
        readonly property real sideWidth: Math.min(256, Math.max(mainX - 16, root.width - mainX - mainWidth - 16))
        readonly property bool leftSide: mainX + mainWidth + sideWidth + 16 > root.width
        readonly property real mainY: Math.max(8, Math.min(anchorY, root.height - mainCard.height - 8))
        readonly property real sideY: Math.max(8, Math.min(mainY + addEntry.y, root.height - sideCard.height - 8))
        x: mainX - (pickerOpen && leftSide ? sideWidth + 8 : 0)
        y: pickerOpen ? Math.min(mainY, sideY) : mainY
        width: mainWidth + (pickerOpen ? sideWidth + 8 : 0)
        height: Math.max(mainY + mainCard.height, pickerOpen ? sideY + sideCard.height : 0) - y
        padding: 0
        focus: true
        closePolicy: Popup.CloseOnPressOutside
        Shortcut {
            sequence: "Escape"
            enabled: menu.visible
            onActivated: {
                if (menu.pickerOpen) menu.pickerOpen = false
                else menu.close()
            }
        }
        onClosed: pickerOpen = false
        Connections { target: Player; function onAccountChanged() { menu.close() } }
        transformOrigin: anchorY > y + height / 2 ?
                         (anchorX > x + width / 2 ? Popup.BottomRight : Popup.BottomLeft) :
                         (anchorX > x + width / 2 ? Popup.TopRight : Popup.TopLeft)
        enter: Transition {
            ParallelAnimation {
                NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 135 }
                NumberAnimation { property: "scale"; from: .91; to: 1; duration: Ui.reduced ? 0 : 285; easing.type: Easing.OutBack; easing.overshoot: .8 }
            }
        }
        exit: Transition {
            NumberAnimation { property: "opacity"; to: 0; duration: Ui.reduced ? 0 : 100 }
        }
        background: Item {}
        component MenuCard: PopupSurface {
            radius: Math.min(12, Ui.radius)
        }
        component MenuEntry: Action {
            id: entry
            implicitWidth: 180
            extent: 28
            property bool submenu: false
            rounding: Math.min(8, Ui.radius)
            surface: selected || visualFocus || hovered ? Ui.alpha(Ui.bright, .1) : "transparent"
            contentItem: RowLayout {
                spacing: 8
                Glyph {
                    Layout.leftMargin: 9
                    Layout.preferredWidth: 14; Layout.preferredHeight: 14
                    name: entry.symbol || "party/plus"
                    progress: entry.motion
                    pressure: entry.pressure
                    ink: entry.hovered ? Ui.bright : Ui.settingsHint
                }
                LabelText {
                    text: entry.text
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    size: 12
                    color: entry.paint
                    rightPadding: 8
                    transform: Translate { x: 2 * entry.motion }
                }
                Glyph {
                    progress: entry.motion
                    pressure: entry.pressure
                    visible: entry.submenu
                    Layout.preferredWidth: 11; Layout.preferredHeight: 11
                    Layout.rightMargin: 8
                    name: "party/back"
                    ink: Ui.settingsHint
                    rotation: entry.selected ? 270 : 180
                    Behavior on rotation { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
                }
            }
        }
        contentItem: Item {
            MouseArea { anchors.fill: parent; onClicked: menu.close() }
            MenuCard {
                id: mainCard
                x: menu.mainX - menu.x
                y: menu.mainY - menu.y
                width: menu.mainWidth
                height: entries.implicitHeight + 10
                ColumnLayout {
                    id: entries
                    anchors.fill: parent
                    anchors.margins: 5
                    spacing: 1
                    MenuEntry { Layout.fillWidth: true; symbol: "player/next"; text: Ui.t("Играть следующим","Play next"); onClicked: { Player.enqueue(root.rowIndex,true); menu.close() } }
                    MenuEntry { Layout.fillWidth: true; symbol: "queue/toggle"; text: Ui.t("В очередь","Add to queue"); onClicked: { Player.enqueue(root.rowIndex); menu.close() } }
                    MenuEntry {
                        Layout.fillWidth: true
                        symbol: root.trackInfo.liked ? "heart1" : "heart0"
                        text: root.trackInfo.liked ? Ui.t("Убрать лайк","Unlike") : Ui.t("Нравится","Like")
                        onClicked: {
                            if (Player.rowInfo(root.rowIndex).key === root.trackInfo.key) Player.toggleLike(root.rowIndex)
                            menu.close()
                        }
                    }
                    MenuEntry { Layout.fillWidth: true; symbol: "edit"; text: Ui.t("Переименовать","Rename"); onClicked: { menu.close(); Ui.editRequested("track",root.rowIndex,root.trackInfo.title) } }
                    MenuEntry { Layout.fillWidth: true; visible: !!root.trackInfo.local; symbol: "topbar/source-folder"; text: Ui.t("Открыть папку","Open folder"); onClicked: { Player.reveal(root.rowIndex); menu.close() } }
                    MenuEntry { Layout.fillWidth: true; visible: Player.source === "list"; symbol: "party/close"; text: Ui.t("Убрать из плейлиста","Remove from playlist"); onClicked: { Player.removeFromList(root.rowIndex); menu.close() } }
                    MenuEntry { Layout.fillWidth: true; visible: Player.online && !root.trackInfo.local && !Player.room.active; symbol: "wave"; text: Ui.t("Станция","Station"); onClicked: { Player.station(root.rowIndex); menu.close() } }
                    MenuEntry { Layout.fillWidth: true; visible: Player.online && !root.trackInfo.local; symbol: "player"; text: Ui.t("К артисту","View artist"); onClicked: { menu.close(); Ui.openArtist(root.rowIndex, false) } }
                    MenuEntry {
                        Layout.fillWidth: true
                        visible: Player.online && !!root.trackInfo.permalink
                        symbol: "forward"; text: Ui.t("Открыть на SoundCloud", "Open on SoundCloud")
                        onClicked: {
                            menu.close()
                            Player.openSoundCloudTrack(root.trackInfo.permalink)
                        }
                    }
                    MenuEntry {
                        objectName: "copyTrackLink"
                        Layout.fillWidth: true
                        visible: !!root.trackInfo.canCopyLink
                        symbol: "party/copy"; text: Ui.t("Скопировать ссылку", "Copy link")
                        onClicked: { Player.copyLink(root.rowIndex); menu.close() }
                    }
                    MenuEntry {
                        objectName: "downloadOriginal"
                        Layout.fillWidth: true
                        visible: Player.online && !root.trackInfo.local
                        symbol: "local"; text: Ui.t("Скачать оригинал","Download original")
                        onClicked: {
                            download.selection = root.trackInfo
                            menu.close()
                            download.active = true
                        }
                    }
                    Rectangle { Layout.fillWidth: true; implicitHeight: 1; Layout.margins: 3; color: Ui.fill }
                    MenuEntry {
                        id: addEntry
                        Layout.fillWidth: true
                        submenu: true
                        selected: menu.pickerOpen
                        text: Ui.t("Добавить в плейлист", "Add to playlist")
                        onClicked: menu.pickerOpen = !menu.pickerOpen
                    }
                }
            }
            MenuCard {
                id: sideCard
                visible: menu.pickerOpen
                x: menu.leftSide ? 0 : menu.mainWidth + 8
                y: menu.sideY - menu.y
                width: menu.sideWidth
                height: pickerHeader.implicitHeight + options.height + 10
                onVisibleChanged: if (visible && !Ui.reduced) appear.restart()
                NumberAnimation {
                    id: appear
                    target: sideCard; property: "opacity"; from: 0; to: 1; duration: 130
                }
                ColumnLayout {
                    id: pickerHeader
                    x: 5; y: 5; width: parent.width - 10
                    spacing: 1
                    MenuEntry {
                        Layout.fillWidth: true
                        text: Ui.t("Новый плейлист", "New playlist")
                        onClicked: { menu.close(); Player.editor.begin(false, "", root.rowIndex) }
                    }
                    MenuEntry {
                        Layout.fillWidth: true
                        visible: Player.online && !root.trackInfo.local
                        text: Ui.t("Новый в SoundCloud", "New on SoundCloud")
                        onClicked: { menu.close(); Player.editor.begin(true, "", root.rowIndex) }
                    }
                    MenuEntry {
                        Layout.fillWidth: true
                        visible: Player.online && !root.trackInfo.local && !!Player.listsStatus
                        enabled: Player.listsStatus !== "loading"
                        text: enabled ? Ui.t("Повторить загрузку", "Retry loading") : Ui.t("Загрузка…", "Loading…")
                        onClicked: Player.loadPlaylists()
                    }
                    Rectangle { visible: options.count > 0; Layout.fillWidth: true; implicitHeight: 1; Layout.margins: 3; color: Ui.fill }
                }
                ListView {
                    id: options
                    x: 5; y: pickerHeader.y + pickerHeader.implicitHeight
                    width: parent.width - 10
                    height: Math.min(count * 36, 234)
                    clip: true
                    currentIndex: -1
                    cacheBuffer: 0
                    boundsBehavior: Flickable.StopAtBounds
                    ScrollBar.vertical: LiquidScrollBar { view: options; width: 5; wheelStep: 72; elastic: false }
                    model: ListModel { id: choices }
                    function syncLists() {
                        if (!menu.pickerOpen) { choices.clear(); return }
                        let i = 0
                        function add(list, cloud) {
                            const row = { listKey: cloud ? list.id : list.title, remoteList: cloud,
                                          listTitle: list.title, coverUrl: list.cover || "", trackCount: Number(list.count || 0) }
                            if (i < choices.count) choices.set(i, row)
                            else choices.append(row)
                            ++i
                        }
                        if (Player.online && !root.trackInfo.local)
                            for (const list of Player.cloudLists) if (list.own) add(list, true)
                        for (const list of Player.localLists) add(list, false)
                        if (choices.count > i) choices.remove(i, choices.count - i)
                    }
                    Connections {
                        target: menu
                        function onPickerOpenChanged() { options.syncLists(); options.positionViewAtBeginning() }
                    }
                    Connections {
                        target: Player
                        function onListsChanged() { if (menu.pickerOpen) options.syncLists() }
                    }
                    delegate: Action {
                        id: choice
                        required property string listKey
                        required property bool remoteList
                        required property string listTitle
                        required property string coverUrl
                        required property int trackCount
                        property int membership: -1
                        function refresh() {
                            if (!menu.pickerOpen) return
                            membership = Player.playlistMembership(remoteList, listKey, root.trackInfo.key)
                            if (membership === -1 && remoteList) Player.requestPlaylistMembers(listKey)
                        }
                        Component.onCompleted: refresh()
                        onListKeyChanged: Qt.callLater(refresh)
                        onRemoteListChanged: Qt.callLater(refresh)
                        Connections {
                            target: Player
                            function onPlaylistMembershipChanged() { choice.refresh() }
                            function onListsChanged() { choice.refresh() }
                        }
                        width: options.width - (options.contentHeight > options.height ? 6 : 0)
                        extent: 36
                        implicitWidth: 140
                        rounding: 7
                        label: listTitle
                        flatStyle: true
                        selected: membership === 1
                        surface: selected ? Ui.alpha(Ui.accent, .1) : "transparent"
                        onClicked: {
                            if (membership === -2 && remoteList) {
                                membership = -1
                                Player.requestPlaylistMembers(listKey)
                            } else if (membership === 0 || membership === 1) {
                                Player.setPlaylistMembership(remoteList, listKey, root.rowIndex, root.trackInfo.key, membership === 0)
                            }
                        }
                        contentItem: RowLayout {
                            spacing: 7
                            Rectangle {
                                Layout.leftMargin: 8
                                Layout.preferredWidth: 14; Layout.preferredHeight: 14
                                radius: 4
                                color: choice.selected ? Ui.accent : "transparent"
                                border.color: choice.selected ? Ui.accent : Ui.alpha(Ui.ink, .3)
                                Glyph {
                                    progress: choice.motion
                                    pressure: choice.pressure
                                    visible: choice.selected
                                    anchors.centerIn: parent
                                    width: 10; height: 10
                                    name: "party/check"; ink: Ui.foreground
                                }
                                LabelText {
                                    anchors.centerIn: parent
                                    size: 10
                                    text: choice.membership === -2 ? "↻" : choice.membership === -1 || choice.membership === 2 ? "…" : ""
                                }
                            }
                            Art { Layout.preferredWidth: 26; Layout.preferredHeight: 26; radius: 6; url: choice.coverUrl }
                            LabelText { size: 12; Layout.fillWidth: true; Layout.minimumWidth: 0; text: choice.listTitle }
                            LabelText { size: 10; color: Ui.settingsHint; visible: choice.remoteList; text: "SC" }
                            LabelText { size: 11; color: Ui.settingsHint; Layout.rightMargin: 8; text: choice.trackCount }
                        }
                    }
                }
            }
        }
    }
    Popup {
        id: edit
        objectName: "editDialog"
        readonly property bool clearing: root.mode === "clearQueue" || root.mode === "clearRoomQueue" || root.mode === "clearHistory"
        readonly property bool validTarget: root.mode === "clearRoomQueue" ?
            Player.room.active && !Player.room.guest && Player.room.state.code === root.initial && Player.room.state.queue?.length > 0 :
            root.mode !== "clearQueue" || (!Player.room.active && Player.canClearQueue)
        onValidTargetChanged: if (visible && !validTarget) close()
        anchors.centerIn: parent
        width: 360
        padding: 20
        modal: true
        background: PopupSurface { radius: 16 }
        contentItem: ColumnLayout {
            spacing: 14
            LabelText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: 16
                text: root.mode === "clearRoomQueue" ? Ui.t("Очистить очередь комнаты?", "Clear the room queue?") :
                      root.mode === "clearQueue" ? Ui.t("Очистить очередь?", "Clear the queue?") :
                      root.mode === "clearHistory" ? Ui.t("Очистить историю?","Clear history?") :
                      root.mode === "publish" ? Ui.t("Создать приватную копию в SoundCloud?","Create a private copy on SoundCloud?") :
                      root.mode === "leave" ? Ui.t("Выйти из комнаты?","Leave the room?") :
                      root.mode === "deleteTheme" ? Ui.t("Удалить тему?","Delete theme?") :
                      root.mode === "delete" ? Ui.t("Удалить плейлист?","Delete playlist?") :
                      root.mode === "list" ? Ui.t("Название плейлиста","Playlist name") : Ui.t("Название трека","Track title")
            }
            LabelText {
                visible: edit.clearing
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                color: Ui.settingsHint
                text: root.mode === "clearRoomQueue" ? Ui.t("Следующие треки исчезнут из очереди у всех участников.", "Upcoming tracks will be removed for everyone in the room.") :
                      root.mode === "clearHistory" ? Ui.t("История прослушиваний и статистика за всё время будут удалены.", "This will delete your listening history and all-time statistics.") :
                      Ui.hasTrack ? Ui.t("В очереди останется только текущий трек.", "Only the current track will remain.") :
                      Ui.t("Все треки будут убраны из очереди.", "All tracks will be removed from the queue.")
            }
            Field {
                id: input
                Layout.fillWidth: true
                visible: ["track","list"].includes(root.mode)
                placeholderText: Ui.t("Название","Name")
                onAccepted: if (confirm.enabled) confirm.clicked()
            }
            RowLayout {
                Layout.alignment: Qt.AlignRight
                Action { id: cancelEdit; objectName: "cancelEdit"; text: Ui.t("Отмена","Cancel"); onClicked: edit.close() }
                Action {
                    id: confirm
                    objectName: "confirmEdit"
                    primary: true
                    enabled: edit.validTarget && (!input.visible || !!input.text.trim())
                    text: edit.clearing ? Ui.t("Очистить","Clear") : Ui.t("Подтвердить","Confirm")
                    onClicked: {
                        if (root.mode === "list") Player.saveList(input.text, root.initial)
                        if (root.mode === "track" && Player.rowInfo(root.rowIndex).key === root.trackInfo.key)
                            Player.renameTrack(root.rowIndex, input.text)
                        if (root.mode === "delete") Player.deleteList(root.initial)
                        if (root.mode === "deleteTheme") Player.deleteTheme(root.initial)
                        if (root.mode === "publish") Player.publishList(root.initial)
                        if (root.mode === "clearHistory") Player.clearHistory()
                        if ((root.mode === "clearQueue" || root.mode === "clearRoomQueue") && edit.validTarget) Player.clearQueue()
                        if (root.mode === "leave") Player.room.leave()
                        edit.close()
                    }
                }
            }
        }
    }
    Loader {
        id: verification
        active: false
        sourceComponent: SoundCloudVerification {
            onClosed: verification.active = false
        }
    }
    Connections {
        target: Player
        function onVerificationChanged(active) {
            if (active) {
                if (Ui.visual.fullScreen) Ui.visual.fullScreen = false
                verification.active = true
                verification.item?.open()
            } else {
                verification.item?.close()
            }
        }
        function onStationOpened() {
            Ui.openTrackPlayer(false)
        }
        function onTrackChanged() {
            if (root.rowIndex === -1 && Player.currentKey !== root.trackInfo.key) {
                menu.close()
                if (root.mode === "track") edit.close()
            }
        }
        function onAccountChanged() {
            root.likePage = ""
            openTrack.reconnect = false
        }
        function onLikePageAvailable(permalink) {
            openTrack.undoTheme = false
            root.likePage = permalink
            timer.restart()
        }
        function onTrackUnavailable(title) {
            openTrack.undoTheme = false
            openTrack.reconnect = false
            root.likePage = ""
            toastLabel.text = Player.failedTrackProtected
                ? Ui.t("SoundCloud не запустил защищённый трек «%1»", "SoundCloud couldn't play the protected track “%1”").arg(title)
                : Ui.t("Трек «%1» недоступен", "Track “%1” is unavailable").arg(title)
            timer.restart()
        }
        function onNotice(key) {
            openTrack.undoTheme = false
            root.likePage = ""
            openTrack.reconnect = key === "like_401" || key === "like_web_401" || key === "like_verification"
            const failure = /^like_web_(\d{3})$/.exec(key)
            if (failure) {
                const code = failure[1]
                const reason = code === "403" ? Ui.t("SoundCloud запретил изменение лайка", "SoundCloud refused the like change")
                             : code === "404" ? Ui.t("Трек недоступен для лайка", "Track unavailable for liking")
                             : Ui.t("Не удалось изменить лайк", "Couldn’t change like")
                toastLabel.text = reason + " · Web " + code
            } else toastLabel.text = root.messages[key] || Ui.t("Действие недоступно","Action unavailable")
            timer.restart()
        }
    }
    PopupSurface {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 24
        radius: 12
        width: Math.min(parent.width - 32, Math.max(toastLabel.implicitWidth, openTrack.visible ? openTrack.implicitWidth : 0) + 32)
        height: Math.max(42, toastLabel.implicitHeight + 20) + (openTrack.visible ? openTrack.height + 8 : 0)
        visible: timer.running
        LabelText {
            id: toastLabel
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.top: parent.top
            anchors.topMargin: 10
            width: parent.width - 32
            wrapMode: Text.Wrap
            horizontalAlignment: Text.AlignHCenter
        }
        Action {
            id: openTrack
            property bool reconnect: false
            property bool undoTheme: false
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 10
            visible: reconnect || !!root.likePage || (undoTheme && !!Ui.themes.previous)
            extent: 30
            text: undoTheme ? Ui.t("Отменить", "Undo") :
                  root.likePage ? Ui.t("Открыть трек на SoundCloud", "Open track on SoundCloud")
                                : Ui.t("Войти в SoundCloud заново", "Sign in to SoundCloud again")
            onClicked: {
                timer.stop()
                if (undoTheme) Ui.themes.undo()
                else if (root.likePage) Player.openSoundCloudTrack(root.likePage)
                else if (reconnect) Player.signInSoundCloud(true)
            }
        }
        Timer { id: timer; interval: root.likePage || openTrack.reconnect ? 15000 : 3000 }
    }
}
