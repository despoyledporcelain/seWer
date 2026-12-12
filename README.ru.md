<div align="center">
  <img src="docs/sewer-app-icon.png" width="96" height="96" alt="">
  <h1>seWer</h1>
  <p><strong>SoundCloud и музыка с компьютера в одной очереди на Windows.</strong></p>
  <p>
    <a href="https://github.com/despoyledporcelain/seWer/releases/latest"><img src="https://img.shields.io/github/v/release/despoyledporcelain/seWer?style=for-the-badge&amp;label=%D0%A1%D0%BA%D0%B0%D1%87%D0%B0%D1%82%D1%8C%20%D0%B4%D0%BB%D1%8F%20Windows&amp;labelColor=25252b&amp;color=bbadff" alt="Скачать для Windows"></a>
  </p>
  <p>
    Windows 10 / 11 · x64 &nbsp; · &nbsp;
    <a href="https://github.com/despoyledporcelain/seWer/releases">Что нового</a> &nbsp; · &nbsp;
    <a href="https://github.com/despoyledporcelain/seWer/issues">Обратная связь</a> &nbsp; · &nbsp;
    <a href="README.md">English</a>
  </p>
  <img src="docs/sewer-teaser.gif" width="100%" alt="Анимированное превью плеера seWer">
  <p><a href="https://github.com/despoyledporcelain/seWer/issues/1">Смотреть видеообзор seWer со звуком</a></p>
</div>

## С чего начать

[Скачайте установщик](https://github.com/despoyledporcelain/seWer/releases/latest) и запустите его. Откройте папку с музыкой или найдите трек в SoundCloud. Песни из обоих источников можно добавлять в одну очередь.

| Раздел | Возможности |
| :--- | :--- |
| **Волна** | Открывайте новые треки в SoundCloud по мотивам недавних прослушиваний. |
| **Библиотека** | Собирайте плейлисты, возвращайтесь к истории прослушиваний и скачивайте треки на компьютер. |
| **Звук** | Смотрите порядок треков после перемешивания. Настраивайте кроссфейд, эквалайзер, скорость и высоту тона. |
| **Тексты** | Читайте тексты из LRCLIB и Genius. Если есть таймкоды, строки подсвечиваются в такт музыке. |
| **Комнаты** | Слушайте музыку синхронно с друзьями. Через Discord Rich Presence можно показывать, что играет сейчас. |
| **Оформление** | Подбирайте акцент под обложку, создавайте темы и переключайтесь на мини-плеер. Mica и Acrylic доступны на поддерживаемых системах. |

<details>
<summary><strong>Сборка из исходников</strong></summary>

Для Windows понадобятся Node.js 22, стабильная версия Rust, инструменты сборки MSVC C++ и WebView2. В корне репозитория выполните

```powershell
npm ci
npm run app:dev
```

Во втором терминале можно запустить тесты и собрать фронтенд.

```powershell
npm test
npm run build
```

[Карта проекта](AGENTS.md) · [Экраны плеера](src/features/) · [Нативная часть](src-tauri/src/) · [Тесты](tests/)

</details>

---

seWer — независимый клиент SoundCloud. Значки волны, очереди и Plumpy для настроек предоставлены [Icons8](https://icons8.com).
