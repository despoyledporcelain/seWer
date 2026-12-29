pragma ComponentBehavior: Bound
import QtQuick
import SeWer

QtObject {
    id: library
    readonly property var labels: ({
        cover: ["Обложка", "Cover"], aurora: ["Сияние", "Aurora"],
        sunset: ["Закат", "Sunset"], vinyl: ["Винил", "Vinyl"],
        nocturne: ["Ноктюрн", "Nocturne"], grove: ["Роща", "Grove"],
        radio: ["Радио", "Radio"], orbit: ["Орбита", "Orbit"],
        default: ["Стандарт", "Standard"], mica: ["Mica", "Mica"],
        acrylic: ["Acrylic", "Acrylic"], hyperglass: ["HyperGlass", "HyperGlass"]
    })
    readonly property var descriptions: ({
        cover: Ui.t("Свет и акцент из обложки", "Light and accents from the artwork"),
        aurora: Ui.t("Мята, звёзды и живая волна", "Mint, stars and a live wave"),
        sunset: Ui.t("Тёплый свет и крупная обложка", "Warm light and full artwork"),
        vinyl: Ui.t("Сепия и матовые панели", "Sepia and matte panels"),
        nocturne: Ui.t("Сиреневый свет и текст по центру", "Lilac light and centered lyrics"),
        grove: Ui.t("Матовый зелёный без свечения", "Matte green without glow"),
        radio: Ui.t("Янтарная волна и треки внизу", "Amber waveform with tracks below"),
        orbit: Ui.t("Голубой визуализатор на всю панель", "Full-panel blue visualizer"),
        default: Ui.t("Нейтральный фон без акцента", "Neutral background without accents"),
        mica: Ui.t("Оттенок рабочего стола", "Desktop tint"),
        acrylic: Ui.t("Полупрозрачная обложка", "Translucent cover"),
        hyperglass: Ui.t("Матовое стекло и мягкие края", "Frosted glass and soft edges")
    })
    readonly property var builtIns: Player.builtInThemes.map(entry => {
        const names = labels[entry.id] ?? [entry.id, entry.id]
        return Object.assign({}, entry, { name: names[Ui.ru ? 0 : 1], description: descriptions[entry.id],
                                         aliases: names.join(" ") + " " + descriptions[entry.id] })
    })
    readonly property var saved: Ui.prefs.userThemes.map(entry => Object.assign({}, entry, {
        name: entry.name || entry.v.accent.toUpperCase(), aliases: ""
    }))
    readonly property var all: builtIns.concat(saved)
    readonly property var source: all.find(entry => entry.id === Ui.prefs.themeSource)
    readonly property bool dirty: !Ui.prefs.theme.preset
    readonly property bool editable: !!source && !source.aliases
    readonly property string name: source?.name || Ui.t("Своя тема", "Custom theme")
    readonly property var current: ({ v: Ui.prefs.theme, appearance: Ui.prefs })
    signal saveRequested()
    signal applied(string title)

    // Keep edits available while auditioning several presets in a row.
    property var previous: null
    function remember() {
        if (previous && !previous.theme.preset && !dirty) return
        const options = Ui.prefs
        const copy = { theme: options.theme, themeSource: options.themeSource }
        for (const key of Object.keys(builtIns[0].appearance)) copy[key] = options[key]
        previous = JSON.parse(JSON.stringify(copy))
    }
    function syncPanels(before: var) {
        for (const kind of ["lyrics", "effects", "party"]) {
            const key = kind === "effects" ? "fxPlacement" : kind + "Placement"
            if (before[key] !== Ui.prefs[key]) {
                Ui.closePanel(kind)
                Ui.collapsed = null
            }
        }
        if (Ui.prefs.visualCover && !before.visualCover) Ui.inlineText = false
    }
    function choose(id: string) {
        if (Ui.prefs.theme.preset === id) return
        remember()
        const before = Ui.prefs
        Player.applyTheme(id)
        syncPanels(before)
        if (Ui.page !== "settings" || Ui.section !== "appearance") applied(name)
    }
    function undo() {
        if (!previous) return
        const before = Ui.prefs
        Player.restoreAppearance(previous)
        previous = null
        syncPanels(before)
    }
    function capture() {
        const palette = Ui.trackPalette
        if (!palette) return
        remember()
        Player.customizeTheme({
            bgMode: "gradient", bgAngle: 145, bgShade: 0,
            bgColor: Ui.tint("#070914", palette.main, .26).toString(),
            bgColor2: Ui.tint("#080912", palette.edge, .13).toString(),
            accentGrad: true,
            accent: Ui.tint(palette.main, "#ffffff", .48).toString(),
            accent2: Ui.tint(palette.edge, "#ffffff", .45).toString()
        })
    }

    function colors(entry: var): var {
        const v = entry.v, a = entry.appearance
        const sleeve = v.bgMode === "cover" && a.windowEffect === "off"
        const adaptive = sleeve && a.accentMode === "cover"
        const accent = adaptive ? Ui.tint(Ui.coverPalette.main, "#ffffff", .48) :
                       a.accentMode === "cover" && Player.hasColor ? Player.coverColor :
                       a.accentMode === "windows" ? Ui.palette.highlight :
                       a.accentMode === "color" ? v.accent : "#b2b2b2"
        const end = a.accentMode !== "off" && v.accentGrad ? v.accent2 :
                    adaptive ? Ui.tint(Ui.coverPalette.edge, "#ffffff", .45) : accent
        return { accent, end, sleeve }
    }
}
