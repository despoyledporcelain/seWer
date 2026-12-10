//! Локальная библиотека: обход папки, метаданные, обложки, кэши.

use std::collections::HashMap;
use std::fs;
use std::hash::{DefaultHasher, Hash, Hasher};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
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
fn embedded_cover(path: &Path) -> Option<lofty::picture::Picture> {
    let mut tagged = FileProbe::open(path).ok()?
        .options(ParseOptions::new().read_properties(false)).read().ok()?;
    let tag = if tagged.primary_tag().is_some() { tagged.primary_tag_mut()? } else { tagged.first_tag_mut()? };
    if tag.pictures().first()?.data().len() > netcmd::MAX_COVER_BYTES {
        return None;
    }
    Some(tag.remove_picture(0))
}

pub fn inline_cover(path: &Path) -> Option<String> {
    let picture = embedded_cover(path)?;
    let mime = picture.mime_type().map_or("image/jpeg", |mime| mime.as_str());
    Some(format!("data:{mime};base64,{}", B64.encode(picture.data())))
}

const LOCAL_COVER_TYPES: &[(&str, &str)] = &[
    ("jpg", "image/jpeg"), ("png", "image/png"), ("gif", "image/gif"),
    ("webp", "image/webp"), ("bmp", "image/bmp"), ("tiff", "image/tiff"),
    ("avif", "image/avif"), ("ico", "image/x-icon"),
];

pub fn local_cover_mime(path: &Path) -> Option<&'static str> {
    let stem = path.file_stem()?.to_str()?;
    if stem.len() != 16 || !stem.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return None;
    }
    let extension = path.extension()?.to_str()?;
    LOCAL_COVER_TYPES.iter().find_map(|&(ext, mime)| (ext == extension).then_some(mime))
}

const LOCAL_COVER_BYTES: u64 = 256 * 1024 * 1024;
const LOCAL_COVER_FILES: usize = 4096;

pub struct LocalCoverCache {
    directory: PathBuf,
    index: Mutex<Option<CoverIndex>>,
}

#[derive(Default)]
struct CoverIndex {
    files: HashMap<String, PathBuf>,
    bytes: u64,
}

fn trim_cover_files(directory: &Path, max_files: usize, max_bytes: u64, accept: impl Fn(&Path) -> bool) -> CoverIndex {
    let mut files: Vec<_> = fs::read_dir(directory).into_iter().flatten().flatten()
        .filter_map(|entry| {
            let path = entry.path();
            if !accept(&path) { return None; }
            let metadata = entry.metadata().ok()?;
            (entry.file_type().ok()?.is_file()).then_some((metadata.modified().ok(), metadata.len(), path))
        }).collect();
    files.sort_unstable_by_key(|file| std::cmp::Reverse(file.0));
    let mut index = CoverIndex::default();
    for (_, size, path) in files {
        if (index.files.len() < max_files * 3 / 4 && index.bytes + size <= max_bytes * 3 / 4)
            || fs::remove_file(&path).is_err()
        {
            let stem = path.file_stem().unwrap_or_default().to_string_lossy().into_owned();
            index.bytes += size;
            index.files.insert(stem, path);
        }
    }
    index
}

impl LocalCoverCache {
    pub fn new(directory: PathBuf) -> Self {
        Self { directory, index: Mutex::default() }
    }

