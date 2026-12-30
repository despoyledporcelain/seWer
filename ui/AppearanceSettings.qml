import QtQuick
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

ColumnLayout {
    id: root
    readonly property var fonts: ["Nunito","Nunito Black","Rubik","Comfortaa","Inter","IBM Plex Sans"]
    readonly property var accents: ["#b2b2b2","#9b7dff","#82dcc3","#ff91af","#ffb264"]
    Native.FileDialog {
        id: chooseFont
        title: Ui.t("Импорт шрифта", "Import font")
        nameFilters: ["TrueType (*.ttf)"]
        onAccepted: Player.importFont(selectedFile)
    }
    spacing: 14
    SettingChoice {
        id: tabs
        objectName: "appearanceTabs"
        property real scrollOffset: 0
        transform: Translate { y: tabs.scrollOffset }
        Layout.fillWidth: true
        Layout.bottomMargin: -4
        labels: [Ui.t("Темы","Themes"), Ui.t("Интерфейс","Interface"), Ui.t("Обложки","Artwork")]
        selected: Ui.appearanceTab
        onChosen: i => Ui.appearanceTab = i
    }
    ThemePresets { visible: Ui.appearanceTab === 0 }
    SavedThemes { visible: Ui.appearanceTab === 0 && Ui.themes.saved.length > 0 }
    SettingGroup {
        visible: Ui.appearanceTab === 0
        objectName: "accent"
        trailing: Rectangle {
            implicitWidth: 48
            implicitHeight: 8
            radius: 4
            Accessible.ignored: true
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: Ui.accent }
                GradientStop { position: 1; color: Ui.endAccent }
            }
            border.color: Ui.alpha(Ui.ink, .18)
        }
        SettingChoice {
            Layout.fillWidth: true
            readonly property var modes: ["off", "color", "cover", "windows"]
            labels: [Ui.t("Без акцента","Off"),Ui.t("Свой цвет","Custom"),Ui.t("Из обложки","Cover"),"Windows"]
            selected: modes.indexOf(Ui.prefs.accentMode)
            onChosen: i => Player.setOption("accentMode", modes[i])
        }
        RowLayout {
            visible: Ui.prefs.accentMode === "color"
            Repeater {
                model: root.accents
                delegate: SettingButton {
                    required property string modelData
                    extent: 30
                    rounding: 15
                    surface: modelData
                    label: modelData
                    symbol: Ui.prefs.theme.accent === modelData ? "party/check" : ""
                    paint: "#111116"
                    onClicked: { Player.setOption("accentMode","color"); Player.setThemeField("accent",modelData) }
                }
            }
        }
        ColorField {
            objectName: "accentColor"
            visible: Ui.prefs.accentMode === "color"
            label: Ui.t("Акцент","Accent")
            value: Ui.prefs.theme.accent
            onPicked: hex => { Player.setOption("accentMode","color"); Player.setThemeField("accent",hex) }
        }
        SwitchRow {
            visible: Ui.prefs.accentMode !== "off"
            label: Ui.adaptiveAccent ? Ui.t("Свой второй оттенок", "Custom second color") :
                                       Ui.t("Градиент акцентного цвета","Second accent")
            checked: Ui.prefs.theme.accentGrad
            onToggle: Player.setThemeField("accentGrad",!checked)
        }
        ColorField {
            objectName: "accentEnd"
            visible: Ui.prefs.accentMode !== "off" && Ui.prefs.theme.accentGrad
            label: Ui.t("Второй цвет градиента","Gradient end")
            value: Ui.prefs.theme.accent2
            onPicked: hex => Player.setThemeField("accent2",hex)
        }
        SwitchRow {
            label: Ui.t("Свечение обложки и кнопки воспроизведения", "Artwork and play button glow")
            checked: Ui.prefs.ambientGlow
            onToggle: Player.setOption("ambientGlow", !checked)
        }
        Rectangle { Layout.fillWidth: true; implicitHeight: 1; color: Ui.glassEdge }
        RowLayout {
            Layout.fillWidth: true
            spacing: 12
            Art {
                Layout.preferredHeight: 44
                Layout.preferredWidth: 44
                pixels: 96
                tint: false
                url: visible ? Player.track.coverUrl || "" : ""
            }
            ColumnLayout {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                spacing: 3
                LabelText {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    text: Ui.t("Палитра обложки", "Artwork palette")
                    font.weight: Font.Bold
                }
                LabelText {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    wrapMode: Text.Wrap
                    color: Ui.settingsHint
                    size: 12
                    text: Player.hasColor ? Ui.t("Фон и акцент сохранят цвета этого трека.", "Keep this track’s colors for the background and accent.") :
                                            Ui.t("Выбери трек с обложкой.", "Choose a track with artwork.")
                }
            }
            SettingButton {
                objectName: "capturePalette"
                text: Ui.t("Закрепить цвета", "Lock colors")
                enabled: Player.hasColor
                onClicked: Ui.themes.capture()
            }
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 0
        objectName: "material"
        SettingChoice {
            Layout.fillWidth: true
            labels: [Ui.t("Выкл.","Off"),"Mica","Acrylic","HyperGlass"]
            selected: Math.max(0,["off","mica","acrylic","hyperglass"].indexOf(Ui.prefs.windowEffect))
            onChosen: i => Player.setOption("windowEffect",["off","mica","acrylic","hyperglass"][i])
        }
        SettingRail {
            defaultValue: 38
            visible: Ui.prefs.windowEffect === "hyperglass"
            label: Ui.t("Матовость", "Glass frost")
            number: Ui.prefs.hyperglassFrost
            unit: "%"
            onChange: v => Player.setOption("hyperglassFrost", v)
        }
        SettingRail {
            defaultValue: 55
            visible: Ui.prefs.windowEffect === "hyperglass"
            label: Ui.t("Затемнение стекла", "Glass tint")
            number: Ui.prefs.hyperglassTint
            unit: "%"
            onChange: v => Player.setOption("hyperglassTint", v)
        }
        SwitchRow {
            objectName: "glassSystemBlur"
            visible: Ui.clearGlass && Qt.platform.os === "windows"
            label: Ui.t("Размытие за окном", "Blur behind window")
            checked: !!Ui.prefs.hyperglassBlur
            onToggle: Player.setOption("hyperglassBlur", !checked)
        }
        LabelText {
            visible: Ui.clearGlass && !!Ui.prefs.hyperglassBlur && Window.window?.materialId !== 3
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            size: 12
            text: Ui.t("Системное размытие недоступно. Стекло остаётся прозрачным.",
                       "System blur is unavailable. The glass stays transparent.")
        }
        SettingRail {
            defaultValue: 45
            visible: Ui.prefs.windowEffect === "acrylic"
            label: Ui.t("Прозрачность окна","Window transparency")
            end: 60; number: Ui.prefs.acrylicTransparency; unit: "%"
            onChange: v => Player.setOption("acrylicTransparency", v)
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 0
        objectName: "background"
        SettingChoice {
            objectName: "backgroundMode"
            Layout.fillWidth: true
            labels: [Ui.t("Стандарт","Default"),Ui.t("Цвет","Color"),Ui.t("Градиент","Gradient"),Ui.t("Обложка","Cover")]
            selected: Ui.translucentSettings ? -1 : ["default","color","gradient","cover"].indexOf(Ui.prefs.theme.bgMode)
            onChosen: i => {
                Player.setOption("windowEffect","off")
                Player.setThemeField("bgMode",["default","color","gradient","cover"][i])
            }
        }
        LabelText {
            visible: Ui.translucentSettings
            Layout.fillWidth: true
            wrapMode: Text.Wrap
            color: Ui.settingsHint
            size: 12
            text: Ui.t("При выборе фона материал окна отключится.",
                       "Choosing a background turns off the window material.")
        }
        RowLayout {
            visible: Ui.coverTheme
            Layout.fillWidth: true
            spacing: 12
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                wrapMode: Text.Wrap
                color: Ui.settingsHint
                size: 12
                text: Player.hasColor ? Ui.t("Цвета фона меняются вместе с обложкой.",
                                             "Background colors follow the artwork.") :
                                        Ui.t("Без обложки используется стандартная палитра.",
                                             "The default palette is used when artwork is missing.")
            }
            Rectangle {
                Layout.preferredWidth: 64
                Layout.preferredHeight: 8
                radius: 4
                Accessible.ignored: true
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: Ui.coverPalette.main }
                    GradientStop { position: 1; color: Ui.coverPalette.edge }
                }
            }
        }
        ColorField {
            objectName: "backgroundColor"
            visible: Ui.manualBackground
            label: Ui.t("Цвет фона","Background")
            value: Ui.prefs.theme.bgColor
            onPicked: hex => Player.setThemeField("bgColor",hex)
        }
        ColorField {
            objectName: "backgroundColor2"
            visible: !Ui.translucentSettings && Ui.prefs.theme.bgMode === "gradient"
            label: Ui.t("Второй цвет","Second color")
            value: Ui.prefs.theme.bgColor2
            onPicked: hex => Player.setThemeField("bgColor2",hex)
        }
        SettingRail {
            defaultValue: 145
            visible: !Ui.translucentSettings && Ui.prefs.theme.bgMode === "gradient"
            label: Ui.t("Угол градиента","Gradient angle")
            number: Ui.prefs.theme.bgAngle; end: 360; unit: "°"
            onChange: v => Player.setThemeField("bgAngle",v)
        }
        SettingRail {
            visible: Ui.coverTheme
            label: Ui.t("Сила подсветки", "Glow intensity")
            defaultValue: 100
            number: Ui.prefs.theme.bgGlow ?? 100
            end: 200; unit: "%"
            onChange: v => Player.setThemeField("bgGlow",v)
        }
        SettingRail {
            visible: !Ui.translucentSettings
            label: Ui.t("Затемнение фона", "Background dimming")
            defaultValue: 0
            number: Ui.prefs.theme.bgShade ?? 0
            end: 90; unit: "%"
            onChange: v => Player.setThemeField("bgShade",v)
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 2
        objectName: "artwork"
        SettingChoice {
            Layout.fillWidth: true
            labels: [Ui.t("Квадрат","Square"),Ui.t("На весь блок","Full panel")]
            selected: Ui.prefs.playerCoverMode === "full" ? 1 : 0
            onChosen: i => Player.setOption("playerCoverMode", i ? "full" : "square")
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 2
        objectName: "tint"
        SettingChoice {
            Layout.fillWidth: true
            labels: [Ui.t("Без тонировки","No tint"),Ui.t("Цвет","Color"),"Windows"]
            selected: ["off","color","accent"].indexOf(Ui.prefs.coverTintMode)
            onChosen: i => Player.setOption("coverTintMode",["off","color","accent"][i])
        }
        RowLayout {
            visible: Ui.prefs.coverTintMode === "color"
            Layout.fillWidth: true
            ColorField {
                label: Ui.t("Цвет","Color")
                value: Ui.prefs.coverTintColor
                onPicked: hex => Player.setOption("coverTintColor",hex)
            }
            SettingButton {
                objectName: "monochromeCover"
                text: Ui.t("Ч/Б","B&W")
                extent: 32
                selected: Ui.prefs.coverTintColor === "#000000" && Ui.prefs.coverTint === 1
                onClicked: {
                    Player.setOption("coverTintColor","#000000")
                    Player.setOption("coverTint",1)
                }
            }
        }
        SettingRail {
            defaultValue: 45
            visible: Ui.prefs.coverTintMode !== "off"
            label: Ui.prefs.coverTintMode === "color" && Ui.prefs.coverTintColor === "#000000"
                ? Ui.t("Обесцвечивание","Desaturation") : Ui.t("Тонировка","Tint")
            number: Math.round(Ui.prefs.coverTint * 100); step: 2; unit: "%"
            onChange: v => Player.setOption("coverTint", v / 100)
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 14
            Art {
                objectName: "coverPreview"
                Layout.preferredWidth: 112
                Layout.preferredHeight: 112
                radius: 12
                pixels: 224
                url: visible ? Player.track.coverUrl || Ui.appIcon : ""
            }
            ColumnLayout {
                Layout.fillWidth: true
                LabelText { text: Ui.t("Предпросмотр","Preview") }
                LabelText {
                    Layout.fillWidth: true
                    text: Player.track.coverUrl ? Player.track.title : Ui.t("Нет обложки","No artwork")
                    color: Ui.settingsHint
                    elide: Text.ElideRight
                }
            }
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 2
        objectName: "transparency"
        SwitchRow { label: Ui.t("Прозрачные обложки","Translucent artwork"); checked: Ui.prefs.coverEffect === "acrylic"; onToggle: Player.setOption("coverEffect", checked ? "off" : "acrylic") }
        SettingRail {
            defaultValue: Ui.themes.source?.appearance.coverTransparency ?? 35
            visible: Ui.prefs.coverEffect === "acrylic"
            label: Ui.t("Прозрачность обложек","Artwork transparency")
            number: Ui.prefs.coverTransparency; end: 60; unit: "%"
            onChange: v => Player.setOption("coverTransparency", v)
        }
    }
    SettingGroup {
        id: icons
        visible: Ui.appearanceTab === 1
        objectName: "appIcon"
        readonly property var names: Ui.ru
            ? ["Волна","Вспышка","Поток","Старт","W","Диск","Эхо","Нота","Фаза","Искра","Сердце","Слушать"]
            : ["Wave","Flash","Flow","Play","W","Disc","Echo","Note","Phase","Spark","Heart","Listen"]
        readonly property var black: Player.appIcons.filter(key => key === "icon" || key.endsWith("-dark"))
        readonly property var white: Player.appIcons.filter(key => key.endsWith("-light"))
        readonly property bool light: white.includes(Ui.prefs.appIcon)
        readonly property var variants: light ? white : black
        readonly property int current: variants.indexOf(Ui.prefs.appIcon)
        trailing: LabelText {
            text: icons.names[icons.current] || ""
            size: 12
            color: Ui.muted
        }
        SettingChoice {
            objectName: "appIconColor"
            labels: [Ui.t("Чёрная","Black"), Ui.t("Белая","White")]
            selected: icons.light ? 1 : 0
            onChosen: i => Player.setOption("appIcon", (i ? icons.white : icons.black)[Math.max(0, icons.current)])
        }
        GridLayout {
            Layout.fillWidth: true
            columns: 6
            columnSpacing: 4
            rowSpacing: 4
            Repeater {
                model: icons.visible ? icons.variants : []
                delegate: SettingButton {
                    id: tile
                    required property int index
                    required property string modelData
                    objectName: "appIcon-" + modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 48
                    extent: Math.min(60, width)
                    label: icons.names[index]
                    hint: label
                    selected: Ui.prefs.appIcon === modelData
                    Accessible.checked: selected
                    surface: selected ? Ui.highlightSurface : "transparent"
                    onClicked: Player.setOption("appIcon", modelData)
                    contentItem: Rectangle {
                        color: "transparent"
                        radius: tile.rounding
                        border.color: tile.selected ? Ui.accent : "transparent"
                        border.width: 2
                        Image {
                            anchors.centerIn: parent
                            width: Math.min(parent.width, parent.height) * .76
                            height: width
                            source: "qrc:/sewer/assets/" + tile.modelData + ".png"
                            sourceSize.width: 128
                            mipmap: true
                        }
                    }
                }
            }
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 1
        objectName: "layout"
        SettingChoice {
            Layout.fillWidth: true
            labels: [Ui.t("Классика","Classic"),Ui.t("Волна SoundCloud","SoundCloud wave"),Ui.t("Живая волна","Live wave")]
            selected: ["classic","waveform","live"].indexOf(Ui.prefs.progressBarStyle)
            onChosen: i => Player.setOption("progressBarStyle",["classic","waveform","live"][i])
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 1
        objectName: "scroll"
        SwitchRow {
            label: Ui.t("Анимация при прокрутке","Animate while scrolling")
            checked: Ui.liquidScroll
            onToggle: Ui.setScrollOption("liquidScroll", !checked)
        }
        LabelText {
            visible: Ui.reduced && Ui.liquidScroll
            Layout.fillWidth: true
            wrapMode: Text.WordWrap
            text: Ui.t("Чтобы вернуть эффект, отключи «Меньше анимаций» в разделе «Система».",
                       "The effect is paused while Reduce motion is on.")
        }
        SettingRail {
            defaultValue: 40
            enabled: Ui.liquidActive
            label: Ui.t("Раздвигать строки при прокрутке","Spread strength")
            start: 10; end: 200; step: 5; unit: "%"
            number: Ui.liquidStrength
            onChange: v => Ui.setScrollOption("liquidStrength", v)
        }
        SettingRail {
            defaultValue: 200
            enabled: Ui.liquidActive
            label: Ui.t("Скорость возврата строк","Return speed")
            start: 50; end: 200; step: 5; unit: "%"
            number: Ui.liquidReturnSpeed
            onChange: v => Ui.setScrollOption("liquidReturnSpeed", v)
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 1
        objectName: "type"
        GridLayout {
            Layout.fillWidth: true
            columns: width >= 480 ? 4 : 2
            rowSpacing: 7; columnSpacing: 7
            Repeater {
                model: root.fonts
                delegate: SettingButton {
                    id: fontOption
                    required property string modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    extent: 36
                    label: modelData
                    contentItem: LabelText {
                        text: fontOption.modelData
                        font.family: fontOption.modelData
                        horizontalAlignment: Text.AlignHCenter
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 10
                    }
                    selected: Ui.family === modelData
                    onClicked: Player.setOption("interfaceFont",modelData)
                }
            }
            SettingButton {
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                extent: 36
                label: Ui.t("Добавить шрифт TTF","Import TTF")
                contentItem: LabelText {
                    text: Ui.t("+ Добавить шрифт","+ Import TTF")
                    horizontalAlignment: Text.AlignHCenter
                    fontSizeMode: Text.HorizontalFit
                    minimumPixelSize: 10
                }
                onClicked: chooseFont.open()
            }
        }
        SettingButton {
            visible: !!Player.customFont && !root.fonts.includes(Player.customFont)
            Layout.fillWidth: true
            label: Player.customFont
            contentItem: LabelText { text: Player.customFont; horizontalAlignment: Text.AlignHCenter; leftPadding: 8; rightPadding: 8 }
            selected: Ui.family === Player.customFont
            onClicked: Player.setOption("interfaceFont",Player.customFont)
        }
        SettingRail {
            defaultValue: 100
            label: Ui.t("Размер текста","Font size")
            number: Ui.prefs.interfaceFontSize; start: 90; end: 110; unit: "%"
            onChange: v => Player.setOption("interfaceFontSize", v)
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 1
        objectName: "panels"
        SettingChoice {
            label: Ui.t("Список треков", "Track list")
            labels: [Ui.t("Слева", "Left"), Ui.t("Снизу", "Bottom"), Ui.t("Справа", "Right")]
            selected: Ui.bottomDock ? 1 : Ui.prefs.playerLibrarySide === "left" ? 0 : 2
            onChosen: i => Ui.dock(["left", "bottom", "right"][i])
        }
        Repeater {
            model: [["effects",Ui.eq],["lyrics",Ui.lyrics]]
            delegate: ColumnLayout {
                id: placement
                required property var modelData
                readonly property string kind: modelData[0]
                readonly property var options: ["sidebar","window"]
                Layout.fillWidth: true
                SettingChoice {
                    label: placement.modelData[1]
                    Layout.fillWidth: true
                    labels: [Ui.t("На панели","Sidebar"), Ui.t("В окне","Window")]
                    selected: placement.options.indexOf(Ui.placement(placement.kind))
                    onChosen: i => Ui.setPlacement(placement.kind,placement.options[i])
                }
            }
        }
    }
    SettingGroup {
        visible: Ui.appearanceTab === 1
        objectName: "controls"
        SwitchRow {
            objectName: "glassPanels"
            label: Ui.t("Стеклянные панели", "Glass panels")
            checked: Ui.prefs.glassPanels !== false
            onToggle: Player.setOption("glassPanels", !checked)
        }
        SettingRail {
            defaultValue: Ui.themes.source?.v.radius ?? 20
            label: Ui.t("Радиус углов","Corner radius")
            number: Ui.radius; end: 28; unit: " px"
            onChange: v => Player.setThemeField("radius",v)
        }
        SwitchRow {
            label: Ui.t("Автоматически скрывать верхнюю панель","Auto-hide top bar")
            checked: Ui.prefs.autoHideTopbar
            onToggle: Player.setOption("autoHideTopbar", !checked)
        }
        Repeater {
            model: [["miniPlayer",Ui.t("Мини-плеер","Mini player")],["history",Ui.history],["playlists",Ui.playlists]]
            delegate: SwitchRow {
                required property var modelData
                label: modelData[1]
                checked: !Ui.prefs.uiHidden[modelData[0]]
                onToggle: {
                    const hidden = Object.assign({},Ui.prefs.uiHidden)
                    hidden[modelData[0]] = checked
                    Player.setOption("uiHidden",hidden)
                }
            }
        }
        SettingButton {
            visible: ["miniPlayer", "history", "playlists"].some(key => Ui.prefs.uiHidden[key])
            text: Ui.t("Показать все элементы", "Show everything")
            extent: 32
            onClicked: Player.setOption("uiHidden", {})
        }
    }
}
