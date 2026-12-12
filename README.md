<div align="center">
  <img src="docs/sewer-app-icon.png" width="96" height="96" alt="">
  <h1>seWer</h1>
  <p><strong>SoundCloud and your local tracks. One queue on Windows.</strong></p>
  <p>
    <a href="https://github.com/despoyledporcelain/seWer/releases/latest"><img src="https://img.shields.io/github/v/release/despoyledporcelain/seWer?style=for-the-badge&amp;label=Download%20for%20Windows&amp;labelColor=25252b&amp;color=bbadff" alt="Download for Windows"></a>
  </p>
  <p>
    Windows 10 / 11 · x64 &nbsp; · &nbsp;
    <a href="https://github.com/despoyledporcelain/seWer/releases">Release notes</a> &nbsp; · &nbsp;
    <a href="https://github.com/despoyledporcelain/seWer/issues">Feedback</a> &nbsp; · &nbsp;
    <a href="README.ru.md">Русский</a>
  </p>
  <img src="docs/sewer-teaser.gif" width="100%" alt="Animated preview of the seWer music player">
  <p><a href="https://github.com/despoyledporcelain/seWer/issues/1">Watch the seWer video review (with sound)</a></p>
</div>

## Start with a track

[Download the latest installer](https://github.com/despoyledporcelain/seWer/releases/latest), run it, then open a music folder or find a track on SoundCloud. Add songs from either source to the same queue.

| Feature | What you can do |
| :--- | :--- |
| **Wave** | Discover SoundCloud tracks based on what you’ve been listening to. |
| **Library** | Make playlists, revisit your history and download tracks to your PC. |
| **Playback** | Preview the shuffle order, adjust the crossfade and fine-tune the equalizer, speed and pitch. |
| **Lyrics** | Follow along with synced lines when available. Lyrics come from LRCLIB and Genius. |
| **Listening Party** | Play music in sync with friends in a room. Share your current track through Discord Rich Presence. |
| **Appearance** | Match the accent to the cover art, build a theme or switch to the mini player. Mica and Acrylic are available on supported systems. |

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

[Project map](AGENTS.md) · [Player screens](src/features/) · [Native code](src-tauri/src/) · [Tests](tests/)

</details>

---

seWer is an independent SoundCloud client. Wave, queue and Plumpy settings icons by [Icons8](https://icons8.com).
