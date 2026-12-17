import QtQuick

QtObject {
    // Shared by navigation, headings and search. Both languages remain searchable.
    readonly property var pages: ({
        library: ["Библиотека", "Library", "topbar/source-folder", "SoundCloud и музыка на компьютере", "SoundCloud and local music"],
        playback: ["Воспроизведение", "Playback", "player/equalizer", "Звук и переходы между треками", "Sound and track transitions"],
        lyrics: ["Тексты песен", "Lyrics", "player/lyrics", "Источники, вид и синхронизация", "Sources, display and timing"],
        appearance: ["Оформление", "Appearance", "theme", "Темы, интерфейс и обложки", "Themes, interface and artwork"],
        discord: ["Discord", "Discord", "settings/discord", "Статус прослушивания в профиле", "Listening activity on your profile"],
        system: ["Система", "System", "system", "Язык и поведение приложения", "Language and app behavior"],
        about: ["О приложении", "About", "about", "Версия, ссылки и обновления", "Version, links and releases"]
    })
    // [page, Russian heading, English heading, additional terms, appearance tab]
    readonly property var groups: ({
        account: ["library","SoundCloud","SoundCloud","аккаунт вход выйти облако лайки источник профиль sign in out account likes cloud source refresh"],
        local: ["library","Локальная музыка","Local music","папка обновить отвязать выбрать сканировать добавить файлы избранное минимальная длительность folder scan rescan unlink choose add files favorites minimum duration"],
        downloads: ["library","Загрузки и станции","Downloads and stations","автоплей автовоспроизведение папка сохранить autoplay folder"],
        connection: ["library","Подключение","Connection","прокси порт proxy http happ soundcloud сеть network"],
        fade: ["playback","Кроссфейд","Crossfade","длительность пресеты срез короткий радио микс flow dj preset duration radio mix short cut"],
        curve: ["playback","Переход между треками","Track transition","кроссфейд кривая мощность плавно линейно пропустить вступление коротких crossfade curve power smooth linear skip intro shorten"],
        sound: ["playback","Плеер","Player","продолжать запуск эквалайзер звук эффекты autoplay resume launch sound equalizer effects"],
        words: ["lyrics","Отображение","Display","боковая панель плеер окно расположение центр размер текста полный экран клавиша f sidebar player window placement center size fullscreen"],
        sync: ["lyrics","Синхронизация","Sync","следовать слова строки эффект подсветка свечение подъём смещение задержка follow word line effect glow lift offset delay"],
        sources: ["lyrics","Поиск текста","Lyrics lookup","искать сеть источники онлайн порядок lrclib genius online sources search"],
        presets: ["appearance","Готовые темы","Theme presets","стандарт обложка default cover mica acrylic hyperglass",0],
        accent: ["appearance","Акцент","Accent","цвет обложка второй градиент windows color cover gradient",0],
        material: ["appearance","Материал окна","Window material","стекло матовость затемнение прозрачность glass frost tint transparency mica acrylic hyperglass",0],
        background: ["appearance","Фон","Background","цвет градиент угол обложка color gradient angle cover",0],
        saved: ["appearance","Мои темы","My themes","сохранить название удалить save delete name",0],
        layout: ["appearance","Макет плеера","Player layout","интерфейс классика студия список слева справа шкала воспроизведения волна soundcloud progress bar interface studio v2 classic library left right live wave",1],
        scroll: ["appearance","Жидкая прокрутка","Liquid scrolling","интерфейс скролл скроллинг анимация сила расхождения скорость схождения треки interface spread strength return speed motion",1],
        type: ["appearance","Шрифт и размер","Font and size","интерфейс текст импорт ttf nunito inter comfortaa rubik ibm plex sans text import interface",1],
        panels: ["appearance","Размещение панелей","Panel placement","эквалайзер текст песни комната окно встроенная боковая плеер lyrics room equalizer window sidebar interface интерфейс",1],
        controls: ["appearance","Элементы интерфейса","Interface elements","скругление автоматически скрывать верхнюю панель мини плеер история плейлисты комната вернуть radius corner auto hide top bar mini player history playlists room show",1],
        artwork: ["appearance","Обложка в плеере","Player artwork","обложки квадрат на весь блок свечение декор звёзды ленты диско бас волны движение cover glow square full panel decorations stars try it disco bass intensity waves reach",2],
        tint: ["appearance","Тонировка обложек","Artwork tint","обложки цвет окраска windows color cover",2],
        transparency: ["appearance","Прозрачность обложек","Artwork transparency","обложки эффект прозрачные translucent cover effect",2],
        presence: ["discord","Rich Presence","Rich Presence","показывать слушаю статус подключение connected show listening status"],
        activity: ["discord","Детали статуса","Activity details","обложки soundcloud пауза время прогресс с начала скрывать covers pause hide time elapsed progress"],
        language: ["system","Язык приложения","App language","русский английский english russian"],
        windowSize: ["system","Размер окна","Window size","интерфейс пресеты легаси стандартный 900 700 legacy standard interface presets"],
        windows: ["system","Запуск и закрытие","Startup and closing","запускать windows сворачивать трей автозапуск start launch minimize tray close"],
        motion: ["system","Анимации","Animations","уменьшить движение эффекты reduce motion effects"],
        info: ["about","seWer","seWer","сайт github версия version website"],
        updates: ["about","Обновления","Updates","установить проверить автоматически версия download install auto update"],
        releases: ["about","История seWer Tauri","seWer Tauri history","версии изменения релизы version changes"]
    })

    function find(query: string): list<string> {
        const normalize = s => s.toLowerCase().replace(/ё/g,"е").replace(/[-–]/g," ")
        const terms = normalize(query).trim().split(/\s+/).filter(Boolean)
        if (!terms.length) return []
        return Object.keys(groups).filter(key => {
            const g = groups[key]
            const text = normalize(pages[g[0]].slice(0,2).concat(g.slice(1,4)).join(" "))
            return terms.every(term => text.includes(term))
        })
    }
}
