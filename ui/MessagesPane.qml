import QtQuick
import QtQuick.Controls.Basic
import SeWer

FocusScope {
    id: root
    readonly property ChatSession session: Ui.chats
    readonly property real limit: Math.min(360, width * 0.43)
    readonly property real gap: 12
    property real reveal: Ui.reduced ? 1 : 0
    property bool findingPeople: false
    property int peopleRequest: 0
    property var peopleResults: []
    property string peopleError: ""
    Component.onCompleted: if (!Ui.reduced) appear.start()
    NumberAnimation {
        id: appear
        target: root; property: "reveal"; to: 1
        duration: 310; easing.type: Easing.OutCubic
    }
    opacity: reveal
    transform: Translate { y: 12 * (1 - root.reveal) }

    Timer {
        id: peopleDelay
        interval: 260
        onTriggered: root.searchPeople()
    }

    DockMotion {
        id: swipe
        width: root.width
        available: root.enabled
        leftSide: root.session.onLeft
        onDockRequested: side => root.session.onLeft = side === "left"
    }

    MessageThread {
        id: thread
        objectName: "messageThread"
        x: (people.width + root.gap) * (1 - swipe.position)
        width: root.width - people.width - root.gap
        height: root.height
        session: root.session
        scale: Ui.reduced ? 1 : 1 - 0.025 * swipe.tension
    }

    MouseArea {
        objectName: "chatResize"
        width: root.gap; height: parent.height
        x: root.session.onLeft ? people.width : thread.width
        enabled: !swipe.moving
        hoverEnabled: true
        cursorShape: Qt.SizeHorCursor
        property real startWidth
        property real startX
        onPressed: mouse => {
            startWidth = people.width
            startX = mapToItem(root, mouse.x, 0).x
        }
        onPositionChanged: mouse => {
            if (!pressed) return
            const dx = mapToItem(root, mouse.x, 0).x - startX
            root.session.paneWidth = Math.round(Math.max(208, Math.min(root.limit,
                startWidth + (root.session.onLeft ? dx : -dx))))
        }
        onDoubleClicked: root.session.paneWidth = 260
        Rectangle {
            anchors.centerIn: parent
            width: 3; height: 38; radius: 2
            color: Ui.bright
            opacity: parent.pressed ? 0.75 : parent.containsMouse ? 0.36 : 0
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 140 } }
        }
    }

    FoldDock {
        id: people
        objectName: "chatPeople"
        width: Math.min(root.limit, root.session.paneWidth)
        height: parent.height
        x: (root.width - width) * swipe.position
        motion: swipe
        onLeft: root.session.onLeft
        room: false
        reveal: 1
        Rectangle {
            anchors.fill: parent
            color: Ui.clearGlass ? Ui.settingsWell : Ui.panel
            radius: Ui.radius
            PanelGrip {
                id: grip
                objectName: "chatGrip"
                Accessible.name: Ui.t("Переместить чаты", "Move chats")
                width: parent.width
                visible: true
                allowBottom: false
                motion: swipe
            }
            LabelText {
                id: title
                anchors { left: parent.left; leftMargin: 17; right: newChat.left; rightMargin: 5;
                          verticalCenter: newChat.verticalCenter }
                text: root.findingPeople ? Ui.t("Новый чат", "New chat") : Ui.t("Чаты", "Chats")
                size: root.findingPeople ? 18 : 22
                font.weight: Font.ExtraBold
            }
            Action {
                id: newChat
                objectName: "chatNew"
                anchors { right: parent.right; rightMargin: 12; top: grip.bottom }
                extent: 32
                iconSize: 15
                symbol: root.findingPeople ? "queue/queue-close" : "party/plus"
                text: !root.findingPeople && people.width >= 215 ? Ui.t("Новый чат", "New chat") : ""
                label: root.findingPeople ? Ui.t("Вернуться к чатам", "Back to chats") : Ui.t("Новый чат", "New chat")
                enabled: !!root.session.account
                onClicked: root.showPeople(!root.findingPeople)
            }
            TextField {
                id: search
                objectName: "chatSearch"
                anchors { left: parent.left; right: parent.right; margins: 12; top: newChat.bottom; topMargin: 8 }
                height: 36
                color: Ui.ink
                selectedTextColor: Ui.foreground
                selectionColor: Ui.accent
                font.family: Ui.family; font.pixelSize: Math.round(13 * Ui.scale)
                leftPadding: 35; rightPadding: erase.visible ? 34 : 9
                placeholderText: root.findingPeople ? Ui.t("Ник в SoundCloud", "SoundCloud username")
                    : Ui.t("Поиск по чатам", "Search chats")
                placeholderTextColor: Ui.muted
                Accessible.name: placeholderText
                background: Rectangle {
                    color: Ui.fill; radius: 12
                    border.color: search.activeFocus ? Ui.alpha(Ui.accent, 0.55) : "transparent"
                }
                Glyph {
                    anchors { left: parent.left; leftMargin: 10; verticalCenter: parent.verticalCenter }
                    width: 17; height: 17
                    name: "topbar/search"; ink: Ui.muted
                }
                Action {
                    id: erase
                    visible: !!search.text
                    anchors { right: parent.right; verticalCenter: parent.verticalCenter }
                    extent: 32; iconSize: 14; flatStyle: true
                    symbol: "player/search-clear"
                    label: Ui.t("Очистить", "Clear")
                    onClicked: { search.clear(); search.forceActiveFocus() }
                }
                onTextChanged: if (root.findingPeople) root.schedulePeopleSearch()
                onAccepted: if (contacts.count) root.openContact(contacts.model[0])
                Keys.onEscapePressed: {
                    if (text) clear()
                    else if (root.findingPeople) root.showPeople(false)
                    else Ui.toggleMessages()
                }
            }
            ListView {
                id: contacts
                objectName: "chatContacts"
                anchors { top: search.bottom; bottom: parent.bottom; left: parent.left; right: parent.right; margins: 8 }
                clip: true
                spacing: 3
                boundsBehavior: Flickable.StopAtBounds
                readonly property string query: search.text.trim().toLowerCase()
                model: root.findingPeople ? root.peopleResults : root.session.threads.filter(
                    t => t.nickname.toLowerCase().includes(query) || t.handle.toLowerCase().includes(query))
                footer: Item {
                    width: contacts.width
                    height: more.visible ? more.height + 8 : 0
                    Action {
                        id: more
                        anchors.horizontalCenter: parent.horizontalCenter
                        visible: !root.findingPeople && !!root.session.account && (root.session.nextChats >= 0 ||
                                 (!!root.session.listError && contacts.count > 0))
                        enabled: !root.session.listRequest && !Player.signingIn
                        text: root.session.listError === "expired" ? Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
                            : root.session.listError ? Ui.t("Повторить", "Retry") : Ui.t("Ещё чаты", "More chats")
                        label: text
                        flatStyle: true
                        onClicked: root.loadChats()
                    }
                }
                ScrollBar.vertical: LiquidScrollBar {
                    id: contactsScroll
                    view: contacts
                    policy: ScrollBar.AlwaysOff
                }
                delegate: ItemDelegate {
                    id: contact
                    transform: Translate { y: contactsScroll.displacement(contact.y + contact.height / 2) }
                    required property var modelData
                    readonly property bool chosen: root.session.current === modelData
                    readonly property bool draft: !chosen && !!modelData.draft?.trim()
                    readonly property var last: modelData.latest ?? ({})
                    objectName: (root.findingPeople ? "chatPerson" : "chatContact") + modelData.peer
                    width: contacts.width
                    height: Math.max(62, Math.round(54 * Ui.scale))
                    padding: 9
                    hoverEnabled: true
                    Accessible.name: modelData.nickname
                    onClicked: root.openContact(modelData)
                    background: Rectangle {
                        radius: 14
                        color: contact.chosen ? Ui.selected : contact.hovered ? Ui.hover : "transparent"
                        border.color: contact.visualFocus ? Ui.ink : contact.chosen ? Ui.alpha(Ui.accent, .12) : "transparent"
                        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 140 } }
                    }
                    contentItem: Item {
                        ChatAvatar {
                            id: avatar
                            anchors.verticalCenter: parent.verticalCenter
                            nickname: contact.modelData.nickname
                            avatarUrl: contact.modelData.avatar
                            scale: Ui.reduced ? 1 : contact.down ? .92 : contact.hovered ? 1.06 : 1
                            Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutBack } }
                        }
                        LabelText {
                            id: time
                            anchors { right: parent.right; verticalCenter: name.verticalCenter }
                            text: contact.last.stamp
                                ? Qt.formatTime(new Date(contact.last.stamp), "hh:mm") : ""
                            size: 10; color: Ui.muted
                        }
                        LabelText {
                            id: name
                            anchors { left: avatar.right; leftMargin: 11; right: time.left; rightMargin: 5; bottom: parent.verticalCenter }
                            text: contact.modelData.nickname
                            font.weight: Font.Bold; size: 14
                        }
                        Rectangle {
                            id: unread
                            anchors { right: parent.right; verticalCenter: preview.verticalCenter }
                            width: visible ? 8 : 0
                            height: 8; radius: 4
                            color: Ui.bright
                            visible: !!contact.modelData.unread
                        }
                        LabelText {
                            id: preview
                            anchors { left: name.left; right: unread.left; rightMargin: unread.visible ? 6 : 0; top: parent.verticalCenter; topMargin: 2 }
                            text: root.findingPeople ? (contact.modelData.handle ? "@" + contact.modelData.handle : "")
                                : (contact.draft ? Ui.t("Черновик · ", "Draft · ") + contact.modelData.draft
                                   : (contact.last.mine ? Ui.t("Вы · ", "You · ") : "") +
                                     (contact.last.body ?? "")).replace(/\s+/g, " ")
                            color: contact.draft ? Ui.bright : Ui.muted
                            size: 12
                        }
                    }
                }
            }
            Column {
                visible: !contacts.count
                width: contacts.width - 16
                anchors.centerIn: contacts
                spacing: 10
                LabelText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    wrapMode: Text.Wrap
                    color: Ui.muted
                    text: root.findingPeople ? root.peopleStatus()
                        : !root.session.account ? Ui.t("Войди, чтобы открыть чаты", "Sign in to open chats")
                        : root.session.listRequest ? Ui.t("Загрузка чатов…", "Loading chats…")
                        : root.session.listError ? root.session.errorText(root.session.listError, false)
                        : search.text ? Ui.t("Чатов не найдено", "No chats found")
                        : Ui.t("Диалогов пока нет", "No conversations yet")
                }
                Action {
                    anchors.horizontalCenter: parent.horizontalCenter
                    visible: root.findingPeople ? !!root.peopleError && !root.peopleRequest
                        : (!root.session.account || !!root.session.listError) && !root.session.listRequest
                    enabled: !Player.signingIn
                    text: !root.session.account || (root.findingPeople ? root.peopleError : root.session.listError) === "expired"
                        ? Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
                        : Ui.t("Повторить", "Retry")
                    label: text
                    flatStyle: true
                    onClicked: {
                        if (!root.findingPeople) root.loadChats()
                        else if (root.peopleError === "expired") Player.signInSoundCloud(false)
                        else root.searchPeople()
                    }
                }
            }
        }
    }

    function showPeople(show: bool) {
        findingPeople = show
        search.clear()
        schedulePeopleSearch()
        search.forceActiveFocus()
    }

    function schedulePeopleSearch() {
        peopleDelay.stop()
        peopleRequest = 0
        peopleResults = []
        peopleError = ""
        if (findingPeople && session.account && search.text.trim().replace(/^@/, "")) peopleDelay.start()
    }

    function searchPeople() {
        if (!findingPeople || !session.account) return
        peopleError = ""
        peopleRequest = Player.nextChatRequest()
        Player.findChatPeople(peopleRequest, search.text)
    }

    function peopleStatus(): string {
        if (peopleDelay.running || peopleRequest) return Ui.t("Ищем людей…", "Searching people…")
        if (peopleError === "expired" || peopleError === "limited") return session.errorText(peopleError, false)
        if (peopleError) return Ui.t("Не удалось найти людей", "Could not search for people")
        return search.text.trim().replace(/^@/, "") ? Ui.t("Никого не нашли", "No people found")
            : Ui.t("Введи ник в SoundCloud", "Enter a SoundCloud username")
    }

    function openContact(contact) {
        if (findingPeople) {
            session.openPerson(contact)
            showPeople(false)
        } else {
            session.select(contact)
        }
        thread.focusComposer()
    }
    Connections {
        target: Player
        function onChatPeopleFound(request, rows, error) {
            if (request !== root.peopleRequest) return
            root.peopleRequest = 0
            root.peopleResults = rows
            root.peopleError = error
        }
        function onAccountChanged() {
            if (root.findingPeople) root.showPeople(false)
        }
    }
    function loadChats() {
        if (!session.account || session.listError === "expired") Player.signInSoundCloud(false)
        else session.loadChats(session.listError ? session.listOffset : session.nextChats)
    }
    Connections {
        target: Ui
        function onSearchRequested() {
            if (Ui.page === "messages") {
                search.forceActiveFocus()
                search.selectAll()
            }
        }
    }
}
