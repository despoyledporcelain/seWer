import QtQuick
import QtQuick.Controls.Basic
import SeWer

Rectangle {
    id: root
    required property ChatSession session
    readonly property QtObject chat: session.current
    readonly property bool canSend: !!chat && !chat.sending && !!input.text.trim() &&
                                    input.text.trim().length <= 1000
    color: Ui.clearGlass ? Ui.settingsWell : Ui.panel
    radius: Ui.radius

    function focusComposer() {
        history.positionViewAtBeginning()
        if (chat) input.forceActiveFocus()
    }
    function send() {
        if (canSend && !input.inputMethodComposing && session.send(input.text)) focusComposer()
    }
    function handleReturn(event) {
        event.accepted = !(event.modifiers & Qt.ShiftModifier) && !input.inputMethodComposing
        if (event.accepted) send()
    }

    onChatChanged: Qt.callLater(() => {
        history.positionViewAtBeginning()
    })
    Connections {
        target: root.session
        function onHistoryOpened() {
            history.positionViewAtBeginning()
            if (root.session.active && !Ui.reduced) changeThread.restart()
        }
        function onMessageSent(peer) {
            if (root.session.active && root.chat?.peer === peer && !Ui.reduced) launch.restart()
        }
    }

    Item {
        id: header
        width: parent.width; height: 70
        ChatAvatar {
            id: portrait
            anchors { verticalCenter: parent.verticalCenter; left: parent.left; leftMargin: 18 }
            visible: !!root.chat
            nickname: root.chat?.nickname ?? ""
            avatarUrl: root.chat?.avatar ?? ""
        }
        LabelText {
            id: nick
            anchors { left: portrait.right; leftMargin: 12; right: close.left; rightMargin: 8;
                      bottom: parent.verticalCenter; bottomMargin: -1 }
            font.weight: Font.ExtraBold; size: 16
            text: root.chat?.nickname ?? ""
        }
        LabelText {
            anchors { left: nick.left; right: nick.right; top: nick.bottom }
            size: 12; color: Ui.muted
            text: !root.chat ? ""
                : root.chat.sending ? Ui.t("Отправка…", "Sending…")
                : root.chat.sendError ? root.session.errorText(root.chat.sendError, true)
                : input.text.trim().length > 1000 ? Ui.t("Максимум 1000 символов", "Maximum 1000 characters")
                : ""
            wrapMode: Text.Wrap
        }
        Action {
            id: close
            anchors { right: parent.right; rightMargin: 15; verticalCenter: parent.verticalCenter }
            label: Ui.t("Закрыть сообщения", "Close messages")
            flatStyle: true
            symbol: "topbar/window-close"; iconSize: 17; extent: 32
            onClicked: Ui.toggleMessages()
        }
        Rectangle {
            anchors { left: parent.left; leftMargin: 16; right: parent.right; rightMargin: 16; bottom: parent.bottom }
            height: 1; color: "#12ffffff"
        }
    }

    ListView {
        id: history
        objectName: "chatHistory"
        anchors { left: parent.left; right: parent.right; top: header.bottom; topMargin: 6;
                  bottom: deliveryHelp.top; bottomMargin: 10 }
        verticalLayoutDirection: ListView.BottomToTop
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        currentIndex: -1
        model: root.session.history
        property real enterOffset: 0
        transform: Translate { y: history.enterOffset }
        ParallelAnimation {
            id: changeThread
            NumberAnimation {
                target: history; property: "opacity"
                from: .6; to: 1; duration: 175; easing.type: Easing.OutCubic
            }
            NumberAnimation {
                target: history; property: "enterOffset"
                from: 8; to: 0; duration: 275
                easing.type: Easing.OutBack
                easing.overshoot: 0.7
            }
        }
        onAtYEndChanged: if (root.chat && root.session.active) {
            root.session.following = atYEnd
            if (atYEnd) {
                root.session.newMessages = 0
                root.session.markCurrentRead()
            }
        }
        delegate: ChatBubble {
            id: entry
            width: history.width
            readonly property real shift: historyScroll.displacement(y + height / 2)
            transform: Translate { y: entry.shift }
            readonly property real edge: Math.min(42, height)
            opacity: Math.max(0, Math.min(1, (y + shift - history.contentY + height - edge * .3) / (edge * .7)))
        }
        ScrollBar.vertical: LiquidScrollBar {
            id: historyScroll
            view: history
            policy: ScrollBar.AlwaysOff
        }
    }
    LabelText {
        anchors.centerIn: history
        width: Math.max(0, history.width - 32)
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        visible: !history.count
        color: Ui.muted
        text: !root.chat ? Ui.t("Выбери диалог", "Choose a conversation")
            : root.session.historyRequest ? Ui.t("Загрузка переписки…", "Loading conversation…")
            : root.session.historyError ? root.session.errorText(root.session.historyError, false)
            : Ui.t("Сообщений пока нет", "No messages yet")
    }
    Action {
        anchors { horizontalCenter: history.horizontalCenter; top: history.top }
        visible: !!root.chat && !root.session.historyRequest &&
                 (!!root.session.historyError || (history.atYBeginning && root.session.nextMessages >= 0))
        enabled: !Player.signingIn
        surface: Ui.popup
        text: root.session.historyError === "expired" ? Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
            : root.session.historyError ? Ui.t("Повторить", "Retry") : Ui.t("Ранние сообщения", "Older messages")
        label: text
        onClicked: {
            if (root.session.historyError === "expired") Player.signInSoundCloud(false)
            else root.session.loadHistory(root.session.historyError ? root.session.historyOffset : root.session.nextMessages)
        }
    }
    Action {
        anchors { right: history.right; rightMargin: 18; bottom: history.bottom; bottomMargin: 4 }
        objectName: "chatLatest"
        visible: !history.atYEnd && history.contentHeight > history.height
        surface: Ui.popup
        text: (root.session.newMessages ? root.session.newMessages + "  " : "") + "↓"
        textSize: 17
        label: Ui.t("К новым сообщениям", "Jump to latest")
        extent: 34; rounding: 17
        onClicked: root.focusComposer()
    }

    Item {
        id: deliveryHelp
        anchors { left: parent.left; right: parent.right; bottom: composer.top }
        height: openOnSite.visible ? openOnSite.height + 8 : 0
        Action {
            id: openOnSite
            anchors.horizontalCenter: parent.horizontalCenter
            visible: !!root.chat && ["chat_web", "denied", "network", "unverified"].includes(root.chat.sendError)
            enabled: !Player.signingIn
            text: Ui.t("Открыть на SoundCloud", "Open on SoundCloud")
            label: text
            onClicked: Player.openChatOnSoundCloud(root.chat.peer, root.chat.handle, root.chat.provisional)
        }
    }

    Rectangle {
        id: composer
        anchors { left: parent.left; right: parent.right; bottom: parent.bottom; margins: 14 }
        visible: !!root.chat
        radius: 25
        height: visible ? Math.max(50, Math.min(120, input.implicitHeight + 20)) : 0
        color: Ui.clearGlass ? Ui.settingsWell : "#0fffffff"
        border.color: input.activeFocus ? Ui.alpha(Ui.accent, .46) : "#14ffffff"
        Behavior on border.color { ColorAnimation { duration: Ui.reduced ? 0 : 140 } }
        Flickable {
            anchors { left: parent.left; leftMargin: 18; right: sendButton.left; rightMargin: 8; verticalCenter: parent.verticalCenter }
            height: Math.min(input.implicitHeight, composer.height - 20)
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            TextArea.flickable: TextArea {
                id: input
                objectName: "chatInput"
                background: null
                padding: 0
                font.family: Ui.family; font.pixelSize: Math.round(14 * Ui.scale)
                color: Ui.ink
                selectedTextColor: Ui.foreground
                selectionColor: Ui.accent
                wrapMode: TextEdit.Wrap
                textFormat: TextEdit.PlainText
                placeholderText: Ui.t("Написать сообщение…", "Write a message…")
                Accessible.name: placeholderText
                placeholderTextColor: Ui.muted
                text: root.chat?.draft ?? ""
                onTextChanged: if (root.chat) root.chat.draft = text
                Keys.onReturnPressed: event => root.handleReturn(event)
                Keys.onEnterPressed: event => root.handleReturn(event)
                Keys.onEscapePressed: Ui.toggleMessages()
            }
        }
        Action {
            id: sendButton
            objectName: "chatSend"
            anchors { right: parent.right; bottom: parent.bottom; margins: 6 }
            label: Ui.t("Отправить", "Send")
            extent: 38; rounding: 19
            enabled: root.canSend
            opacity: enabled ? 1 : .55
            surface: Ui.tint("#fafaff", Ui.accent, .22)
            scale: Ui.reduced ? 1 : down ? .9 : hovered && enabled ? 1.07 : 1
            Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutBack } }
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 140 } }
            onClicked: root.send()
            contentItem: Item {
                Item {
                    anchors.centerIn: parent
                    width: 18; height: 18
                    transform: Translate { y: -2 * sendButton.motion }
                    Rectangle { x: 7.7; y: 1; width: 2.6; height: 17; radius: 1.3; color: "#202027" }
                    Repeater {
                        model: 2
                        Rectangle {
                            required property int index
                            x: 7.7; y: 0; width: 2.6; height: 11; radius: 1.3
                            transformOrigin: Item.Top
                            rotation: index ? 45 : -45
                            color: "#202027"
                        }
                    }
                }
            }
        }
    }
    // The pearl stretches out of the send button, then pinches off at the bubble.
    Item {
        id: pearl
        visible: launch.running
        property real phase: 0
        x: composer.x + sendButton.x + sendButton.width / 2
        y: composer.y + sendButton.y + sendButton.height / 2
        NumberAnimation {
            id: launch
            target: pearl; property: "phase"
            from: 0; to: 1; duration: 230
        }
        Repeater {
            model: 4
            Rectangle {
                required property int index
                readonly property real progress: Math.max(0, Math.min(1, pearl.phase * 1.45 - index * .15))
                width: (29 - index * 6) * (1 - progress * progress)
                height: width * (1 + .4 * Math.sin(progress * Math.PI))
                radius: width / 2
                x: -width / 2 + 3 * Math.sin(progress * Math.PI)
                y: -height / 2 - (pearl.y - history.y - history.height + 6) * (1 - Math.pow(1 - progress, 2))
                color: Ui.tint("#f7f7ff", Ui.accent, .2)
            }
        }
    }
}
