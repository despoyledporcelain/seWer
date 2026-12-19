<p align="center">
  <img src="media/orbit.png" width="100%" alt="seWer">
</p>

<h3 align="center">SoundCloud и музыка с компьютера в одном плеере для Windows</h3>

<p align="center">
  <a href="https://github.com/despoyledporcelain/seWer/releases/latest/download/seWer-Setup.exe"><img src="media/download.svg" width="132" alt="Скачать seWer для Windows x64"></a>&nbsp;
  <a href="#что-нового"><img src="media/changes.svg" width="146" alt="Что нового"></a>
</p>

<p align="center">
  <img src="media/player.png" width="100%" alt="Плеер seWer с обложкой Afterglow, звуковой волной и списком треков справа">
</p>

<p align="center">
  <a href="media/lyrics.png">Текст на весь экран</a> &nbsp;·&nbsp;
  <a href="media/equalizer.png">Эквалайзер</a>
</p>

## Что нового

### 1.1.0 · Музыка в движении

Нажмите на значок звуковой волны в правом верхнем углу плеера и выберите **liquid**, **silk** или **stars**. Визуализация движется в ритме трека и подхватывает цвета обложки или темы. Клавиша <kbd>F11</kbd> открывает её на весь экран, а стрелки меняют сцену.

Исправили зависание после перемотки. Клик по названию теперь плавно прокручивает список до текущего трека. Настройки запоминают открытый раздел и место прокрутки, пока вы слушаете музыку.

## Возможности

- **Станции SoundCloud.** Выберите «Станция» в меню трека. Песня продолжит играть с того же места, а рекомендации встанут после треков, которые вы добавили вручную.
- **Тексты песен.** Откройте текст на весь экран, чтобы следить за строками в такт музыке. Плеер читает файлы LRC рядом с треком и умеет искать слова в LRCLIB и Genius.
- **Оформление.** Оставьте в центре обложку, добавьте звёзды или включите визуализацию музыки. Нажмите <kbd>Ctrl</kbd> + <kbd>S</kbd> в плеере, чтобы свернуть список треков и увеличить обложку.
- **Звук.** Настройте семь полос эквалайзера, измените скорость и тональность по отдельности или задайте плавный переход между песнями.

## Обновления

В разделе **Настройки → О приложении → Обновления** можно проверить версию, посмотреть изменения и установить обновление. Установленный плеер загружает его в фоне и ждёт нажатия «Установить и перезапустить». В portable автоматической замены файлов нет.

[Сборки Windows](https://github.com/despoyledporcelain/seWer/actions/workflows/windows.yml) · [Стабильные выпуски](https://github.com/despoyledporcelain/seWer/releases) · [Как выпустить обновление](docs/UPDATES.ru.md)

## Сборка

**Windows x64** · [Скачать стабильную версию](https://github.com/despoyledporcelain/seWer/releases/latest/download/seWer-Setup.exe) или собрать плеер из исходников на C++20 и Qt Quick 6.8.3.

Установите CMake 4 и Ninja. В PowerShell 7 из корня проекта выполните команды по порядку.

~~~powershell
.\scripts\setup.ps1
.\scripts\build.ps1 -Jobs 4 -Test
.\scripts\portable.ps1
.\scripts\check-portable.ps1
~~~

Запустите `portable\seWer.exe`. Нажмите <kbd>Ctrl</kbd> + <kbd>O</kbd>, чтобы открыть музыку с компьютера. Для входа в SoundCloud откройте **Настройки → Библиотека**.

---

<p align="center">
  <a href="docs/GUIDE.ru.md#предпросмотр-интерфейса">Запуск Dev</a> &nbsp;·&nbsp;
  <a href="docs/GUIDE.ru.md#проверка">Проверка плеера</a> &nbsp;·&nbsp;
  <a href="docs/AUDIO-BENCH.ru.md">Замеры звука</a> &nbsp;·&nbsp;
  <a href="docs/SOUNDCLOUD-AUDIT.ru.md">Аудит SoundCloud</a>
</p>
