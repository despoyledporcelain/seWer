import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    id: card
    objectName: "dota"
    property string status: Player.victory.status
    readonly property bool ready: status === "waiting" || status === "connected"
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
                   card.ready ? "#70e3ad" : card.linked ? Ui.accent : Ui.muted
        }
        LabelText {
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            size: card.ready ? 13 : 14
            color: card.ready ? "#70e3ad" : Ui.ink
            font.weight: Font.DemiBold
            text: {
                switch (card.status) {
                case "connected": return Ui.t("Dota 2 подключена", "Dota 2 connected")
                case "waiting": return Ui.t("Готово", "Ready")
                case "closeDota": return Ui.t("После матча закрой Dota 2", "Close Dota 2 after the match")
                case "steamExit": return exitPending.running ? Ui.t("Ожидаю выхода из Steam…", "Waiting for Steam to exit…") :
                    Ui.t("Заверши настройку Steam", "Finish Steam setup")
                case "missing": return Ui.t("Dota 2 не найдена", "Dota 2 not found")
                case "port": return Ui.t("Порт 38657 занят", "Port 38657 is busy")
                case "write": return Ui.t("Нет доступа к настройкам Dota 2", "Cannot update Dota 2 settings")
                case "steamAccount": return Ui.t("Ожидаю входа в Steam…", "Waiting for Steam sign-in…")
                case "steamConfig": return Ui.t("Не удалось обновить параметры запуска", "Could not update launch options")
                default: return Ui.t("Интеграция выключена", "Integration off")
                }
            }
        }
    }
    LabelText {
        Layout.fillWidth: true
        visible: !card.ready && card.status !== "off"
        wrapMode: Text.Wrap
        size: 13
        color: Ui.settingsHint
        text: {
            switch (card.status) {
            case "closeDota": return Ui.t("Мини-плеер работает и без событий матча. Когда игра закроется, здесь появится кнопка выхода из Steam.",
                                          "The mini player works without match events. Once the game closes, you can exit Steam here.")
            case "steamExit":
                if (card.confirmExit) return Ui.t("Выйти из Steam? Сначала сохрани прогресс и закрой остальные игры. Загрузки в Steam приостановятся.",
                                                  "Exit Steam? Save your progress and close other games first. Steam downloads will pause.")
                if (exitPending.running) return Ui.t("Оставь seWer открытым. Дождись сообщения о готовности, прежде чем запускать Steam снова.",
                                                      "Keep seWer open. Wait for the ready message before restarting Steam.")
                if (card.exitFailed) return Ui.t("Steam ещё работает. Заверши выход через меню Steam → Выход или попробуй снова.",
                                                 "Steam is still running. Select Steam → Exit or try again.")
                return Ui.t("Выйди из Steam и оставь seWer открытым до статуса «Готово». Параметр -gamestateintegration сохранится для Dota 2.",
                            "Exit Steam and keep seWer open until you see Ready. The -gamestateintegration option will be saved for Dota 2.")
            case "missing": return Ui.t("После установки Dota 2 в Steam перезапусти seWer для автоматического подключения.", "After installing Dota 2 in Steam, restart seWer to connect automatically.")
            case "port": return Ui.t("Закрой другие копии seWer и повтори подключение.", "Close other instances of seWer and try again.")
            case "write": return Ui.t("Проверь права доступа к папке конфигурации игры.", "Check permissions for the game's configuration folder.")
            case "steamAccount": return Ui.t("После входа настройка продолжится автоматически.", "Setup will continue automatically after sign-in.")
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
            primary: card.status === "steamExit" && !card.confirmExit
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
        visible: card.details && Ui.prefs.dotaOverlay
        text: Ui.t("В режиме без рамки зажми Alt для управления. Колесо меняет громкость.",
                   "In borderless mode, hold Alt for controls and scroll to adjust volume.")
    }
    DotaMiniPlayer {
        visible: card.details && Ui.prefs.dotaOverlay
        Layout.fillWidth: true
        Layout.maximumWidth: 322
        Layout.preferredHeight: 64
        Layout.alignment: Qt.AlignHCenter
    }
    SwitchRow {
        visible: card.details
        label: Ui.t("Градиент мини-плеера", "Mini player gradient")
        checked: Ui.prefs.dotaGradient
        onToggle: Player.setOption("dotaGradient", !checked)
    }
    SettingRail {
        visible: card.details
        label: Ui.t("Прозрачность фона", "Background transparency")
        number: Ui.prefs.dotaTransparency
        defaultValue: 25
        unit: "%"
        onChange: v => Player.setOption("dotaTransparency", v)
    }
    Rectangle { visible: card.details; Layout.fillWidth: true; implicitHeight: 1; color: Ui.fill }
    SwitchRow {
        visible: card.details
        label: Ui.t("Экран и музыка победы", "Victory screen and music")
        checked: Ui.prefs.dotaCelebration
        onToggle: Player.setOption("dotaCelebration", !checked)
    }
    LabelText {
        Layout.fillWidth: true
        wrapMode: Text.Wrap
        size: 12
        visible: card.details && Ui.prefs.dotaCelebration && !Player.online && !Ui.prefs.dotaTrackFile
        text: Ui.t("Для музыки победы войди в SoundCloud.", "Sign in to SoundCloud for victory music.")
        color: Ui.settingsHint
    }
    RowLayout {
        visible: card.details && Ui.prefs.dotaCelebration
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
        visible: card.details && Ui.prefs.dotaCelebration && card.rejected
        text: Ui.t("Неверный пароль", "Incorrect password")
        color: "#ffac94"
        size: 12
    }
}
