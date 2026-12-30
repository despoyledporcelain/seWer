# seWer for Windows

Play SoundCloud tracks and music from your PC in the same Windows x64 player. Browse your feed, build a queue, read synced lyrics and adjust the sound while the track plays.

**[Download the Windows installer](https://github.com/despoyledporcelain/seWer/releases/latest/download/seWer-Setup.exe)** · [Release notes](https://github.com/despoyledporcelain/seWer/releases) · [На русском](../README.md)

![seWer with the current song, waveform and track list](../media/player-en.png)

## First steps

- **Switch to English** under **Настройки → Система → Язык приложения → English**.
- **Open local music** with Ctrl+O for files or Ctrl+Shift+O for a folder. The default scan skips tracks shorter than 30 seconds. Change the minimum in Settings → Library.
- **Connect SoundCloud** under Settings → Library. Sign in through the embedded browser. The player uses Microsoft Edge WebView2 for sign-in.
- **Browse the feed** with the broadcast icon at the top right. Click a waveform to hear a specific part of a track. Click the artwork to open the player. Esc returns from the feed to your previous screen.

## Bring a Spotify playlist

Sign in to SoundCloud first. Open **Settings → Library → Import from Spotify**. Paste a playlist link, sign in to Spotify or select an account export in ZIP or JSON format. Select the playlists and choose **Import in background**.

seWer searches SoundCloud for matching recordings. Some tracks may be missing or have multiple versions. Open **Playlists → Versions** on an imported playlist to preview or replace a recording.

## While listening

| Action | Shortcut |
| --- | --- |
| Play or pause | Space |
| Previous or next track | Ctrl + ← or → |
| Adjust volume | Ctrl + ↑ or ↓ |
| Mute or unmute | Ctrl+M |
| Collapse or restore player panels | Ctrl+S |
| Open the fullscreen visualizer | F11 |
| Switch visualizer scenes | ← or → in fullscreen |
| Exit fullscreen | Esc |

Click the title above the artwork to locate the current track. Open the [equalizer](../media/equalizer.png) to adjust seven frequency bands or choose a preset. For [synced lyrics](../media/lyrics.png), place an LRC file next to the audio file with the same base name, or enable online lookup in Settings → Lyrics.

## New in 1.3.4

Desktop Island adds a floating mini-player with expandable controls. Choose from 24 application icon variants, enjoy refined lyrics, track transitions and waveforms, and skip unavailable tracks without getting stuck in the queue. DRM-only streams are identified separately.

## New in 1.3.3

Select multiple tracks in the playlist editor, drag a track by its number to reorder it, or undo an edit. You can link an image file to a local playlist. Press **Ctrl+F** in Playlists to search by title or creator.

Preview 12 built-in themes under **Settings → Appearance**, save your own and switch themes with **Ctrl+K**. Play or queue tracks directly from the library artwork. During fast scrolling, the player skips obsolete artwork requests and retries failed downloads.

## New in 1.3.2

Choose from the available SoundCloud downloads. Save the original file, convert a stream to MP3 or save AAC as M4A. You can cancel a download in progress.

Panels and the window follow your accent color. Turn off glass panels under **Appearance → Interface**. Press **Ctrl+F** to search over the library artwork. Click an uploader or reposter’s name in the feed to open their profile.

## New in 1.3.1

The player and track list now have glass edges in all five themes. Standard, Acrylic and HyperGlass use grayscale controls when accents are off. In **Settings → Appearance**, HyperGlass has a separate switch for background blur.

## New in 1.3.0

The Dota 2 mini player is enabled by default. Hold **Alt** and scroll over the player for volume. For match stats and victory music, open **Settings → Integrations → Dota 2**. If prompted, close your games, select **Exit Steam** and confirm. Leave seWer running until **Launch Dota 2** appears. The launch option stays in Steam even when the integration is off.

## New in 1.2.2

On the welcome screen, select **Sign in to SoundCloud** or **Choose a music folder**. You can play local tracks without an account.

## New in 1.2.1

- The player remembers where you started a track and restores your station after a restart. Click the source title to open the full list or the × to return to your library and keep the queue.
- Press **T** in the player or **Ctrl+T** from other pages to toggle sidebar lyrics. With lyrics open, press **F** to switch to fullscreen and back.

- **Ctrl+K** searches actions, settings, playlists, local tracks and loaded SoundCloud likes. Press Tab for tracks only. Use the arrow keys and Enter to play, or Shift+Enter to play next in the same source. Track search runs locally outside listening rooms.
- **History → Recap** ranks the top tracks and artists over the last 7 or 30 calendar days. Select a bar to explore a single day. All time counts the history available on upgrade and all subsequent plays. Clearing history resets the counters.
- **Card** turns the current recap into a [1080 × 1350 image](../media/recap-card.png). Pick a color, then copy it or save a PNG. Nothing gets posted.
- **Ctrl+F in History** opens the filter. Esc clears it while the input has focus.
- **Ctrl+F in fullscreen lyrics** finds a phrase. Enter and Shift+Enter move between matching lines without changing playback. For synced lyrics, Ctrl+Enter seeks to the selected line.

The installed app and portable build share the same Windows profile. For an isolated development profile, use the Dev launcher.

## Build from source

Install CMake 4, Ninja and PowerShell 7. Run these commands from the repository root on Windows x64.

~~~powershell
.\scripts\setup.ps1
.\scripts\build.ps1 -Jobs 4 -Test
.\scripts\portable.ps1
.\scripts\check-portable.ps1
~~~

Run `portable\seWer.exe` or start Dev with `.\scripts\dev.ps1 -Rebuild`. The setup script installs the pinned SDK under `.tools`.

[Report a bug](https://github.com/despoyledporcelain/seWer/issues/new?template=bug.yml) · [Suggest a feature](https://github.com/despoyledporcelain/seWer/issues/new?template=idea.yml)

Issues are public. Keep session details, private links, Spotify archives and personal files out of reports.
