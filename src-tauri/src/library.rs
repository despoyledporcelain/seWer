//! Локальная библиотека: обход папки, метаданные, обложки, кэши.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::OnceLock;
use std::time::Duration;

use base64::Engine;
use lofty::config::ParseOptions;
use lofty::file::{AudioFile, TaggedFileExt};
use lofty::prelude::*;
use lofty::probe::Probe as FileProbe;
use rayon::prelude::*;
use serde::Serialize;
use url::Url;

use crate::{netcmd, settings};

/// то же множество, что в electron: `.mp3 .flac .ogg .wav .m4a .aac .opus .wma`
const AUDIO_EXTS: [&str; 8] = ["mp3", "flac", "ogg", "wav", "m4a", "aac", "opus", "wma"];

const B64: base64::engine::general_purpose::GeneralPurpose = base64::engine::general_purpose::STANDARD;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TrackMeta {
    pub id: usize,
    pub title: String,
    pub artist: String,
    pub path: String,
    pub color: String,
    pub duration: u64,
}

fn is_audio(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.to_ascii_lowercase())
        .is_some_and(|e| AUDIO_EXTS.contains(&e.as_str()))
}

fn scan_dir(dir: &Path) -> Vec<PathBuf> {
    let mut files = Vec::new();
    let Ok(root) = fs::read_dir(dir) else { return files; };
    let mut stack = vec![root];
    while let Some(entries) = stack.last_mut() {
        let Some(entry) = entries.next() else { stack.pop(); continue; };
        let Ok(entry) = entry else { continue; };
        let full = entry.path();
        let Ok(ft) = entry.file_type() else { continue };
        if ft.is_dir() {
            #[cfg(windows)]
            {
                use std::os::windows::fs::MetadataExt;
                use windows_sys::Win32::Storage::FileSystem::FILE_ATTRIBUTE_REPARSE_POINT;
                if entry.metadata().map_or(true, |m| m.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT != 0) {
                    continue;
                }
            }
            if let Ok(entries) = fs::read_dir(full) {
                stack.push(entries);
            }
        } else if ft.is_file() && is_audio(&full) {
            files.push(full);
        }
    }
    files
}

/// `hsl(h,52%,40%)`, где h — тот же хеш, что в electron:
/// `h = ((h << 5) - h + charCodeAt(0)) | 0` по кодовым точкам строки.
/// `charCodeAt(0)` у сурогатной пары отдаёт старший сурогат, поэтому
/// не-BMP символы уводим на `cp - 0x10000` — иначе цвет уедет.
fn hash_color(s: &str) -> String {
    let mut h: i32 = 0;
    for c in s.chars() {
        let mut unit = c as u32;
        if unit > 0xFFFF {
            unit -= 0x10000;
        }
        h = h
            .wrapping_shl(5)
            .wrapping_sub(h)
            .wrapping_add(unit as i32);
    }
    let hue = h.unsigned_abs() % 360;
    format!("hsl({hue},52%,40%)")
}

struct Probe {
    title: String,
    artist: String,
    duration: u64,
}

fn probe(path: &Path) -> Probe {
    let stem = path
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("track")
        .to_string();

    let (mut title, mut artist) = match stem.split_once(" - ") {
        Some((a, rest)) => (rest.trim().to_string(), a.trim().to_string()),
        None => (stem.clone(), "Неизвестно".to_string()),
    };
    let mut duration = 0;

    let tagged = FileProbe::open(path).and_then(|probe| {
        probe.options(ParseOptions::new().read_cover_art(false)).read()
    });
    if let Ok(tagged) = tagged {
        duration = tagged.properties().duration().as_secs();
        if let Some(tag) = tagged.primary_tag().or_else(|| tagged.first_tag()) {
            /* title()/artist() отдают Cow<str>, а не &str: map(str::trim)
               здесь не подходит, нужен as_ref */
            if let Some(t) = tag.title().as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
                title = t.to_string();
            }
            if let Some(a) = tag.artist().as_ref().map(|s| s.trim()).filter(|s| !s.is_empty()) {
                artist = a.to_string();
            }
        }
    }

    Probe {
        title,
        artist,
        duration,
    }
}

/// Скан папки. electron гонял до 16 воркеров на файлы и выкидывал треки
/// короче min_duration (по умолчанию 30с) — здесь то же, через rayon.
/// `id` — индекс в полном списке найденных файлов, а не в выжившем:
/// иначе после фильтра id'ы «поедут» и обложки перепутаются.
pub fn scan_music_folder(folder: &Path, min_duration: u64) -> Vec<TrackMeta> {
    scan_dir(folder)
        .par_iter()
        .enumerate()
        .filter_map(|(i, path)| {
            let Probe {
                title,
                artist,
                duration,
            } = probe(path);
            if duration < min_duration {
                return None;
            }
            /* цвет — от имени БЕЗ расширения: electron брал
               `path.basename(p, ext)`, и с расширеном хеш был бы другим */
            let stem = path.file_stem()?.to_str()?;
            Some(TrackMeta {
                id: i + 1,
                color: hash_color(stem),
                title,
                artist,
                path: path.to_string_lossy().into_owned(),
                duration,
            })
        })
        .collect()
}

