import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

Item {
    id: root
    property int rowIndex: -1
    readonly property bool downloadOpen: download.active
    property var trackInfo: ({})
    property string likePage: ""
    property string mode: ""
    property string initial: ""
    readonly property var messages: ({
        "login": Ui.t("Сначала войди в SoundCloud", "Sign in to SoundCloud first"),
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
        function onFolderRequested() { folder.open() }
        function onDownloadsRequested() { downloads.open() }
        function onFilesRequested() { files.open() }
        function onRowMenu(index, x, y) {
            root.rowIndex = index
            root.trackInfo = Player.rowInfo(index)
            if (!root.trackInfo.key) return
            menu.anchorX = x
            menu.anchorY = y
            menu.open()
        }
        function onEditRequested(kind, index, initial) {
            root.mode = kind
            root.initial = initial
            root.rowIndex = index
            input.text = initial
            edit.open()
            if (input.visible) { input.forceActiveFocus(); input.selectAll() }
        }
    }
    ListEditor { messages: root.messages }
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
        onLoaded: item.open()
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
        id: menu
        objectName: "trackContextMenu"
        Connections {
            target: Player.library
            function onModelAboutToBeReset() {
                menu.close()
                if (root.mode === "track") edit.close()
            }
        }
        property real anchorX: 0
        property real anchorY: 0
        x: Math.max(6, Math.min(anchorX, root.width - width - 10))
        y: Math.max(6, Math.min(anchorY, root.height - height - 8))
        width: Math.min(290, root.width - 20)
        padding: 8
        height: Math.min(root.height - 32, (menuList.headerItem?.implicitHeight ?? 0) + menuList.count * 37 + 16)
        onOpened: menuList.positionViewAtBeginning()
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
        background: Rectangle {
            radius: Math.min(21, Ui.radius + 3)
            color: Ui.alpha(Ui.tint(Ui.tint(Ui.background, "#292930", .64), Ui.accent, .085),
                            Ui.clearGlass ? .82 : Ui.translucentSettings ? .91 : .99)
            border.color: Ui.alpha(Ui.bright, .17)
            Loader {
                active: Ui.clearGlass
                anchors.fill: parent
                sourceComponent: GlassSurface { corner: Math.min(21, Ui.radius + 3) }
            }
        }
        component MenuEntry: Action {
            id: entry
            implicitWidth: 180
            extent: 34
            rounding: Math.min(12, Ui.radius)
            surface: visualFocus || hovered ? Ui.alpha(Ui.bright, .1) : "transparent"
            contentItem: RowLayout {
                spacing: 11
                Glyph {
                    Layout.leftMargin: 12
                    Layout.preferredWidth: 17; Layout.preferredHeight: 17
                    name: entry.symbol || "party/plus"
                    progress: entry.motion
                    ink: entry.hovered ? Ui.bright : Ui.settingsHint
                }
                LabelText {
                    text: entry.text
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    size: 13
                    color: entry.paint
                    rightPadding: 8
                    transform: Translate { x: 3 * entry.motion }
                }
            }
            transform: Translate { y: menuScroll.displacement(entry.y + entry.height / 2) }
        }
        contentItem: ListView {
            id: menuList
            currentIndex: -1
            reuseItems: true
            spacing: 3
            // Instantiate only entries near the viewport. Never build a
            // button for every playlist while the context menu is closed.
            model: {
                if (!menu.visible) return []
                const rows = []
                if (Player.online && !root.trackInfo.local)
                    for (const list of Player.cloudLists)
                        if (list.own) rows.push({ id: list.id, title: list.title, online: true })
                for (const name of Player.playlists)
                    rows.push({ id: name, title: name, online: false })
                return rows
            }
            delegate: MenuEntry {
                required property var modelData
                width: menuList.width
                text: (modelData.online ? "SC · " : "") + modelData.title
                onClicked: {
                    if (modelData.online) Player.editor.begin(true, modelData.id, root.rowIndex)
                    else Player.addToList(modelData.id, root.rowIndex)
                    menu.close()
                }
            }
            boundsBehavior: Flickable.StopAtBounds
            ScrollBar.vertical: LiquidScrollBar { id: menuScroll; view: menuList; wheelStep: 76; width: 7 }
            clip: true
            header: ColumnLayout {
                width: menuList.width
                spacing: 3
                RowLayout {
                    Layout.fillWidth: true
                    Layout.margins: 6
                    spacing: 11
                    Art {
                        Layout.preferredWidth: 40; Layout.preferredHeight: 40
                        url: root.trackInfo.cover || ""
                        radius: 9
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        spacing: 2
                        LabelText { text: root.trackInfo.title || ""; font.weight: Font.Bold; Layout.fillWidth: true; Layout.minimumWidth: 0 }
                        LabelText { text: root.trackInfo.artist || ""; color: Ui.settingsHint; size: 12; Layout.fillWidth: true; Layout.minimumWidth: 0 }
                    }
                }
                Rectangle { Layout.fillWidth: true; implicitHeight: 1; color: Ui.fill }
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
            }
        }
    }
    Popup {
        id: edit
        anchors.centerIn: parent
        width: 360
        padding: 20
        modal: true
        background: Rectangle { radius: 16; color: Ui.popup }
        contentItem: ColumnLayout {
            spacing: 14
            LabelText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                size: 16
                text: root.mode === "clearHistory" ? Ui.t("Очистить историю?","Clear history?") :
                      root.mode === "publish" ? Ui.t("Создать приватную копию в SoundCloud?","Create a private copy on SoundCloud?") :
                      root.mode === "leave" ? Ui.t("Выйти из комнаты?","Leave the room?") :
                      root.mode === "deleteTheme" ? Ui.t("Удалить тему?","Delete theme?") :
                      root.mode === "delete" ? Ui.t("Удалить плейлист?","Delete playlist?") :
                      root.mode === "list" ? Ui.t("Название плейлиста","Playlist name") : Ui.t("Название трека","Track title")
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
                Action { text: Ui.t("Отмена","Cancel"); onClicked: edit.close() }
                Action {
                    id: confirm
                    primary: true
                    enabled: !input.visible || !!input.text.trim()
                    text: Ui.t("Подтвердить","Confirm")
                    onClicked: {
                        if (root.mode === "list") Player.saveList(input.text, root.initial)
                        if (root.mode === "track") Player.renameTrack(root.rowIndex, input.text)
                        if (root.mode === "delete") Player.deleteList(root.initial)
                        if (root.mode === "deleteTheme") Player.deleteTheme(root.initial)
                        if (root.mode === "publish") Player.publishList(root.initial)
                        if (root.mode === "clearHistory") Player.clearHistory()
                        if (root.mode === "leave") Player.room.leave()
                        edit.close()
                    }
                }
            }
        }
    }
    Connections {
        target: Player
        function onStationOpened() {
            Ui.collapsed = null
            Ui.panelName = "tracks"
            Ui.navigate("player")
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
            root.likePage = permalink
            timer.restart()
        }
        function onNotice(key) {
            root.likePage = ""
            openTrack.reconnect = key === "like_401" || key === "like_web_401"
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
    Rectangle {
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.bottom: parent.bottom
        anchors.bottomMargin: 24
        radius: 12
        color: Ui.popup
        width: Math.min(parent.width - 32, toastLabel.implicitWidth + 32)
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
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            anchors.bottomMargin: 10
            visible: reconnect || !!root.likePage
            extent: 30
            text: root.likePage ? Ui.t("Открыть трек на SoundCloud", "Open track on SoundCloud")
                                : Ui.t("Войти в SoundCloud заново", "Sign in to SoundCloud again")
            onClicked: {
                timer.stop()
                if (root.likePage) Player.openSoundCloudTrack(root.likePage)
                else if (reconnect) Player.signInSoundCloud(true)
            }
        }
        Timer { id: timer; interval: root.likePage ? 9000 : 3000 }
    }
}
