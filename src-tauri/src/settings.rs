//! Пути файлов состояния.
//!
//! Папка данных — `%APPDATA%\sewer-tauri`, намеренно с суффиксом, чтобы
//! не делить файлы с electron-сборкой (`%APPDATA%\sewer`). Общая папка
//! означала бы общий settings.json: включённый в одной сборке автозапуск и
//! папка с музыкой из другой перетирали бы друг друга при каждом запуске.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::Value;

/// Имя папки данных. НЕ совпадает с `productName`/`identifier` — и это
/// намеренно, см. ниже.
const DATA_DIR: &str = "sewer-tauri";

/// `%APPDATA%\sewer-tauri`.
///
/// Суффикс `-tauri` отделяет эту сборку от electron-версии, которая писала
/// в `%APPDATA%\sewer`. Общая папка означала бы общий settings.json: папка с
/// музыкой из одной сборки перетирала бы другой, а логи и кэш обложек
/// смешивались. Электрон и таури — действительно разные программы.
///
/// А вот пересборки ТАУРИ с другим именем папку делят. И это правильно: это
/// один и тот же плеер, и новая сборка должна открыться с уже настроенной
/// папкой музыки, логином и темой, а не с пустым листом. Разделены у них
/// только install-пути и запись автозапуска — они идут от `identifier` в
/// tauri.conf.json. Сейчас identifier снова `com.sewer.tauri`, то есть
/// установщик ложится поверх прежней сборки, и папка настроек у них общая
/// тем более. Автозапуск лежит в общем settings.json, так что включённый в
/// одной сборке переписывается при старте другой: для двух копий одного
/// приложения это ровно то, что нужно.
pub fn data_dir() -> PathBuf {
    match std::env::var_os("APPDATA") {
        Some(dir) if !dir.is_empty() => PathBuf::from(dir).join(DATA_DIR),
        _ => std::env::temp_dir().join(DATA_DIR),
    }
}

pub fn settings_file() -> PathBuf {
    data_dir().join("settings.json")
}

pub fn sc_covers_dir() -> PathBuf {
    data_dir().join("sc_covers")
}

pub fn local_covers_dir() -> PathBuf {
    data_dir().join("local_covers")
}

pub fn sc_likes_file() -> PathBuf {
    data_dir().join("sc_likes.json")
}

/// пустой объект при любой проблеме — ровно как catch в electron-версии
pub fn load_settings() -> Value {
    fs::read_to_string(settings_file())
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .filter(Value::is_object)
        .unwrap_or_else(|| Value::Object(Default::default()))
}

pub fn save_settings(data: &Value) -> io::Result<()> {
    let result = serde_json::to_vec(data).map_err(io::Error::other)
        .and_then(|json| atomic_write(&settings_file(), &json));
    if let Err(error) = &result {
        log(&format!("[settings] ошибка записи: {error}"));
    }
    result
}

pub fn atomic_write(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let dir = path.parent().ok_or(io::ErrorKind::InvalidInput)?;
    fs::create_dir_all(dir)?;
    let mut temp = tempfile::NamedTempFile::new_in(dir)?;
    temp.write_all(bytes)?;
    temp.persist(path)?;
    Ok(())
}

/// Диагностический лог в `%APPDATA%\sewer-tauri\sewer.log`.
///
/// Зачем: в установленном приложении консоли нет, а ошибки логина
/// (окно входа, перехват заголовков, webview) иначе негде увидеть —
/// рендерер получает только «ошибка подключения» и ничего не знает,
/// что произошло на самом деле. Пишем сами: в stderr экземпляра,
/// запущенного двойным кликом, смотреть некуда.
pub fn log(line: &str) {
    let stamp = {
        // без chrono: локальное время через SystemTime достаточно,
        // дата в тексте нужна для порядка, а не для красоты
        let secs = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_secs())
            .unwrap_or(0);
        format!("[{secs}]")
    };
    let path = data_dir().join("sewer.log");
    if let Some(dir) = path.parent() {
        let _ = fs::create_dir_all(dir);
    }
    if let Ok(mut f) = fs::OpenOptions::new().create(true).append(true).open(&path) {
        let _ = writeln!(f, "{stamp} {line}");
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn settings_are_created_and_replaced_in_the_same_location() -> io::Result<()> {
        let dir = tempfile::tempdir()?;
        let path = dir.path().join("profile").join("settings.json");
        atomic_write(&path, br#"{"volume":0.5}"#)?;
        atomic_write(&path, br#"{"volume":1}"#)?;

        assert_eq!(fs::read(&path)?, br#"{"volume":1}"#);
        assert_eq!(fs::read_dir(path.parent().unwrap())?.count(), 1);
        Ok(())
    }
}
