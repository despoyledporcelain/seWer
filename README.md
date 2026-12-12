<div align="center">
  <img src="docs/sewer-app-icon.png" width="80" alt="">
  <h1>seWer</h1>
  <p>A Windows music player that puts SoundCloud and local files in the same queue.</p>
  <p>
    <strong><a href="https://github.com/despoyledporcelain/seWer/releases/latest">Download for Windows 10 / 11 (x64)</a></strong> ·
    <a href="https://sewer-player.vercel.app/">Website</a> ·
    <a href="https://github.com/despoyledporcelain/seWer/issues/1">Video with sound</a> ·
    <a href="README.ru.md">Русский</a>
  </p>
  <img src="docs/sewer-teaser.gif" width="100%" alt="seWer player preview">
</div>

- **Wave** suggests SoundCloud tracks based on your likes and listening history.
- **Playback** includes crossfade, a seven-band equalizer and synced lyrics.
- **Listening rooms** let you play music in sync with friends.

<details>
<summary><strong>Screenshots</strong></summary>

<p align="center">
  <a href="docs/screens/player.webp"><img src="docs/screens/player.webp" width="32%" alt="Player and queue"></a>
  <a href="docs/screens/equalizer.webp"><img src="docs/screens/equalizer.webp" width="32%" alt="Equalizer"></a>
  <a href="docs/screens/lyrics.webp"><img src="docs/screens/lyrics.webp" width="32%" alt="Synced lyrics"></a>
</p>

</details>

<details>
<summary><strong>Build from source</strong></summary>

On Windows, install Node.js 22, stable Rust, the MSVC C++ build tools and WebView2. From the repository root, run

```powershell
npm ci
npm run app:dev
```

Run the tests and build the frontend in a second terminal.

```powershell
npm test
npm run build
```

</details>

[Release notes](https://github.com/despoyledporcelain/seWer/releases) · [Report a bug](https://github.com/despoyledporcelain/seWer/issues)

seWer is an independent SoundCloud client. Wave, queue and Plumpy settings icons by [Icons8](https://icons8.com).
