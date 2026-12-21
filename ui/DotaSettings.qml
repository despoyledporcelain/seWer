import QtQuick
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

SettingGroup {
    id: card
    objectName: "dota"
    property string status: Player.victory.status
    readonly property string file: Ui.prefs.dotaTrackFile || ""
    readonly property bool linked: !!Ui.prefs.dotaVictory
    readonly property bool problem: ["port", "write", "steamAccount", "steamConfig"].includes(status)
    property bool confirmExit: false
    property bool exitFailed: false
    onStatusChanged: {
        confirmExit = false
        exitFailed = false
    }
    Timer {
        id: exitPending
        interval: 15000
        onTriggered: card.exitFailed = card.status === "steamExit"
    }
    Timer { id: confirmDelay; interval: 450 }
    property bool details: false
    property bool rejected: false

    function simulate() {
        const accepted = Player.victory.simulate(password.text)
        password.clear()
        rejected = !accepted
    }

    RowLayout {
        Layout.fillWidth: true
        spacing: 8
        Rectangle {
            implicitWidth: 8
            implicitHeight: 8
            radius: 4
            color: card.problem ? "#ffa482" : card.status === "steamExit" || card.status === "closeDota" ? "#ffd892" :
                   card.status === "connected" ? "#70e3ad" : card.linked ? Ui.accent : Ui.muted
        }
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            size: 14
            font.weight: Font.DemiBold
            text: {
                switch (card.status) {
                case "connected": return Ui.t("Игра подключена", "Game connected")
                case "waiting": return Ui.t("Готово к запуску Dota 2", "Ready for Dota 2")
                case "closeDota": return Ui.t("После матча закрой Dota 2", "Close Dota 2 after the match")
                case "steamExit": return exitPending.running ? Ui.t("Ожидаю выхода из Steam…", "Waiting for Steam to exit…") :
                    Ui.t("Нужен один перезапуск Steam", "Restart Steam once")
                case "missing": return Ui.t("Dota 2 не найдена", "Dota 2 not found")
                case "port": return Ui.t("Порт 38657 занят", "Port 38657 is busy")
                case "write": return Ui.t("Нет доступа к настройкам Dota 2", "Cannot update Dota 2 settings")
                case "steamAccount": return Ui.t("Проверь аккаунт Steam", "Check your Steam account")
                case "steamConfig": return Ui.t("Не удалось обновить параметры запуска", "Could not update launch options")
                default: return Ui.t("Интеграция выключена", "Integration off")
                }
            }
        }
    }
    LabelText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: 13
        color: Ui.settingsHint
        text: {
            switch (card.status) {
            case "connected": return Ui.t("seWer получает события матча. Плеер можно свернуть.", "seWer is receiving match events. You can minimize the player.")
            case "waiting": return Ui.t("Оставь seWer открытым и запусти Dota 2. Если игра уже открыта, перезапусти её.", "Keep seWer running and start Dota 2. Restart the game if it is already open.")
            case "closeDota": return Ui.t("Мини-плеер работает и без событий матча. Когда игра закроется, здесь появится кнопка выхода из Steam.",
                                          "The mini player works without match events. Once the game closes, you can exit Steam here.")
            case "steamExit":
                if (card.confirmExit) return Ui.t("Выйти из Steam? Сначала сохрани прогресс и закрой остальные игры. Загрузки в Steam приостановятся.",
                                                  "Exit Steam? Save your progress and close other games first. Steam downloads will pause.")
                if (exitPending.running) return Ui.t("Оставь seWer открытым. Дождись сообщения о готовности, прежде чем запускать Steam снова.",
                                                      "Keep seWer open. Wait for the ready message before restarting Steam.")
                if (card.exitFailed) return Ui.t("Steam ещё работает. Заверши выход через меню Steam → Выход или попробуй снова.",
                                                 "Steam is still running. Select Steam → Exit or try again.")
                return Ui.t("Оставь seWer открытым и выйди из Steam. seWer добавит -gamestateintegration к параметрам Dota 2. Он сохранится даже при отключении интеграции.",
                            "Keep seWer open and exit Steam. seWer will add -gamestateintegration to Dota 2 launch options. It stays there even if you disable the integration.")
            case "missing": return Ui.t("После установки Dota 2 в Steam перезапусти seWer для автоматического подключения.", "After installing Dota 2 in Steam, restart seWer to connect automatically.")
            case "port": return Ui.t("Закрой другие копии seWer и повтори подключение.", "Close other instances of seWer and try again.")
            case "write": return Ui.t("Проверь права доступа к папке конфигурации игры.", "Check permissions for the game's configuration folder.")
            case "steamAccount": return Ui.t("Войди в нужный аккаунт Steam и повтори подключение.", "Sign in to the correct Steam account and try again.")
            case "steamConfig": return Ui.t("В Steam открой свойства Dota 2 и проверь параметр -gamestateintegration. Остальные параметры оставь как есть.", "Check -gamestateintegration in Dota 2 properties in Steam. Keep your other options unchanged.")
            default: return Ui.t("seWer не получает события матча. Если параметр -gamestateintegration уже добавлен, он останется в Steam.",
                                 "seWer is not receiving match events. If already added, -gamestateintegration stays in Steam.")
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        visible: card.status === "steamExit" || card.status === "waiting"
        spacing: 8
        SettingButton {
            objectName: "dotaSteamAction"
            Layout.fillWidth: true
            extent: 40
            primary: !card.confirmExit
            enabled: card.status === "waiting" || (!exitPending.running && (!card.confirmExit || !confirmDelay.running))
            text: card.status === "waiting" ? Ui.t("Запустить Dota 2", "Launch Dota 2") :
                  card.confirmExit ? Ui.t("Да, выйти", "Yes, exit") :
                  exitPending.running ? Ui.t("Выход…", "Exiting…") : Ui.t("Выйти из Steam", "Exit Steam")
            onClicked: {
                if (card.status === "waiting") {
                    Qt.openUrlExternally("steam://run/570")
                } else if (card.status === "steamExit") {
                    if (!card.confirmExit) {
                        card.confirmExit = true
                        confirmDelay.restart()
                        return
                    }
                    card.confirmExit = false
                    card.exitFailed = !Player.victory.requestSteamExit()
                    if (!card.exitFailed) exitPending.restart()
                }
            }
        }
        SettingButton {
            objectName: "cancelSteamExit"
            visible: card.confirmExit
            Layout.fillWidth: true
            primary: true
            extent: 40
            text: Ui.t("Отмена", "Cancel")
            onClicked: card.confirmExit = false
        }
    }
    GridLayout {
        Layout.fillWidth: true
        columns: width < 380 ? 1 : 2
        columnSpacing: 8
        rowSpacing: 8
        SettingButton {
            objectName: "dotaSwitch"
            Layout.fillWidth: true
            primary: !card.linked
            extent: 40
            text: card.linked ? Ui.t("Отключить интеграцию", "Disable integration") : Ui.t("Включить интеграцию", "Enable integration")
            onClicked: Player.setOption("dotaVictory", !card.linked)
        }
        SettingButton {
            objectName: "dotaDetails"
            Layout.fillWidth: true
            extent: 40
            selected: card.details
            text: card.details ? Ui.t("Свернуть", "Collapse") : Ui.t("Дополнительно", "Advanced")
            onClicked: {
                card.details = !card.details
                password.clear()
                card.rejected = false
            }
        }
    }
    SwitchRow {
        objectName: "dotaOverlay"
        label: Ui.t("Показывать мини-плеер в Dota 2", "Show mini player in Dota 2")
        checked: Ui.prefs.dotaOverlay
        onToggle: Player.setOption("dotaOverlay", !checked)
    }
    LabelText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: 12
        color: Ui.settingsHint
        visible: Ui.prefs.dotaOverlay
        text: Ui.t("В режиме без рамки зажми Alt для управления. Колесо над плеером меняет громкость. Пока нет событий матча, плеер остаётся справа вверху. С подключённой игрой в матче и тренировке он перемещается под таймер.",
                   "In borderless mode, hold Alt to use the controls and scroll over the player for volume. The player stays at the top right until it receives match events, then moves below the timer in matches and practice.")
    }
    DotaMiniPlayer {
        visible: card.details && Ui.prefs.dotaOverlay
        Layout.fillWidth: true
        Layout.maximumWidth: 322
        Layout.preferredHeight: 64
        Layout.alignment: Qt.AlignHCenter
    }
    Rectangle { visible: card.details; Layout.fillWidth: true; implicitHeight: 1; color: Ui.fill }
    LabelText {
        visible: card.details
        text: Ui.t("Музыка победы", "Victory music")
        font.weight: Font.Bold
        size: 14
    }
    RowLayout {
        visible: card.details
        Layout.fillWidth: true
        spacing: 8
        SettingButton {
            Layout.fillWidth: true
            Layout.minimumWidth: 80
            text: card.file ? Ui.t("Файл  ·  00:15", "File  ·  00:15") : "SoundCloud  ·  00:15"
            onClicked: card.file ? files.open() : Qt.openUrlExternally(Player.victory.link)
        }
        SettingButton {
            text: card.file ? "SoundCloud" : Ui.t("Своя копия", "Local copy")
            onClicked: card.file ? Player.setOption("dotaTrackFile", "") : files.open()
        }
    }
    LabelText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: 12
        visible: !Player.online && !card.file && (card.details || card.linked)
        text: Ui.t("Для музыки войди в SoundCloud или выбери файл в разделе «Дополнительно».", "For music, sign in to SoundCloud or select a file under Advanced.")
        color: Ui.settingsHint
    }
    Native.FileDialog {
        id: files
        title: Ui.t("Локальная копия победного трека", "Local copy of the victory track")
        nameFilters: ["Audio (*.mp3 *.m4a *.flac *.ogg *.opus *.wav *.aac)"]
        onAccepted: Player.setOption("dotaTrackFile", selectedFile)
    }
    RowLayout {
        visible: card.details
        Layout.fillWidth: true
        spacing: 8
        Field {
            id: password
            objectName: "victoryPassword"
            Layout.fillWidth: true
            Layout.minimumWidth: 58
            placeholderText: Ui.t("Пароль", "Password")
            echoMode: TextInput.Password
            maximumLength: 32
            onTextEdited: card.rejected = false
            onAccepted: card.simulate()
        }
        SettingButton {
            objectName: "simulateVictory"
            text: Ui.t("Симулировать победу", "Simulate victory")
            enabled: password.length > 0 && !Player.victory.active
            onClicked: card.simulate()
        }
    }
    LabelText {
        visible: card.details && card.rejected
        text: Ui.t("Неверный пароль", "Incorrect password")
        color: "#ffac94"
        size: 12
    }
}
