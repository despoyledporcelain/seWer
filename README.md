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

Open a music folder or search SoundCloud. Wave suggests tracks based on your listening history. To listen together, start a room and invite friends.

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