/// data-url обложки из тегов. electron отдавал `{data};base64,{bytes}`.
/// lofty держит картинки на самом теге, а не на файле: у mp3 обложка лежит
/// в APIC конкретного id3-тега, и «первая картинка файла» — это первая
/// картинка основного тега.
pub fn cover_art(file_path: &str) -> Option<String> {
    let tagged = FileProbe::open(file_path).ok()?
        .options(ParseOptions::new().read_properties(false)).read().ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    let pic = tag.pictures().first()?;
    if pic.data().len() > netcmd::MAX_COVER_BYTES {
        return None;
    }
    /* mime_type() -> Option<MimeType>: у mp3 без APIC-описания типа его
       не бывает, тогда отдаём jpeg — electron в том же случае тоже
       полагался на значение по умолчанию */
    let mime = pic
        .mime_type()
        .map(|m| m.to_string())
        .unwrap_or_else(|| "image/jpeg".to_string());
    Some(format!("data:{mime};base64,{}", B64.encode(pic.data())))
}

/// id → абсолютный путь кэшированной обложки. electron отдавал сразу
/// `file:///…`; webview такое не грузит, поэтому путь отдаётся наружу, а
/// фасад переводит его в asset-протокол (см. src/bridge.js).
pub fn cover_cache_id(id: &serde_json::Value) -> Option<String> {
    let name = match id {
        serde_json::Value::Number(n) => n.as_u64()?.to_string(),
        serde_json::Value::String(s) => s.clone(),
        _ => return None,
    };
    (!name.is_empty() && name.len() <= 20 && name.bytes().all(|b| b.is_ascii_digit())).then_some(name)
}

pub fn sc_check_covers(ids: &[serde_json::Value]) -> HashMap<String, String> {
    let dir = settings::sc_covers_dir();
    let existing: HashSet<_> = fs::read_dir(&dir)
        .map(|rd| {
            rd.flatten()
                .filter(|e| e.file_type().is_ok_and(|ft| ft.is_file()))
                .map(|e| e.file_name().to_string_lossy().into_owned())
                .collect()
        })
        .unwrap_or_default();

    let mut out = HashMap::new();
    for name in ids.iter().filter_map(cover_cache_id) {
        let file = format!("{name}.jpg");
        if existing.contains(&file) {
            out.insert(name, dir.join(&file).to_string_lossy().into_owned());
        }
    }
    out
}

/// Скачивает обложку трека в `%APPDATA%\sewer\sc_covers\{id}.jpg` и
/// отдаёт путь. В electron это был `https.get` с пайпом в write-stream;
/// здесь тот же результат, но без «успели скачать не всё — оставляем
/// мусорный jpg»: пишем во временный файл и переименовываем.
///
/// Каждый отказ логируется. Молчаливый `None` здесь стоил нам диагностики:
/// обложки не грузились, папка кэша была пуста, а что именно сломалось —
/// не скачок сети, не запрет CSP, не пустой url — угадывать пришлось вслепую.
pub async fn cache_cover(
    id: &serde_json::Value,
    url: &str,
) -> Option<String> {
    let dir = settings::sc_covers_dir();
    let name = cover_cache_id(id)?;
    let file = dir.join(format!("{name}.jpg"));
    if tokio::fs::symlink_metadata(&file).await.is_ok_and(|m| m.is_file()) {
        return Some(file.to_string_lossy().into_owned());
    }
    let url = Url::parse(url).ok()?;
    if !netcmd::is_soundcloud_cdn(&url) {
        return None;
    }
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT.get_or_init(|| reqwest::Client::builder()
        .timeout(Duration::from_secs(20))
        .redirect(netcmd::restricted_redirect(netcmd::is_soundcloud_cdn))
        .build().expect("cover client"));

    let res = match client
        .get(url)
        .header("User-Agent", "Mozilla/5.0")
        .send()
        .await
    {
        Ok(r) => r,
        Err(e) => {
            settings::log(&format!("[cover] {name}: запрос не ушёл: {}", e.without_url()));
            return None;
        }
    };
    if res.status() != reqwest::StatusCode::OK {
        settings::log(&format!("[cover] {name}: статус {}", res.status()));
        return None;
    }
    let bytes = match netcmd::bounded_body(res, netcmd::MAX_COVER_BYTES).await {
        Ok(b) => b,
        Err(e) => {
            settings::log(&format!("[cover] {name}: тело не дочитано: {e}"));
            return None;
        }
    };
    if bytes.is_empty() {
        settings::log(&format!("[cover] {name}: пустой ответ"));
        return None;
    }

    tauri::async_runtime::spawn_blocking(move || {
        if let Err(error) = settings::atomic_write(&file, &bytes) {
            settings::log(&format!("[cover] {name}: ошибка записи: {error}"));
            return None;
        }
        Some(file.to_string_lossy().into_owned())
    }).await.ok().flatten()
}

pub fn clear_covers_cache() -> usize {
    let dir = settings::sc_covers_dir();
    let mut n = 0;
    if let Ok(rd) = fs::read_dir(&dir) {
        for entry in rd.flatten() {
            if fs::remove_file(entry.path()).is_ok() {
                n += 1;
            }
        }
    }
    n
}

pub fn clear_likes_cache() -> bool {
    fs::remove_file(settings::sc_likes_file()).is_ok()
}

pub fn load_likes_cache() -> serde_json::Value {
    fs::read_to_string(settings::sc_likes_file())
        .ok()
        .and_then(|s| serde_json::from_str(&s).ok())
        .unwrap_or_else(|| serde_json::Value::Array(Vec::new()))
}

pub fn save_likes_cache(data: &serde_json::Value) {
    if let Ok(json) = serde_json::to_vec(data) {
        let _ = settings::atomic_write(&settings::sc_likes_file(), &json);
    }
}
