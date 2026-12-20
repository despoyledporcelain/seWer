import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    property int expanded: 0
    property bool open: false
    readonly property string repository: "https://github.com/despoyledporcelain/seWer"
    spacing: 14
    SettingGroup {
        objectName: "info"
        heading: ""
        RowLayout {
            Layout.fillWidth: true
            spacing: 16
            Item {
                id: logo
                Layout.preferredWidth: 96
                Layout.preferredHeight: 96
                property real phase: 1
                TapHandler { onTapped: if (!Ui.reduced) burst.restart() }
                NumberAnimation {
                    id: burst
                    target: logo; property: "phase"
                    from: 0; to: 1; duration: 760
                }
                Image {
                anchors.centerIn: parent
                width: 84; height: width
                scale: 1 + .12 * Math.sin(logo.phase * Math.PI * 2) * (1 - logo.phase)
                source: "qrc:/sewer/assets/icon.png"
                sourceSize: Qt.size(192,192)
                asynchronous: true
                visible: status === Image.Ready
                Accessible.ignored: true
                rotation: pointer.hovered && !Ui.reduced ? -5 : 0
                Behavior on rotation { NumberAnimation { duration: Ui.reduced ? 0 : 150 } }
                HoverHandler { id: pointer }
                }
                Repeater {
                    model: 5
                    delegate: BrandStar {
                        required property int index
                        readonly property real angle: index * 1.257 + logo.phase * .44
                        readonly property real distance: 23 + 36 * (1 - Math.pow(1 - logo.phase, 3))
                        x: 24 + Math.cos(angle) * distance
                        y: 24 + Math.sin(angle) * distance
                        scale: (.42 + index % 2 * .18) * Math.sin(logo.phase * Math.PI)
                        rotation: 56 * logo.phase
                        opacity: 1 - logo.phase
                        visible: opacity > 0
                    }
                }
            }
            ColumnLayout {
                Layout.fillWidth: true
                LabelText { Layout.fillWidth: true; size: 24; font.weight: Font.ExtraBold; text: qsTr("seWer") }
                LabelText { Layout.fillWidth: true; color: Ui.settingsHint; text: Player.version ? qsTr("Qt Quick · %1").arg(Player.version) : qsTr("Qt Quick") }
            }
            ColumnLayout {
                Layout.fillWidth: false
                Layout.preferredWidth: 132
                SettingButton {
                    objectName: "projectReleases"
                    readonly property string destination: root.repository + "/releases/latest"
                    text: Ui.t("Релизы", "Releases")
                    extent: 32
                    Layout.fillWidth: true
                    onClicked: Qt.openUrlExternally(destination)
                }
                SettingButton { text: qsTr("GitHub"); extent: 32; Layout.fillWidth: true; onClicked: Qt.openUrlExternally(root.repository) }
            }
        }
    }
    SettingGroup {
        id: updateCard
        objectName: "updates"
        readonly property string stage: Updates.phase
        readonly property bool busy: stage === "checking" || stage === "downloading"
        readonly property bool ready: stage === "ready"
        readonly property bool available: stage === "available"
        readonly property string statusText: {
            switch (stage) {
            case "checking": return Ui.t("Проверяем версию…", "Checking for updates…")
            case "empty": return Ui.t("Стабильных обновлений пока нет", "No stable updates published yet")
            case "current": return Ui.t("Установлена последняя версия", "You’re up to date")
            case "available": return Ui.t("Доступна версия ", "Available version ") + Updates.version
            case "downloading": return Ui.t("Загрузка ", "Downloading ") + Updates.version + "  ·  " + Updates.progress + "%"
            case "ready": return Ui.t("Версия %1 проверена и готова", "Version %1 verified and ready").arg(Updates.version)
            case "started": return Ui.t("Установщик запущен", "Installer opened")
            case "invalid": return Ui.t("Проверка подлинности не пройдена. Установка заблокирована.", "Verification failed. Installation blocked.")
            case "disk": return Ui.t("Не удалось сохранить файл. Проверь свободное место на диске.", "Couldn’t save the update. Check your disk space.")
            case "network": return Ui.t("Нет связи с GitHub. Попробуй ещё раз позже.", "Can’t reach GitHub. Try again later.")
            case "launch": return Ui.t("Не удалось запустить установщик", "Couldn’t start the installer")
            default: return Ui.t("Стабильный канал · Windows x64", "Stable channel · Windows x64")
            }
        }
        RowLayout {
            Layout.fillWidth: true
            Rectangle {
                implicitWidth: 9; implicitHeight: 9; radius: 5
                color: updateCard.ready || updateCard.stage === "current" ? "#83dcba" :
                       ["invalid","disk","network","launch"].includes(updateCard.stage) ? "#ffaa97" : "#b7caff"
            }
            LabelText {
                Layout.fillWidth: true
                font.weight: Font.DemiBold
                wrapMode: Text.Wrap
                text: updateCard.statusText
            }
        }
        Rectangle {
            visible: updateCard.stage === "downloading"
            Layout.fillWidth: true
            implicitHeight: 5; radius: 3
            color: "#22ffffff"
            Rectangle {
                width: parent.width * Updates.progress / 100
                height: parent.height; radius: 3; color: "#b7caff"
                Behavior on width { NumberAnimation { duration: Ui.reduced ? 0 : 140 } }
            }
        }
        LabelText {
            Layout.fillWidth: true
            visible: !!text
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            text: Updates.notes
        }
        SwitchRow {
            label: Updates.installed ? Ui.t("Загружать автоматически","Download automatically")
                                     : Ui.t("Проверять автоматически","Check automatically")
            checked: Ui.prefs.autoUpdates
            onToggle: {
                Player.setOption("autoUpdates", !checked)
                if (!Ui.prefs.autoUpdates && updateCard.busy) Updates.cancel()
                else if (Ui.prefs.autoUpdates) Updates.check(true)
            }
        }
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            size: 12
            color: Ui.settingsHint
            visible: Updates.installed
            text: Ui.t("После загрузки можно выбрать, когда перезапустить плеер.", "Restart only when you choose.")
        }
        SettingButton {
            objectName: "updateAction"
            Layout.fillWidth: true
            primary: updateCard.ready || updateCard.available
            text: updateCard.ready ? (Updates.installed ? Ui.t("Установить и перезапустить","Install and restart")
                                                      : Ui.t("Открыть установщик","Open installer"))
                 : updateCard.busy ? Ui.t("Отменить","Cancel")
                 : updateCard.available ? Ui.t("Скачать обновление","Download update")
                 : Ui.t("Проверить обновления","Check for updates")
            onClicked: {
                if (updateCard.busy) Updates.cancel()
                else if (updateCard.ready) Updates.install()
                else if (updateCard.available) Updates.download()
                else Updates.check(false)
            }
        }
    }
    SettingGroup {
        id: feedback
        objectName: "feedback"
        readonly property string form: root.repository + "/issues/new?template="
        LabelText {
            Layout.fillWidth: true
            color: Ui.settingsHint
            wrapMode: Text.Wrap
            text: Ui.t("Откроется форма на GitHub. В отчёт об ошибке подставится версия плеера. Проверь текст перед публикацией — он будет виден всем.",
                       "Opens a form on GitHub. Bug reports include the player version. Review your text before posting it publicly.")
        }
        GridLayout {
            Layout.fillWidth: true
            columns: width < 380 * Ui.scale ? 1 : 2
            columnSpacing: 8
            rowSpacing: 8
            SettingButton {
                objectName: "reportBug"
                Layout.fillWidth: true
                readonly property string destination: feedback.form + "bug.yml&version=" + encodeURIComponent(Player.version)
                text: Ui.t("Сообщить об ошибке", "Report a bug")
                onClicked: Qt.openUrlExternally(destination)
            }
            SettingButton {
                objectName: "suggestFeature"
                Layout.fillWidth: true
                readonly property string destination: feedback.form + "idea.yml"
                text: Ui.t("Предложить идею", "Suggest a feature")
                onClicked: Qt.openUrlExternally(destination)
            }
        }
    }
    SettingGroup {
        objectName: "releases"
        heading: ""
        SettingButton {
            text: Ui.settingsCatalog.groups.releases[Ui.ru ? 1 : 2]
            symbol: "topbar/history"
            Layout.fillWidth: true
            selected: root.open
            onClicked: root.open = !root.open
        }
        Repeater {
            model: root.open ? Player.releases : []
            delegate: ColumnLayout {
                required property var modelData
                required property int index
                Layout.fillWidth: true
                SettingButton {
                    Layout.fillWidth: true
                    text: modelData.version
                    selected: root.expanded === index
                    onClicked: root.expanded = selected ? -1 : index
                }
                LabelText {
                    visible: root.expanded === index
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    text: Ui.ru ? modelData.ru : modelData.en
                    color: Ui.settingsHint
                }
            }
        }
    }
    LabelText {
        id: credits
        objectName: "settingsCredits"
        property real scrollOffset: 0
        transform: Translate { y: credits.scrollOffset }
        text: qsTr("Qt · FFmpeg · SoundTouch · Icons8")
        size: 11
        color: Ui.settingsHint
    }
}
