import QtQuick

QtObject {
    // Shared by navigation, headings and search. Both languages remain searchable.
    readonly property var pages: ({
        library: ["Библиотека", "Library", "topbar/source-folder", "SoundCloud и музыка на компьютере", "SoundCloud and local music"],
        playback: ["Воспроизведение", "Playback", "player/equalizer", "Звук и переходы между треками", "Sound and track transitions"],
        lyrics: ["Тексты песен", "Lyrics", "player/lyrics", "Источники текста, подсветка и прокрутка", "Sources, display and timing"],
        appearance: ["Оформление", "Appearance", "theme", "Темы, интерфейс и обложки", "Themes, interface and artwork"],
        discord: ["Discord", "Discord", "settings/discord", "Статус прослушивания в профиле", "Listening activity on your profile"],
        system: ["Система", "System", "system", "Язык и поведение приложения", "Language and app behavior"],
        integrations: ["Интеграции", "Integrations", "topbar/party", "Подключение игр и приложений", "Connect games and apps"],
        about: ["О приложении", "About", "about", "Версия, ссылки и обновления", "Version, links and releases"]
    })
    // [page, Russian heading, English heading, additional terms, appearance tab]
    readonly property var groups: ({
        account: ["library","SoundCloud","SoundCloud","аккаунт вход выйти облако лайки источник профиль sign in out account likes cloud source refresh"],
        spotify: ["library","Импорт из Spotify","Import from Spotify","спотифай спотифая перенос архив плейлисты лайки zip json playlists liked songs archive"],
        local: ["library","Локальная музыка","Local music","папка отвязать выбрать добавить файлы минимальная длительность folder unlink choose add files minimum duration"],
        downloads: ["library","Загрузки и станции","Downloads and stations","автоплей автовоспроизведение папка сохранить autoplay folder"],
        connection: ["library","Подключение","Connection","прокси порт proxy http happ soundcloud сеть network"],
        fade: ["playback","Кроссфейд","Crossfade","длительность пресеты переход между треками кривая мощность плавно линейно пропустить вступление коротких crossfade curve power smooth linear skip intro preset duration radio mix short cut"],
        equalizer: ["playback","Эквалайзер","Equalizer","частоты вокал бас звук пресеты equalizer bands bass vocal presets"],
        dota: ["integrations","Dota 2","Dota 2","дота победа музыка симуляция игровой трон gsi game simulate steam victory music"],
        sound: ["playback","Воспроизведение треков","Playback options","продолжать запуск скорость тон повтор перемешать autoplay resume launch sound speed pitch shuffle repeat"],
        words: ["lyrics","Отображение","Display","встроенная боковая панель окно расположение центр размер текста полный экран клавиша f sidebar window placement center size fullscreen"],
        sync: ["lyrics","Синхронизация","Sync","прокручивать сдвиг следовать слова строки эффект подсветка свечение подъём смещение задержка follow word line effect glow lift offset delay"],
        sources: ["lyrics","Источники текста","Lyrics lookup","искать сеть источники онлайн порядок lrclib genius online sources search"],
        presets: ["appearance","Готовые темы","Theme presets","стандарт обложка сияние закат винил default cover mica acrylic hyperglass aurora sunset vinyl",0],
        accent: ["appearance","Акцент","Accent","цвет обложка второй градиент палитра закрепить свечение windows color cover gradient palette capture glow",0],
        material: ["appearance","Материал окна","Window material","стекло матовость затемнение размытие за окном прозрачность glass frost tint blur behind window transparency mica acrylic hyperglass",0],
        background: ["appearance","Фон","Background","цвет градиент угол обложка подсветка затемнение color gradient angle cover",0],
        saved: ["appearance","Мои темы","My themes","сохранить обновить копия название удалить save update copy delete name",0],
        layout: ["appearance","Шкала воспроизведения","Progress bar","интерфейс классика волна soundcloud interface classic live wave",1],
        scroll: ["appearance","Прокрутка списков","Liquid scrolling","интерфейс жидкая скролл скроллинг расстояние возврат строк анимация сила расхождения скорость схождения треки interface spread strength return speed motion",1],
        type: ["appearance","Шрифт и размер","Font and size","интерфейс текст импорт ttf nunito inter comfortaa rubik ibm plex sans text import interface",1],
        panels: ["appearance","Размещение панелей","Panel placement","эквалайзер текст песни окно встроенная боковая lyrics equalizer window sidebar interface интерфейс",1],
        controls: ["appearance","Элементы интерфейса","Interface elements","стеклянные панели стекло обычные плоские блики скругление автоматически скрывать верхнюю панель мини плеер история плейлисты вернуть glass panels flat reflections radius corner auto hide top bar mini player history playlists show",1],
        artwork: ["appearance","Обложка в плеере","Player artwork","обложки квадрат на весь блок cover square full panel",2],
        tint: ["appearance","Тонировка обложек","Artwork tint","обложки цвет окраска windows color cover",2],
        transparency: ["appearance","Прозрачность обложек","Artwork transparency","обложки эффект прозрачные translucent cover effect",2],
        presence: ["discord","Статус в Discord","Rich Presence","показывать слушаю статус подключение connected show listening status"],
        activity: ["discord","Что показывать в статусе","Activity details","пауза время прогресс с начала скрывать pause hide time elapsed progress"],
        language: ["system","Язык приложения","App language","русский английский english russian"],
        appIcon: ["system","Иконка приложения","App icon","значок сердце логотип трей интерфейс heart logo tray interface ярлык рабочий стол пуск панель задач shortcut desktop taskbar start"],
        windowSize: ["system","Размер окна","Window size","интерфейс пресеты стандарт высокий 900 700 tall standard interface presets"],
        windows: ["system","Запуск и закрытие","Startup and closing","запускать windows сворачивать трей автозапуск start launch minimize tray close"],
        desktopIsland: ["system","Мини-плеер сверху экрана","Top of screen mini player","островок капсула миниплеер поверх окон свернуть трей скрывать полноэкранные игры приложения полный экран dynamic island desktop overlay minimize fullscreen games apps"],
        motion: ["system","Анимации и подсказки","Animations and tooltips","меньше уменьшить движение эффекты всплывающие при наведении тултипы кнопок reduce motion effects hints hover"],
        info: ["about","seWer","seWer","скачать github версия релизы version download releases"],
        updates: ["about","Обновления","Updates","установить проверить автоматически версия download install auto update"],
        feedback: ["about","Обратная связь","Feedback","ошибка баг проблема сообщить предложить идею github issue bug report idea feature request"],
        releases: ["about","История обновлений","Release history","версии изменения релизы version changes"]
    })

    function normalize(text: string): string {
        return text.toLowerCase().replace(/ё/g,"е").replace(/[-–]/g," ").trim().replace(/\s+/g," ")
    }
    function alternative(query: string): string {
        const en = "qwertyuiop[]asdfghjkl;'zxcvbnm,."
        const ru = "йцукенгшщзхъфывапролджэячсмитьбю"
        return query.toLowerCase().split("").map(c => {
            const a = en.indexOf(c), b = ru.indexOf(c)
            return a >= 0 ? ru[a] : b >= 0 ? en[b] : c
        }).join("")
    }
    function matchGroups(terms: list<string>): list<string> {
        const query = terms.join(" ")
        const exact = [], headings = [], other = []
        for (const key of Object.keys(groups)) {
            const g = groups[key]
            const titles = [normalize(g[1]), normalize(g[2])]
            if (titles.includes(query)) exact.push(key)
            else if (titles.some(title => terms.every(term => title.includes(term)))) headings.push(key)
            else {
                const text = normalize(pages[g[0]].slice(0,2).concat(g.slice(1,4)).join(" "))
                if (terms.every(term => text.includes(term))) other.push(key)
            }
        }
        return exact.concat(headings, other)
    }
    function find(query: string): list<string> {
        const text = normalize(query)
        if (!text) return []
        const direct = matchGroups(text.split(" "))
        return direct.length || text.length < 3 ? direct : matchGroups(alternative(text).split(" "))
    }
}
