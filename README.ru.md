<div align="center">
  <img src="docs/sewer-app-icon.png" width="80" alt="">
  <h1>seWer</h1>
  <p>Плеер для Windows с общей очередью для SoundCloud и музыки с компьютера.</p>
  <p>
    <strong><a href="https://github.com/despoyledporcelain/seWer/releases/latest">Скачать для Windows 10 / 11 (x64)</a></strong> ·
    <a href="https://sewer-player.vercel.app/">Сайт</a> ·
    <a href="https://github.com/despoyledporcelain/seWer/issues/1">Видео со звуком</a> ·
    <a href="README.md">English</a>
  </p>
  <img src="docs/sewer-teaser.gif" width="100%" alt="Интерфейс плеера seWer">
</div>

- **Волна** подбирает музыку в SoundCloud по лайкам и истории.
- **Плеер** поддерживает кроссфейд, семиполосный эквалайзер и синхронные тексты песен.
- **Комнаты** позволяют слушать один трек вместе с друзьями.

<details>
<summary><strong>Скриншоты</strong></summary>

<p align="center">
  <a href="docs/screens/player.webp"><img src="docs/screens/player.webp" width="32%" alt="Плеер и очередь"></a>
  <a href="docs/screens/equalizer.webp"><img src="docs/screens/equalizer.webp" width="32%" alt="Эквалайзер"></a>
  <a href="docs/screens/lyrics.webp"><img src="docs/screens/lyrics.webp" width="32%" alt="Текст песни"></a>
</p>

</details>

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

</details>

[История версий](https://github.com/despoyledporcelain/seWer/releases) · [Сообщить об ошибке](https://github.com/despoyledporcelain/seWer/issues)

seWer — независимый клиент SoundCloud. Значки волны, очереди и Plumpy для настроек предоставлены [Icons8](https://icons8.com).
