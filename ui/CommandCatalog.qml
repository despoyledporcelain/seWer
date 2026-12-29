pragma ComponentBehavior: Bound
import QtQuick
import SeWer

QtObject {
    id: catalog
    readonly property var actions: [
        ["playing", "Сейчас играет", "Now playing", "плеер текущий трек player current track", "topbar/player"],
        ["queue", "Открыть очередь", "Open queue", "далее next", "queue/toggle"],
        ["history", "История", "History", "недавние recent", "topbar/history"],
        ["recap", "Итоги прослушиваний", "Listening recap", "неделя месяц статистика week month stats", "equalizer"],
        ["playlists", "Плейлисты", "Playlists", "списки lists", "topbar/playlists"],
        ["library", "Мои треки", "My tracks", "библиотека музыка library music", "topbar/tracks"],
        ["search", "Поиск в SoundCloud", "Search SoundCloud", "найти песню артиста find artist song", "topbar/search"],
        ["feed", "Лента SoundCloud", "SoundCloud feed", "подписки новости подписок repost following", "wave"],
        ["lyrics", "Открыть текст песни", "Open lyrics", "слова words", "player/lyrics"],
        ["effects", "Открыть эквалайзер", "Open equalizer", "звук эффекты скорость тон eq effects speed pitch", "player/equalizer"],
        ["favorites", "Избранное", "Favorites", "локальные сердечко local favourites", "heart1"],
        ["files", "Добавить файлы", "Add files", "открыть музыка open files", "party/plus", "Ctrl+O"],
        ["folder", "Выбрать папку", "Choose folder", "локальная музыка local music", "topbar/source-folder", "Ctrl+Shift+O"],
        ["settings", "Настройки", "Settings", "параметры preferences", "settings"]
    ]
    readonly property var settings: Object.keys(Ui.settingsCatalog.groups).map(key => {
        const group = Ui.settingsCatalog.groups[key]
        const page = Ui.settingsCatalog.pages[group[0]]
        return { kind: "setting", key, title: group[Ui.ru ? 1 : 2], detail: page[Ui.ru ? 0 : 1],
            icon: page[2], filter: Ui.settingsCatalog.normalize(page.slice(0, 2).concat(group.slice(1, 4)).join(" ")) }
    })
    readonly property var commands: actions.map(a => ({
        kind: "command", key: a[0], title: a[Ui.ru ? 1 : 2], detail: a[5] || "",
        icon: a[4], filter: Ui.settingsCatalog.normalize(a.slice(1, 4).join(" "))
    }))
    readonly property var themes: Ui.themes.all.map(entry => ({
        kind: "theme", key: entry.id, title: entry.name, entry,
        detail: entry.aliases ? Ui.t("Тема", "Theme") : Ui.t("Моя тема", "My theme"),
        filter: Ui.settingsCatalog.normalize([entry.name, entry.aliases].join(" "))
    }))
    readonly property var playlists: {
        const rows = []
        function add(list, cloud) {
            if (!list.title || (cloud && !list.id)) return
            const detail = list.spotify ? "Spotify" : cloud ? "SoundCloud" : Ui.t("На устройстве", "On device")
            rows.push({ kind: "playlist", key: cloud ? String(list.id) : list.title, cloud,
                title: list.title, detail, icon: "topbar/playlists",
                filter: Ui.settingsCatalog.normalize([list.title, list.owner || "", detail].join(" ")) })
        }
        for (const list of Player.localLists) add(list, false)
        if (Player.online) for (const list of Player.cloudLists) add(list, true)
        return rows
    }
    function matching(text: string): var {
        const terms = text.split(" ")
        const groups = [[], [], []]
        // Match whole category words only, so "the" doesn't return every theme.
        const themeTerms = terms.filter(term => !["темы", "тема", "themes", "theme"].includes(term))
        for (const rows of [commands, settings, playlists, themes]) {
            for (const row of rows) {
                const query = row.kind === "theme" ? themeTerms : terms
                if (!query.every(term => row.filter.includes(term))) continue
                const title = Ui.settingsCatalog.normalize(row.title)
                const themeMatch = row.kind === "theme" && (query.length < terms.length || row.filter.split(" ").includes(text))
                const rank = title === text ? 0 : (title.startsWith(text) || themeMatch) ? 1 : 2
                groups[rank].push(row)
            }
        }
        return groups[0].concat(groups[1], groups[2])
    }
    function find(query: string): var {
        const text = Ui.settingsCatalog.normalize(query)
        if (!text) return commands
        const direct = matching(text)
        if (direct.length || text.length < 3) return direct
        return matching(Ui.settingsCatalog.alternative(text))
    }
    function run(row: var) {
        if (row.kind === "theme") { Ui.themes.choose(row.key); return }
        if (row.kind === "setting") { Ui.settingsGroupRequested(row.key); return }
        if (row.kind === "playlist") { Ui.openPlaylist(row.cloud, row.key, false, null); return }
        switch (row.key) {
        case "playing": Ui.openPlaying(); break
        case "recap": Ui.navigate("history"); Ui.recapRequested(); break
        case "search": Ui.navigate("search"); Qt.callLater(Ui.searchRequested); break
        case "queue": Ui.navigate("player"); Ui.collapsed = null; Ui.panelName = "queue"; break
        case "feed": if (Ui.page !== "feed") Ui.toggleFeed(); break
        case "favorites": Player.selectSource("favorites"); Ui.navigate("tracks"); break
        case "effects":
        case "lyrics":
            Ui.navigate("player")
            if (!Ui.externalOpen(row.key) && Ui.panelName !== row.key &&
                !(row.key === "lyrics" && Ui.inlineText)) Ui.togglePanel(row.key)
            break
        case "files": Ui.filesRequested(); break
        case "folder": Ui.folderRequested(); break
        default: Ui.navigate(row.key)
        }
    }
}
