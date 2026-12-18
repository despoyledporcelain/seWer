import QtQuick
import SeWer

QtObject {
    id: session
    required property bool active
    required property string account

    property bool onLeft: true
    property int paneWidth: 260
    property var threads: []
    property QtObject current
    property bool following: true
    property int newMessages: 0

    readonly property ListModel history: ListModel {}
    property bool ready: false
    property int listRequest: 0
    property int historyRequest: 0
    property int listOffset: 0
    property int historyOffset: 0
    property int nextChats: -1
    property int nextMessages: -1
    property bool pagedChats: false
    property bool pagedHistory: false
    property bool reloadHistory: false
    property string listError: ""
    property string historyError: ""
    property var seenMessages: Object.create(null)
    signal messageSent(string peer)
    signal historyOpened()

    Component.onCompleted: {
        ready = true
        refresh()
    }
    onActiveChanged: if (ready && active) refresh()
    onAccountChanged: {
        if (!ready) return
        select(null)
        const old = threads
        threads = []
        for (const chat of old) chat.destroy()
        listRequest = 0
        listOffset = 0
        nextChats = -1
        pagedChats = false
        listError = ""
        refresh()
    }

    readonly property Connections playerEvents: Connections {
        target: Player

        function onChatPageLoaded(request, rows, next, error) {
            if (request === session.listRequest) {
                session.listRequest = 0
                session.listError = error
                if (!error) session.updateThreads(rows, next)
            } else if (request === session.historyRequest) {
                session.finishHistory(rows, next, error)
            }
        }

        function onChatMessageSent(request, peer, message, error) {
            const chat = session.threads.find(item => item.peer === peer)
            if (!chat || chat.sendRequest !== request) return
            chat.sendRequest = 0
            chat.sendError = error
            if (!error && chat.draft === chat.sending) chat.draft = ""
            chat.sending = ""
            if (!error) {
                chat.provisional = false
                if (message.messageId) {
                    if (!chat.latest.stamp || message.stamp >= chat.latest.stamp) chat.latest = message
                    if (session.current === chat) session.mergeHistory([message], true, false)
                }
                session.messageSent(peer)
            }
            if (!error || error === "network" || error === "unverified") {
                if (session.current === chat) {
                    if (session.historyRequest) session.reloadHistory = true
                    else session.loadHistory(0)
                }
                session.loadChats(0)
            }
        }

        function onChatSiteClosed() {
            session.refresh()
        }

        function onChatRead(request, peer, error) {
            const chat = session.threads.find(item => item.peer === peer)
            if (!chat || chat.readRequest !== request) return
            chat.readRequest = 0
            if (!error) {
                chat.lastReadMessage = chat.markingRead
                if (chat.latest.messageId === chat.lastReadMessage) chat.unread = false
            }
            chat.markingRead = ""
        }

        function onSigningInChanged() {
            if (!Player.signingIn && !Player.sessionState &&
                    (session.listError === "expired" || session.historyError === "expired"))
                session.refresh()
        }
    }

    readonly property Connections appEvents: Connections {
        target: Qt.application
        function onStateChanged() {
            if (Qt.application.state === Qt.ApplicationActive) session.refresh()
        }
    }

    readonly property Timer refreshTimer: Timer {
        interval: 30000
        repeat: true
        running: session.active && !!session.account && Qt.application.state === Qt.ApplicationActive
        onTriggered: session.refresh()
    }

    readonly property Component conversation: Component {
        QtObject {
            required property string peer
            property string nickname
            property string avatar
            property string handle
            property bool provisional: false
            property bool unread: false
            property var latest: ({})
            property string draft: ""
            property string sending: ""
            property int sendRequest: 0
            property string sendError: ""
            property string markingRead: ""
            property string lastReadMessage: ""
            property int readRequest: 0
        }
    }

    function refresh() {
        if (!ready || !active || !account) return
        loadChats(0)
        if (current) loadHistory(0)
    }

    function loadChats(offset: int) {
        if (!active || !account || listRequest || offset < 0) return
        listOffset = offset
        listError = ""
        listRequest = Player.nextChatRequest()
        Player.loadChatPage(listRequest, "", offset)
    }

    function updateThreads(rows, next: int) {
        const previous = threads
        const indexed = new Map(previous.map(chat => [chat.peer, chat]))
        const updated = []
        for (const row of rows) {
            let chat = indexed.get(row.peer)
            if (!chat) {
                chat = conversation.createObject(session, { peer: row.peer })
                indexed.set(row.peer, chat)
            }
            chat.nickname = row.nickname || Ui.t("Пользователь SoundCloud", "SoundCloud user")
            chat.avatar = row.avatar
            if (row.handle) chat.handle = row.handle
            chat.provisional = false
            if (!chat.latest.stamp || (row.latest.stamp ?? 0) >= chat.latest.stamp) {
                chat.unread = row.unread && row.latest.messageId !== chat.lastReadMessage
                chat.latest = row.latest
            }
            if (!updated.includes(chat)) updated.push(chat)
        }
        // Keep loaded pages and conversations with a draft when the first page changes.
        const loaded = listOffset
            ? previous.concat(updated.filter(chat => !previous.includes(chat)))
            : updated.concat(previous.filter(chat => !updated.includes(chat) &&
                  (pagedChats || chat === current || chat.draft || chat.sending)))
        if (loaded.length !== previous.length || loaded.some((chat, i) => chat !== previous[i])) {
            threads = loaded
            for (const chat of previous) if (!loaded.includes(chat)) chat.destroy()
        }
        if (listOffset || !pagedChats) nextChats = next
        if (listOffset) pagedChats = true
        markCurrentRead()
    }

    function select(chat: QtObject) {
        if (current === chat) return
        current = chat
        following = true
        newMessages = 0
        historyRequest = 0
        historyOffset = 0
        nextMessages = -1
        pagedHistory = false
        reloadHistory = false
        historyError = ""
        history.clear()
        seenMessages = Object.create(null)
        if (chat) loadHistory(0)
    }

    function openPerson(person) {
        let chat = threads.find(item => item.peer === person.peer)
        if (!chat) {
            chat = conversation.createObject(session, {
                peer: person.peer, nickname: person.nickname, avatar: person.avatar,
                handle: person.handle, provisional: true
            })
            threads = [chat, ...threads]
        }
        select(chat)
    }

    function loadHistory(offset: int) {
        if (!active || !current || historyRequest || offset < 0) return
        historyOffset = offset
        historyError = ""
        historyRequest = Player.nextChatRequest()
        Player.loadChatPage(historyRequest, current.peer, offset)
    }

    function finishHistory(rows, next: int, error: string) {
        historyRequest = 0
        historyError = current?.provisional && !historyOffset && error === "unavailable" ? "" : error
        if (!error) {
            const initial = !history.count
            mergeHistory(rows, !initial && !historyOffset && following, !initial && !historyOffset && !following)
            if (rows.length) {
                current.provisional = false
                if (initial) historyOpened()
            }
            if (historyOffset || !pagedHistory) nextMessages = next
            if (historyOffset) pagedHistory = true
            markCurrentRead()
        }
        if (reloadHistory) {
            reloadHistory = false
            loadHistory(0)
        }
    }

    function mergeHistory(rows, animate: bool, countNew: bool) {
        const latestStamp = history.count ? history.get(0).stamp : 0
        let index = 0
        for (const message of rows) {
            if (seenMessages[message.messageId]) continue
            while (index < history.count && history.get(index).stamp >= message.stamp) ++index
            const body = message.body || Ui.t("Сообщение без текста", "Message without text")
            const fresh = animate && message.stamp >= latestStamp
            history.insert(index, { body, mine: message.mine, stamp: message.stamp, joined: false, fresh })
            seenMessages[message.messageId] = true
            updateGrouping(index - 1)
            updateGrouping(index)
            ++index
            if (countNew && message.stamp >= latestStamp) ++newMessages
        }
    }

    function updateGrouping(index: int) {
        if (index < 0 || index >= history.count) return
        const message = history.get(index)
        const older = index + 1 < history.count ? history.get(index + 1) : null
        history.setProperty(index, "joined", !!older && older.mine === message.mine &&
                            message.stamp - older.stamp < 120000)
    }

    function markCurrentRead() {
        const chat = current
        if (!active || !following || !history.count || !chat?.unread || chat.markingRead ||
                !chat.latest.messageId || !seenMessages[chat.latest.messageId]) return
        chat.markingRead = chat.latest.messageId
        chat.readRequest = Player.nextChatRequest()
        Player.markChatRead(chat.readRequest, chat.peer)
    }

    function send(text: string): bool {
        const chat = current
        if (!chat || chat.sending || !text.trim() || text.trim().length > 1000) return false
        chat.sendError = ""
        chat.sending = text
        chat.sendRequest = Player.nextChatRequest()
        Player.sendChatMessage(chat.sendRequest, chat.peer, text)
        return true
    }

    function errorText(error: string, sending: bool): string {
        if (error === "expired" || error === "login")
            return Ui.t("Войди в SoundCloud снова", "Sign in to SoundCloud again")
        if (error === "limited")
            return Ui.t("SoundCloud ограничил запросы. Попробуй позже.", "SoundCloud is rate limiting requests. Try again later.")
        if (error === "denied")
            return Ui.t("SoundCloud отклонил запрос", "SoundCloud declined the request")
        if (error === "chat_web")
            return Ui.t("SoundCloud отклонил отправку из seWer", "SoundCloud declined sending from seWer")
        if (error === "chat_email")
            return Ui.t("Подтверди почту в SoundCloud, чтобы отправлять сообщения",
                        "Confirm your email on SoundCloud before sending messages")
        if (error === "chat_privacy")
            return Ui.t("Собеседник принимает сообщения только от тех, на кого подписан",
                        "The recipient only accepts messages from users they follow")
        if (error === "chat_recipient")
            return Ui.t("SoundCloud не нашёл получателя", "SoundCloud could not find the recipient")
        if (error === "chat_format")
            return Ui.t("Не удалось разобрать ответ SoundCloud", "Could not read the SoundCloud response")
        if (sending && (error === "unverified" || error === "network"))
            return Ui.t("Отправка не подтверждена. Проверь переписку перед повтором.", "Delivery unconfirmed. Check the conversation before retrying.")
        return sending ? Ui.t("Не удалось отправить сообщение", "Could not send message")
                       : Ui.t("Не удалось загрузить сообщения", "Could not load messages")
    }
}
