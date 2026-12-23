import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Item {
    id: root
    objectName: "settingsPane"
    readonly property bool searching: sidebar.query.length > 0
    readonly property var matches: Ui.settingsCatalog.find(sidebar.query)
    readonly property var page: Ui.settingsCatalog.pages[Ui.section] ?? Ui.settingsCatalog.pages.system

    // The page loader releases its controls while the player is open.
    // Capture before the exit animation can resize or unload the flickable.
    function rememberPosition() {
        scroll.cancelFlick()
        const history = body.item instanceof AboutPane ? body.item : null
        Ui.settingsPosition = {
            section: Ui.section, tab: Ui.appearanceTab, y: scroll.contentY,
            query: sidebar.searchText, releases: history?.open, expanded: history?.expanded
        }
    }
    Component.onCompleted: {
        const saved = Ui.settingsPosition
        if (!saved || saved.section !== Ui.section || saved.tab !== Ui.appearanceTab) return
        if (body.item instanceof AboutPane) {
            body.item.open = saved.releases
            body.item.expanded = saved.expanded
        }
        sidebar.searchText = saved.query
        Qt.callLater(restorePosition, saved)
    }
    function restorePosition(saved: var) {
        if (Ui.page !== "settings" || Ui.section !== saved.section ||
            Ui.appearanceTab !== saved.tab || sidebar.searchText !== saved.query) return
        scroll.contentY = Math.max(0, Math.min(saved.y, scroll.contentHeight - scroll.height))
    }

    function openPage(page: string, key: string) {
        if (key && page === "appearance") Ui.appearanceTab = Ui.settingsCatalog.groups[key][4]
        Ui.section = page
        sidebar.clearSearch()
        scroll.resetPosition()
        if (key) Qt.callLater(reveal, key)
    }
    function reveal(key: string) {
        if (!body.item) return
        for (const child of body.item.children) {
            if (child.objectName !== key || !child.visible) continue
            scroll.contentY = Math.max(0, Math.min(scroll.contentHeight - scroll.height, body.y + child.y - 8))
            child.highlight()
            break
        }
    }

    Rectangle {
        anchors.fill: parent
        radius: Ui.radius
        color: Ui.monochrome ? "#99070707" : "#99070709"
        visible: !Ui.translucentSettings && (Ui.prefs.windowEffect !== "off" ||
                 ["color","gradient"].includes(Ui.prefs.theme.bgMode))
    }

    RowLayout {
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width, 1060)
        height: parent.height
        spacing: width < 800 ? 14 : 24

        SettingsSidebar {
            id: sidebar
            Layout.fillHeight: true
            Layout.preferredWidth: parent.width < 800 ? 198 : 222
            onGo: page => root.openPage(page, "")
            onSubmit: {
                const key = root.matches[0]
                if (key) root.openPage(Ui.settingsCatalog.groups[key][0], key)
            }
            onQueryChanged: scroll.resetPosition()
        }
        Flickable {
            id: scroll
            objectName: "settingsScroll"
            Layout.fillWidth: true
            Layout.fillHeight: true
            boundsBehavior: Flickable.StopAtBounds
            contentWidth: width
            contentHeight: body.y + (root.searching ? hits.implicitHeight : body.implicitHeight) + 20
            clip: true
            ScrollBar.vertical: LiquidScrollBar {
                id: settingsScroll
                view: scroll
                policy: ScrollBar.AlwaysOff
                wheelStep: 116
                intensity: 0.72
            }
            function resetPosition() {
                cancelFlick()
                contentY = 0
            }
            Connections {
                target: Ui
                function onSectionChanged() { scroll.resetPosition() }
                function onAppearanceTabChanged() {
                    if (Ui.section === "appearance") {
                        scroll.resetPosition()
                        body.play()
                    }
                }
                function onReducedChanged() { if (Ui.reduced) body.finishWave() }
            }
            Item {
                id: header
                transform: Translate { y: settingsScroll.displacement(header.height / 2) }
                width: body.width
                height: root.height < 520 ? 82 : 102
                readonly property int position: Object.keys(Ui.settingsCatalog.pages).indexOf(Ui.section)
                readonly property string title: root.searching ? Ui.t("Результаты","Results") : root.page[Ui.ru ? 0 : 1]
                readonly property string subtitle: root.searching ?
                    Ui.t("Найдено групп — %1","Matching groups — %1").arg(root.matches.length) :
                    root.page[Ui.ru ? 3 : 4]
                property int direction: 1
                property int lastPosition: -1
                property real phase: 1
                Component.onCompleted: {
                    lastPosition = position
                    incoming.title = title
                    incoming.subtitle = subtitle
                }
                onTitleChanged: if (lastPosition >= 0) Qt.callLater(updateTitle)
                onSubtitleChanged: if (lastPosition >= 0) Qt.callLater(updateTitle)
                function updateTitle() {
                    if (title !== incoming.title) {
                        direction = position < lastPosition ? -1 : 1
                        if (header.phase >= 0.26) {
                            outgoing.title = incoming.title
                            outgoing.subtitle = incoming.subtitle
                        }
                        outgoing.strength = Math.max(outgoing.opacity, incoming.opacity)
                        if (!Ui.reduced) swap.restart()
                    }
                    lastPosition = position
                    incoming.title = title
                    incoming.subtitle = subtitle
                }
                NumberAnimation {
                    id: swap
                    target: header; property: "phase"
                    from: 0; to: 1; duration: 380
                }
                Connections {
                    target: Ui
                    function onReducedChanged() { if (Ui.reduced) swap.complete() }
                }

                component Caption: Column {
                    id: caption
                    property string title
                    property string subtitle
                    x: 5
                    width: header.width - stars.width - x
                    anchors.verticalCenter: parent.verticalCenter
                    spacing: 3
                    LabelText {
                        width: parent.width
                        text: caption.title
                        size: 30
                        font.weight: Font.ExtraBold
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 19
                    }
                    LabelText {
                        width: parent.width
                        text: caption.subtitle
                        color: Ui.translucentSettings ? Ui.settingsHint : Ui.monochrome ? "#bcbcbc" : "#bcbcc4"
                        size: 13
                        wrapMode: Text.WordWrap
                    }
                }
                Caption {
                    id: outgoing
                    objectName: "settingsOldTitle"
                    property real strength: 1
                    visible: opacity > 0
                    Accessible.ignored: true
                    opacity: strength * (1 - Ui.waveFade(Math.min(1, header.phase * 1.65)))
                    transform: Translate { y: -header.direction * 16 * Math.min(1, header.phase * 2.7) }
                }
                Caption {
                    id: incoming
                    objectName: "settingsTitle"
                    readonly property real arrival: Math.max(0, (header.phase - 0.13) / 0.87)
                    opacity: Ui.waveFade(arrival)
                    transform: Translate { y: header.direction * Ui.waveLift(incoming.arrival) }
                }
                SettingsStars {
                    id: stars
                    anchors.right: parent.right
                    anchors.verticalCenter: parent.verticalCenter
                    width: Math.min(parent.width * 0.39, parent.height * 2.5)
                    height: width * 0.4
                    reduced: Ui.reduced
                    position: header.position
                    tab: Ui.appearanceTab
                }
            }
            Loader {
                id: hits
                y: body.y
                width: body.width
                active: root.searching
                sourceComponent: results
            }
            Loader {
                id: body
                visible: !root.searching
                y: header.height + 4
                width: scroll.width - 11
                property real waveTime: 0
                property int previousSection: -1
                property int previousTab: 0
                property int direction: 1
                function finishWave() {
                    arrange.stop()
                    enter.stop()
                    if (!item) return
                    for (const card of item.children) {
                        if (card instanceof SettingGroup) card.waveDelay = -1
                    }
                }
                function play() {
                    const section = Object.keys(Ui.settingsCatalog.pages).indexOf(Ui.section)
                    const delta = section !== previousSection ? section - previousSection :
                                                               Ui.appearanceTab - previousTab
                    previousSection = section
                    previousTab = Ui.appearanceTab
                    finishWave()
                    if (!item || Ui.reduced || root.searching) return
                    direction = delta < 0 ? -1 : 1
                    waveTime = 0
                    for (const card of item.children) {
                        if (card instanceof SettingGroup) card.waveDelay = 0
                    }
                    arrange.start()
                }
                onVisibleChanged: if (!visible) finishWave()
                onLoaded: {
                    for (const child of item.children) {
                        if (child instanceof SettingGroup || child.objectName === "appearanceTabs" || child.objectName === "settingsCredits")
                            child.scrollOffset = Qt.binding(() => settingsScroll.displacement(body.y + child.y + child.height / 2))
                        if (child instanceof SettingGroup)
                            child.waveTime = Qt.binding(() => body.waveTime)
                    }
                    play()
                }
                // Wait one frame for the new tab's layout, then freeze the order
                // so scrolling or expanding a control can't restart the cascade.
                Timer {
                    id: arrange
                    interval: 16
                    onTriggered: {
                        if (!body.item || !body.visible || Ui.reduced) {
                            body.finishWave()
                            return
                        }
                        const top = scroll.contentY - body.y
                        const bottom = top + scroll.height
                        const cards = []
                        for (const card of body.item.children) {
                            if (!(card instanceof SettingGroup)) continue
                            if (card.visible && card.y < bottom && card.y + card.height > top)
                                cards.push(card)
                            else card.waveDelay = -1
                        }
                        if (!cards.length) return
                        cards.sort((a, b) => body.direction * (a.y - b.y))
                        const step = Math.min(68, 210 / Math.max(1, cards.length - 1))
                        for (let i = 0; i < cards.length; ++i) {
                            cards[i].waveDirection = body.direction
                            cards[i].waveDelay = i * step
                        }
                        enter.duration = Math.round(340 + (cards.length - 1) * step)
                        enter.to = enter.duration
                        enter.start()
                    }
                }
                NumberAnimation {
                    id: enter
                    target: body; property: "waveTime"
                    from: 0
                }
                sourceComponent: Ui.section === "playback" ? playback :
                    Ui.section === "library" ? library : Ui.section === "appearance" ? appearance :
                    Ui.section === "about" ? about : Ui.section === "discord" ? discord :
                    Ui.section === "integrations" ? integrations : Ui.section === "lyrics" ? lyrics : system
            }
        }
    }

    Component { id: playback; PlaybackSettings {} }
    Component { id: library; LibrarySettings {} }
    Component { id: appearance; AppearanceSettings {} }
    Component { id: about; AboutPane {} }
    Component { id: lyrics; LyricsSettings {} }
    Component { id: system; SystemSettings {} }
    Component {
        id: integrations
        ColumnLayout {
            spacing: 14
            DotaSettings {}
        }
    }
    Component { id: discord; DiscordSettings {} }
    Component {
        id: results
        ColumnLayout {
            spacing: 7
            LabelText {
                visible: !root.matches.length
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                color: Ui.settingsHint
                text: Ui.t("Ничего не найдено. Попробуйте другое слово.", "No matches. Try another word.")
            }
            Repeater {
                model: root.matches
                delegate: Action {
                    id: result
                    transform: Translate { y: settingsScroll.displacement(hits.y + result.y + result.height / 2) }
                    required property string modelData
                    readonly property var group: Ui.settingsCatalog.groups[modelData]
                    readonly property var info: Ui.settingsCatalog.pages[group[0]]
                    Layout.fillWidth: true
                    objectName: "result-" + modelData
                    surface: Ui.translucentSettings ? Ui.settingsPanel : Ui.fill
                    label: group[Ui.ru ? 1 : 2]
                    rounding: Math.min(Ui.radius, 17)
                    extent: 56
                    onClicked: root.openPage(group[0], modelData)
                    contentItem: RowLayout {
                        spacing: 12
                        Glyph {
                            Layout.leftMargin: 16
                            Layout.preferredWidth: 22
                            Layout.preferredHeight: 22
                            name: result.info[2]
                            ink: Ui.bright
                            progress: result.motion
                        }
                        LabelText { text: result.label; Layout.fillWidth: true; font.weight: Font.Bold }
                        LabelText { text: result.info[Ui.ru ? 0 : 1]; color: Ui.settingsHint; Layout.rightMargin: 18 }
                    }
                }
            }
        }
    }
}