    // Missing cover => None. Some(None) preserves the inline path for formats
    // without an asset extension and when the disk budget is exhausted.
    pub fn get(&self, path: &Path) -> Option<Option<String>> {
        let metadata = fs::metadata(path).ok()?;
        let mut key = DefaultHasher::new();
        path.hash(&mut key);
        metadata.len().hash(&mut key);
        metadata.modified().ok()?.hash(&mut key);
        let stem = format!("{:016x}", key.finish());
        {
            let mut index = self.index.lock().ok()?;
            if let Some(file) = index.get_or_insert_with(|| trim_cover_files(&self.directory, LOCAL_COVER_FILES, LOCAL_COVER_BYTES, |path| local_cover_mime(path).is_some())).files.get(&stem) {
                if fs::symlink_metadata(file).is_ok_and(|metadata| metadata.is_file()) {
                    return Some(Some(file.to_string_lossy().into_owned()));
                }
            }
        }
        let picture = embedded_cover(path)?;
        let mime = picture.mime_type().map_or("image/jpeg", |mime| mime.as_str());
        if let Some((ext, _)) = LOCAL_COVER_TYPES.iter().find(|(_, kind)| *kind == mime) {
            let file = self.directory.join(format!("{stem}.{ext}"));
            let mut state = self.index.lock().ok()?;
            let index = state.as_mut()?;
            let size = picture.data().len() as u64;
            if fs::symlink_metadata(&file).is_ok_and(|metadata| metadata.is_file()) {
                return Some(Some(file.to_string_lossy().into_owned()));
            }
            // Keep paths already published to WebView valid for the whole run.
            if index.files.len() < LOCAL_COVER_FILES && index.bytes + size <= LOCAL_COVER_BYTES
                && settings::atomic_write(&file, picture.data()).is_ok()
            {
                index.bytes += size;
                index.files.insert(stem, file.clone());
                return Some(Some(file.to_string_lossy().into_owned()));
            }
        }
        Some(None)
    }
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

const SC_COVER_BYTES: u64 = 512 * 1024 * 1024;
const SC_COVER_FILES: usize = 8192;
static SC_COVERS: Mutex<(u64, Option<CoverIndex>)> = Mutex::new((0, None));

fn sc_cover_index(directory: &Path) -> CoverIndex {
    trim_cover_files(directory, SC_COVER_FILES, SC_COVER_BYTES, |path| {
        path.extension().is_some_and(|ext| ext == "jpg")
            && path.file_stem().and_then(|stem| stem.to_str())
                .is_some_and(|stem| !stem.is_empty() && stem.len() <= 20 && stem.bytes().all(|b| b.is_ascii_digit()))
    })
}

pub fn sc_check_covers(ids: &[serde_json::Value]) -> HashMap<String, String> {
    let dir = settings::sc_covers_dir();
    let Ok(mut state) = SC_COVERS.lock() else { return HashMap::new(); };
    let index = state.1.get_or_insert_with(|| sc_cover_index(&dir));
    ids.iter().filter_map(|id| {
        let name = cover_cache_id(id)?;
        let file = index.files.get(&name)?.to_string_lossy().into_owned();
        Some((name, file))
    }).collect()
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
    let generation = {
        let dir = dir.clone();
        let name = name.clone();
        let (generation, cached, has_space) = tauri::async_runtime::spawn_blocking(move || {
            let mut state = SC_COVERS.lock().ok()?;
            let generation = state.0;
            let index = state.1.get_or_insert_with(|| sc_cover_index(&dir));
            let cached = index.files.get(&name).filter(|path| path.is_file()).cloned();
            Some((generation, cached, index.files.len() < SC_COVER_FILES && index.bytes < SC_COVER_BYTES))
        }).await.ok().flatten()?;
        if let Some(cache) = cached {
            return Some(cache.to_string_lossy().into_owned());
        }
        if !has_space { return None; }
        generation
    };
    let url = Url::parse(url).ok()?;
    if !netcmd::is_soundcloud_cdn(&url) {
        return None;
    }
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    let client = CLIENT.get_or_init(|| netcmd::soundcloud_client()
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
        let mut state = SC_COVERS.lock().ok()?;
        if state.0 != generation { return None; }
        let index = state.1.as_mut()?;
        if file.is_file() { return Some(file.to_string_lossy().into_owned()); }
        let size = bytes.len() as u64;
        if index.files.len() >= SC_COVER_FILES || index.bytes + size > SC_COVER_BYTES { return None; }
        if let Err(error) = settings::atomic_write(&file, &bytes) {
            settings::log(&format!("[cover] {name}: ошибка записи: {error}"));
            return None;
        }
        index.bytes += size;
        index.files.insert(name, file.clone());
        Some(file.to_string_lossy().into_owned())
    }).await.ok().flatten()
}

pub fn clear_covers_cache() -> usize {
    let Ok(mut state) = SC_COVERS.lock() else { return 0; };
    state.0 = state.0.wrapping_add(1);
    state.1 = None;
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

#[cfg(test)]
mod tests {
    use super::*;
    use lofty::config::WriteOptions;
    use lofty::picture::{MimeType, Picture, PictureType};
    use lofty::tag::{Tag, TagType};

    #[test]
    fn local_asset_preserves_embedded_bytes_and_survives_reopening_the_cache() {
        let directory = tempfile::tempdir().unwrap();
        let track = directory.path().join("track.wav");
        let mut wav = Vec::new();
        wav.extend_from_slice(b"RIFF");
        wav.extend_from_slice(&40_u32.to_le_bytes());
        wav.extend_from_slice(b"WAVEfmt ");
        wav.extend_from_slice(&16_u32.to_le_bytes());
        wav.extend_from_slice(&[1, 0, 1, 0]);
        wav.extend_from_slice(&8000_u32.to_le_bytes());
        wav.extend_from_slice(&16000_u32.to_le_bytes());
        wav.extend_from_slice(&[2, 0, 16, 0]);
        wav.extend_from_slice(b"data");
        wav.extend_from_slice(&4_u32.to_le_bytes());
        wav.extend_from_slice(&[0; 4]);
        fs::write(&track, wav).unwrap();
        let image = include_bytes!("../icons/32x32.png");
        let mut tag = Tag::new(TagType::Id3v2);
        tag.push_picture(Picture::new_unchecked(
            PictureType::CoverFront, Some(MimeType::Png), None, image.to_vec(),
        ));
        tag.save_to_path(&track, WriteOptions::default()).unwrap();

        let cache_dir = directory.path().join("covers");
        let cache = LocalCoverCache::new(cache_dir.clone());
        let path = PathBuf::from(cache.get(&track).unwrap().unwrap());
        assert_eq!(local_cover_mime(&path), Some("image/png"));
        assert_eq!(fs::read(&path).unwrap().as_slice(), image);
        let reopened = LocalCoverCache::new(cache_dir);
        assert_eq!(PathBuf::from(reopened.get(&track).unwrap().unwrap()), path);
    }

    #[test]
    fn trimming_respects_byte_budget_and_leaves_unrecognised_files_alone() {
        let directory = tempfile::tempdir().unwrap();
        for id in 1..=4 {
            fs::write(directory.path().join(format!("{id}.jpg")), [0; 8]).unwrap();
        }
        let unrelated = directory.path().join("other.bin");
        fs::write(&unrelated, [0; 16]).unwrap();
        let index = trim_cover_files(directory.path(), 8, 24, |path| path.extension().unwrap() == "jpg");
        assert_eq!(index.bytes, 16);
        assert_eq!(index.files.len(), 2);
        assert!(unrelated.is_file());
    }
}
