pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Item {
    id: pane
    property real arrival: 1
    NumberAnimation {
        id: enter
        target: pane; property: "arrival"
        from: 0; to: 1; duration: 560
    }
    opacity: Ui.waveFade(arrival)
    transform: Translate { y: Ui.waveLift(pane.arrival) }
    readonly property bool busy: Player.feed.loading
    readonly property string failure: Player.feed.error
    readonly property bool expired: failure === "expired" || failure === "login"
    readonly property string problem: {
        if (expired) return Ui.t("Войдите в SoundCloud заново", "Sign in to SoundCloud again")
        if (failure === "limited") return Ui.t("Слишком много запросов. Попробуйте позже", "Rate limit reached. Try again later")
        if (failure === "denied") return Ui.t("SoundCloud ограничил доступ к ленте", "SoundCloud denied access to the feed")
        if (failure === "feed_format") return Ui.t("Не удалось прочитать ответ SoundCloud", "Could not read the SoundCloud response")
        return Ui.t("Не удалось загрузить ленту", "Could not load the feed")
    }
    function retry() {
        if (expired) Player.signInSoundCloud(true)
        else Player.feed.retry()
    }
    readonly property real gutter: Math.max(12, (width - 900) / 2)

    Component.onCompleted: {
        if (!Ui.reduced) enter.restart()
        if (!list.count) Player.feed.refresh()
        else Qt.callLater(list.restorePosition)
    }
    Connections {
        target: Ui
        function onLeavingSource() { Ui.feedOffset = Math.max(0, list.contentY - list.originY) }
    }
    Connections {
        target: Player
        // Let Player finish clearing the previous account before starting a new page.
        function onAccountChanged() { Qt.callLater(pane.reloadAccount) }
        function onSigningInChanged() {
            if (pane.expired && !Player.signingIn && Player.online && !Player.sessionState)
                Player.feed.retry()
        }
    }

    function reloadAccount() {
        if (Player.online) Player.feed.refresh()
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.leftMargin: pane.gutter
        anchors.rightMargin: pane.gutter
        spacing: 12

        RowLayout {
            Layout.fillWidth: true
            spacing: 15
            LabelText {
                text: Ui.t("Лента", "Feed")
                size: 25
                font.weight: Font.ExtraBold
            }
            LabelText {
                Layout.fillWidth: true
                text: !Player.online ? "SoundCloud" : pane.busy ? Ui.t("Загрузка…", "Loading…") :
                    Ui.t("Новые треки и репосты из подписок", "New tracks and reposts from people you follow")
                color: Ui.settingsHint
            }
            Action {
                objectName: "feedRefresh"
                visible: Player.online
                enabled: !pane.busy
                label: Ui.t("Обновить ленту", "Refresh feed")
                symbol: "lyrics/refresh"
                iconSize: 18
                flatStyle: true
                onClicked: {
                    Player.feed.refresh()
                    list.positionViewAtBeginning()
                }
            }
        }

        Flow {
            visible: Player.online
            Layout.fillWidth: true
            Layout.bottomMargin: 5
            spacing: 8
            Repeater {
                model: Ui.feedFilters
                delegate: Action {
                    required property int index
                    required property string modelData
                    objectName: "feedFilter" + index
                    text: modelData
                    textSize: 13
                    extent: 32
                    width: Math.max(72, implicitWidth + 6)
                    rounding: height / 2
                    selected: Player.feed.filter === index
                    paint: selected ? "#15151b" : Ui.ink
                    surface: selected ? Ui.ink : Ui.clearGlass ? Ui.settingsWell : Ui.fill
                    Accessible.checkable: true
                    Accessible.checked: selected
                    onClicked: {
                        Player.feed.filter = index
                        list.positionViewAtBeginning()
                    }
                }
            }
        }

        RowLayout {
            Layout.fillWidth: true
            visible: !!pane.failure && list.count > 0
            LabelText { Layout.fillWidth: true; text: pane.problem; color: Ui.settingsHint }
            Action {
                text: pane.expired ? Ui.t("Войти", "Sign in") : Ui.t("Повторить", "Retry")
                enabled: !Player.signingIn
                onClicked: pane.retry()
            }
        }

        ListView {
            id: list
            objectName: "feedList"
            function restorePosition() {
                forceLayout()
                contentY = originY + Math.max(0, Math.min(Ui.feedOffset, contentHeight - height))
            }
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 22
            reuseItems: true
            boundsBehavior: Flickable.StopAtBounds
            model: Player.feed
            delegate: FeedCard {
                readonly property real phase: Math.max(0, Math.min(1, (pane.arrival - Math.min(5,index) * 0.06) / 0.7))
                opacity: Ui.waveFade(phase)
                transform: Translate { y: Ui.waveLift(phase) }
                width: list.width - 10
            }
            ScrollBar.vertical: LiquidScrollBar { view: list }
            onContentYChanged: {
                if (moving && contentY + height >= originY + contentHeight - 300)
                    Player.feed.loadMore()
            }
            footer: Item {
                width: list.width
                height: list.count > 0 && Player.feed.hasMore && !pane.failure ? 62 : 0
                visible: height > 0
                Action {
                    anchors.centerIn: parent
                    enabled: !pane.busy
                    text: pane.busy ? Ui.t("Загрузка…", "Loading…") : Ui.t("Загрузить ещё", "Load more")
                    onClicked: Player.feed.loadMore()
                }
            }
            Column {
                objectName: "feedEmpty"
                anchors.centerIn: parent
                width: Math.min(440, list.width)
                visible: !list.count
                spacing: 14
                FeedIcon { anchors.horizontalCenter: parent.horizontalCenter; width: 38; height: width; ink: Ui.bright }
                LabelText {
                    width: parent.width
                    horizontalAlignment: Text.AlignHCenter
                    wrapMode: Text.WordWrap
                    text: !Player.online ? Ui.t("Войдите в SoundCloud, чтобы открыть ленту", "Sign in to SoundCloud to open your feed") :
                        pane.busy ? Ui.t("Загружаем ленту…", "Loading your feed…") :
                        pane.failure ? pane.problem :
                        Player.feed.filter !== FeedModel.All ? Ui.t("Под этот фильтр ничего не подошло", "No matches for this filter") :
                        Player.feed.hasMore ? Ui.t("На этой странице нет треков", "No tracks on this page") :
                        Ui.t("В ленте пока нет треков", "No tracks in your feed yet")
                    size: 16
                    font.bold: true
                }
                Action {
                    anchors.horizontalCenter: parent.horizontalCenter
                    objectName: "feedEmptyAction"
                    visible: !pane.busy && (!Player.online || !!pane.failure || Player.feed.hasMore || Player.feed.filter !== FeedModel.All)
                    enabled: !Player.signingIn
                    text: !Player.online || pane.expired ? Ui.t("Войти в SoundCloud", "Sign in to SoundCloud") :
                        pane.failure ? Ui.t("Повторить", "Retry") :
                        Player.feed.hasMore ? Ui.t("Загрузить ещё", "Load more") : Ui.t("Показать все", "Show all")
                    onClicked: {
                        if (!Player.online) Player.signInSoundCloud()
                        else if (pane.failure) pane.retry()
                        else if (Player.feed.hasMore) Player.feed.loadMore()
                        else Player.feed.filter = FeedModel.All
                    }
                }
            }
        }
    }
}
