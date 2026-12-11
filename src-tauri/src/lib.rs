//! seWer на tauri: окно, трей, медиаклавиши и команды рендерера.
//!
//! Имена команд — те же строки, что были каналами ipcMain в electron-версии
//! (`#[tauri::command(rename = "…")]`), поэтому фасад src/bridge.js не мог
//! разойтись с логикой ui: 64 вызова window.electronAPI переехали как есть.

mod backdrop;
mod discord;
mod discord_rpc;
mod discord_state;
mod download;
mod hyperglass;
mod ipc_pipe;
mod library;
mod netcmd;
#[cfg(windows)]
mod happ;
mod settings;
mod soundcloud;
mod sc_waveform;
mod taskbar;
mod window_motion;

use std::collections::{HashMap, HashSet};
use std::io::Read;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::Mutex;
use std::time::{Duration, Instant};

use base64::Engine;
use futures_util::{stream, StreamExt};
use rayon::prelude::*;
use serde::Deserialize;
use serde_json::{json, Value};
use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager, State, WindowEvent};
use tauri_plugin_autostart::ManagerExt as AutoLaunchExt;
use tauri_plugin_dialog::DialogExt;
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Shortcut, ShortcutState};

const B64: base64::engine::general_purpose::GeneralPurpose =
    base64::engine::general_purpose::STANDARD;
const PANEL_KINDS: [&str; 3] = ["equalizer", "lyrics", "party"];
const PANEL_SIDES: [&str; 2] = ["right", "left"];
const COVER_UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/147.0.0.0 Safari/537.36";

/// состояние, общее для всех команд
pub struct AppState {
    http: reqwest::Client,
    sc: soundcloud::ScState,
    media_folders: Mutex<HashSet<PathBuf>>,
    library_files: Mutex<HashSet<PathBuf>>,
    local_covers: library::LocalCoverCache,
    window_effect: Mutex<&'static str>,
    hyperglass: Mutex<Option<hyperglass::Glass>>,
    rpc: tokio::sync::mpsc::UnboundedSender<discord::Cmd>,
    close_request: Mutex<Option<CloseRequest>>,
}

struct CloseRequest {
    id: u32,
    force_exit: bool,
    acknowledge: Option<tokio::sync::oneshot::Sender<()>>,
}

static CLOSE_REQUEST_ID: AtomicU32 = AtomicU32::new(0);

fn http_client() -> reqwest::Client {
    reqwest::Client::builder()
        /* 45с — это «тишина», а не «всё скачивание»: столько же ждал
           socket в electron-версии. общего total-timeout у reqwest нет,
           и он снёс бы крупные треки */
        .read_timeout(Duration::from_secs(45))
        .connect_timeout(Duration::from_secs(20))
        .user_agent(COVER_UA)
        .build()
        .expect("http client")
}

fn minimize_to_tray() -> bool {
    settings::load_settings()
        .get("minimizeToTray")
        .and_then(Value::as_bool)
        .unwrap_or(false)
}

fn external_panels(app: &AppHandle) -> impl Iterator<Item = tauri::WebviewWindow> + '_ {
    app.webview_windows().into_values().filter(|panel| panel.label().starts_with("panel-"))
}

fn close_external_panels(app: &AppHandle) {
    for panel in external_panels(app) {
        let _ = panel.close();
    }
}

/// Выход уже пошёл. Ставится в [`exit_now`] первым делом: повторный крестик
/// или трей-«Выйти» во время очистки не должен запускать вторую задачу выхода
/// и второй `discord::Cmd::SetEnabled(false)`.
static EXITING: AtomicBool = AtomicBool::new(false);

fn request_close(app: &AppHandle, force_exit: bool) {
    if EXITING.load(Ordering::SeqCst) {
        return;
    }
    let state = app.state::<AppState>();
    let mut pending = state.close_request.lock().unwrap();
    if let Some(request) = pending.as_mut() {
        request.force_exit |= force_exit;
        return;
    }
    let id = CLOSE_REQUEST_ID.fetch_add(1, Ordering::Relaxed);
    let (acknowledge, finished) = tokio::sync::oneshot::channel();
    *pending = Some(CloseRequest { id, force_exit, acknowledge: Some(acknowledge) });
    drop(pending);

    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if handle.emit_to("main", "settings-flush", id).is_ok() {
            let _ = tokio::time::timeout(Duration::from_millis(750), finished).await;
        }
        let state = handle.state::<AppState>();
        let force_exit = state.close_request.lock().unwrap().take().is_some_and(|request| request.force_exit);
        if !force_exit && minimize_to_tray() {
            close_external_panels(&handle);
            if let Some(window) = handle.get_webview_window("main") {
                let _ = window.hide();
            }
        } else {
            exit_now(&handle);
        }
    });
}

#[tauri::command(rename = "finish-settings-flush")]
fn finish_settings_flush(window: tauri::WebviewWindow, state: State<'_, AppState>, request_id: u32) {
    if window.label() != "main" {
        return;
    }
    let mut pending = state.close_request.lock().unwrap();
    if let Some(request) = pending.as_mut().filter(|request| request.id == request_id) {
        if let Some(acknowledge) = request.acknowledge.take() {
            let _ = acknowledge.send(());
        }
    }
}

/// Выход с очисткой присутствия. Electron делал это в before-quit с
/// preventDefault: библиотека discord не имеет таймаута на запрос, и
/// висящий клиент (pipe полуоткрыт) держал закрытие навсегда.
///
/// ⚠️ Раньше здесь стоял фиксированный `sleep(1500)` до `handle.exit`, и всё
/// это время окно оставалось на экране и не отвечало — фронтенд к моменту
/// закрытия уже не живёт, так что крестик выглядел как «приложение зависло на
/// секунду-две». Ждать действительно нужно (дискорд снимает карточку только
/// после настоящего `SET_ACTIVITY` с `activity: null` плюс выхода потоков
/// канала), но ждать его ОКНОМ не обязательно:
/// окно убираем сразу, а процесс выходит, когда очистка закончилась.
///
/// Сигнал приходит из `discord::is_quiet()`. 1.5 с остались потолком на
/// случай, когда очередь дискорда занята чем-то долгим (например загрузкой
/// обложки), а нормой стал круг по локальному каналу и выход потоков — обычно
/// сотни миллисекунд, и окна к этому моменту на экране уже нет.
fn exit_now(app: &AppHandle) {
    if EXITING.swap(true, Ordering::SeqCst) {
        return;
    }
    close_external_panels(app);
    /* приложение для пользователя закрыто здесь, одним кадром. остальное —
       уже его личные дела с discord, и они не должны держать окно */
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.hide();
    }
    let handle = app.clone();
    tauri::async_runtime::spawn(async move {
        if let Some(state) = handle.try_state::<AppState>() {
            let _ = state.rpc.send(discord::Cmd::SetEnabled(false));
        }
        let deadline = Instant::now() + Duration::from_millis(1500);
        /* 20 мс — шаг опроса: сигнал выставляется в другой задаче, и ждать
           его событием здесь нечем (oneshot потребовал бы тащить ответ через
           очередь команд). полторы секунды такого опроса — это 75 проб */
        while !discord::is_quiet() && Instant::now() < deadline {
            tokio::time::sleep(Duration::from_millis(20)).await;
        }
        handle.exit(0);
    });
}

pub fn run() {
    #[cfg(windows)]
    netcmd::configure_soundcloud_proxy();
    let http = http_client();

    tauri::Builder::default()
        /* порядок плагинов значим: single-instance должен быть первым */
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            /* второй запуск просто поднимает уже открытое окно. Но если мы в
               этот момент уже выходим (окно скрыто, ждём очистку discord), то
               показывать его нельзя: через доли секунды процесс умрёт, и
               пользователь увидит окно, которое тут же исчезло само */
            if EXITING.load(Ordering::SeqCst) {
                return;
            }
            if let Some(w) = app.get_webview_window("main") {
                let _ = w.show();
                let _ = w.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                // Сохраняет существующий ключ Run при переименовании приложения.
                .app_name("seWer Tauri")
                .build(),
        )
        .setup(move |app| {
            let handle = app.handle().clone();
            let rpc = discord::spawn(handle.clone(), http.clone());
            let saved = settings::load_settings();
            app.manage(AppState {
                http: netcmd::soundcloud_client()
                    .timeout(Duration::from_secs(45))
                    .connect_timeout(Duration::from_secs(20))
                    .redirect(netcmd::restricted_redirect(netcmd::is_soundcloud_api))
                    .build()?,
                sc: soundcloud::ScState::default(),
                media_folders: Mutex::new(["musicFolder", "downloadsFolder"].into_iter()
                    .filter_map(|key| saved.get(key).and_then(Value::as_str))
                    .map(PathBuf::from).filter(|path| path.is_absolute()).collect()),
                library_files: Mutex::default(),
                local_covers: library::LocalCoverCache::new(settings::local_covers_dir()),
                window_effect: Mutex::new("off"),
                hyperglass: Mutex::new(None),
                rpc,
                close_request: Mutex::default(),
            });
            handle.asset_protocol_scope().allow_directory(settings::sc_covers_dir(), false)?;
            handle.asset_protocol_scope().allow_directory(settings::local_covers_dir(), false)?;

            build_tray(&handle)?;
            register_media_keys(&handle);
            /* Материал окна — до загрузки страницы, иначе окно мигнёт
               непрозрачным: настройка читается фронтендом асинхронно, а
               полупрозрачной оболочку он делает уже после первого рендера */
            if let Some(w) = handle.get_webview_window("main") {
                route_splash_shortcut(&w);
                taskbar::install(&w);
                window_motion::install(&w);
                /* Рамку окна снимаем всегда и до всего остального: она
                   рисуется DWM поверх окна и никуда не девается, даже если
                   панель скруглена своим радиусом. Именно её видно по углам
                   — белой в неактивном окне и чёрной в активном. */
                backdrop::hide_border(&w);
                let effect = backdrop::normalize(saved.get("windowEffect").and_then(Value::as_str).unwrap_or("off"));
                let initial = if effect == "hyperglass" { "acrylic" } else { effect };
                if backdrop::apply(&w, initial) {
                    *handle.state::<AppState>().window_effect.lock().unwrap() = initial;
                } else {
                    eprintln!("[backdrop] {effect} недоступен");
                }
            }
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() == "main"
                && matches!(event, WindowEvent::Moved(_) | WindowEvent::ScaleFactorChanged { .. })
            {
                if let Some(main) = window.get_webview_window("main") {
                    for panel in external_panels(window.app_handle()) {
                        let _ = place_external_panel(&main, &panel);
                    }
                }
            }
            if matches!(event, WindowEvent::Destroyed) {
                if let Some((kind, _)) = window.label().strip_prefix("panel-").and_then(|label| label.rsplit_once('-')) {
                    let _ = window.emit_to("main", "external-panel-closed", kind);
                }
            }
            /* DWM пересчитывает цвет рамки при активации окна, и после
               включённого материала (он сбрасывает DWMWA_BORDER_COLOR при
               установке — см. backdrop::apply) система успевает вернуть рамку
               по умолчанию: белую в неактивном, чёрную в активном. Поэтому на
               каждом фокусе рамку снимаем заново. Вызов идемпотентный и дешёвый,
               окно приходит в фокус часто, но это один DwmSetWindowAttribute. */
            if matches!(event, WindowEvent::Focused(_)) {
                /* on_window_event отдаёт &Window, а backdrop работает с
                   &WebviewWindow (нужен hwnd). Берём нужное окно по label. */
                if let Some(w) = window.get_webview_window(window.label()) {
                    backdrop::hide_border(&w);
                }
            }
            if let WindowEvent::CloseRequested { api, .. } = event {
                /* Только главное окно. Обработчик глобальный, а окон в
                   приложении два: второе — окно входа soundcloud, и его
                   закрывает sc_login сразу после получения токена. Без
                   этой проверки закрытие окна входа вызывало exit_now() и
                   убивало всё приложение — вылет ровно в момент успешного
                   логина. В electron окно входа было отдельным
                   BrowserWindow, и его закрытие никого не трогало. */
                if window.label() != "main" {
                    return;
                }
                api.prevent_close();
                request_close(window.app_handle(), false);
            }
        })
        .invoke_handler({
            let handler: fn(tauri::ipc::Invoke<tauri::Wry>) -> bool = tauri::generate_handler![
                taskbar::set_taskbar_playback,
                sc_waveform::sc_waveform,
                win_minimize,
                win_close,
                open_repository,
                open_website,
                set_external_panel,
                set_external_panels_visibility,
                dialog_select_folder,
                dialog_select_image,
                scan_music_folder,
                get_local_covers,
                get_inline_cover,
                load_settings,
                save_settings,
                finish_settings_flush,
                renderer_log,
                set_login_item,
                find_happ_proxy,
                sc_login,
                sc_logout,
                sc_fetch,
                net_fetch,
                sc_check_covers,
                sc_cache_cover,
                sc_cache_covers,
                sc_clear_covers_cache,
                sc_clear_likes_cache,
                sc_load_likes_cache,
                sc_save_likes_cache,
                sc_download_track,
                sc_has_ffmpeg,
                discord_update,
                discord_clear,
                discord_rpc_enabled,
                set_window_effect,
                update_hyperglass,
                system_accent,
            ];
            move |invoke: tauri::ipc::Invoke<tauri::Wry>| {
                if invoke.message.webview().label() != "main" {
                    invoke.resolver.reject("window_not_allowed");
                    return true;
                }
                handler(invoke)
            }
        })
        .run(tauri::generate_context!())
        .expect("seWer: запуск tauri");
}

fn build_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "Открыть", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Выйти", true, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(app)?;
    let items: [&dyn IsMenuItem<tauri::Wry>; 3] = [&open, &sep, &quit];
    let menu = Menu::with_items(app, &items)?;

    /* id трея — служебный, его видит только сам tauri. Возвращён к «sewer-tauri»
       от оригинальной сборки: новая ставится поверх старой (тот же
       identifier), и если бы id остался «sewer-prism», старая копия, если
       она ещё где-то запущена, делила бы с новой один трей иконку */
    let mut builder = TrayIconBuilder::with_id("sewer-tauri")
        .menu(&menu)
        .on_menu_event(|app, event| match event.id().as_ref() {
            "open" => show_main(app),
            "quit" => request_close(app, true),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.show();
        let _ = w.unminimize();
        let _ = w.set_focus();
    }
}

#[cfg(windows)]
fn route_splash_shortcut(window: &tauri::WebviewWindow) {
    use webview2_com::{
        AcceleratorKeyPressedEventHandler,
        Microsoft::Web::WebView2::Win32::ICoreWebView2AcceleratorKeyPressedEventArgs2,
    };
    use windows::{
        core::Interface,
        Win32::UI::Input::KeyboardAndMouse::{GetKeyState, VK_CONTROL, VK_MENU, VK_R, VK_SHIFT},
    };

    let result = window.with_webview(|webview| {
        let handler = AcceleratorKeyPressedEventHandler::create(Box::new(|_, args| {
            let Some(args) = args else { return Ok(()) };
            let mut key = 0;
            unsafe {
                args.VirtualKey(&mut key)?;
                let pressed = |key| GetKeyState(key) < 0;
                if key == u32::from(VK_R.0)
                    && pressed(i32::from(VK_CONTROL.0))
                    && !pressed(i32::from(VK_MENU.0))
                    && !pressed(i32::from(VK_SHIFT.0))
                {
                    // Let the page save pending settings before asking WebView2 to reload.
                    if let Ok(args) = args.cast::<ICoreWebView2AcceleratorKeyPressedEventArgs2>() {
                        args.SetIsBrowserAcceleratorKeyEnabled(false)?;
                    }
                }
            }
            Ok(())
        }));
        let mut token = 0;
        if let Err(error) = unsafe { webview.controller().add_AcceleratorKeyPressed(&handler, &mut token) } {
            eprintln!("[startup-splash] {error}");
        }
    });
    if let Err(error) = result {
        eprintln!("[startup-splash] {error}");
    }
}

/* Медиаклавиши: в electron это был globalShortcut.register на три Media*
   клавиши. Другие приложения (spotify, браузеры) могут держать их первыми —
   тогда регистрация падает, и это не повод ронять приложение. */
fn register_media_keys(app: &AppHandle) {
    /* имена в global-hotkey не совпадают с electron-овскими
       MediaNextTrack/MediaPreviousTrack — здесь MediaTrackNext и
       MediaTrackPrevious */
    let pairs = [
        (Code::MediaPlayPause, "media-play-pause"),
        (Code::MediaTrackNext, "media-next"),
        (Code::MediaTrackPrevious, "media-prev"),
    ];
    for (code, event) in pairs {
        let shortcut = Shortcut::new(None, code);
        let name = event.to_string();
        if let Err(e) = app.global_shortcut().on_shortcut(shortcut, move |app, _sc, e| {
            if e.state() == ShortcutState::Pressed {
                let _ = app.emit(&name, ());
            }
        }) {
            eprintln!("[hotkey] {event}: {e}");
        }
    }
}

// ── окно ──────────────────────────────────────────────────────────────────

/// Применяет материал к плееру и открытым панелям на UI-потоке.
#[tauri::command(rename = "set-window-effect")]
fn set_window_effect(window: tauri::WebviewWindow, effect: String, frost: Option<u8>) -> bool {
    if window.label() != "main" {
        return false;
    }
    let effect = backdrop::normalize(&effect);
    let panel_material = if effect == "hyperglass" { "acrylic" } else { effect };
    let state = window.state::<AppState>();
    let mut glass = state.hyperglass.lock().unwrap();
    // Reloading the WebView leaves the window and its DWM backdrop in place.
    let already_applied = *state.window_effect.lock().unwrap() == panel_material;
    let applied = already_applied || backdrop::apply(&window, panel_material);
    if effect == "hyperglass" && applied {
        if glass.as_ref().is_none_or(hyperglass::Glass::failed) {
            *glass = hyperglass::Glass::start(&window, frost.unwrap_or(35));
        }
    } else {
        *glass = None;
    }
    let active_glass = glass.is_some();
    drop(glass);
    if !already_applied {
        let active = if applied { panel_material } else { "off" };
        *state.window_effect.lock().unwrap() = active;
        for panel in external_panels(window.app_handle()) {
            backdrop::apply(&panel, active);
        }
    }
    applied && (effect != "hyperglass" || active_glass)
}

#[tauri::command(rename = "update-hyperglass")]
fn update_hyperglass(window: tauri::WebviewWindow, frost: u8) -> Result<tauri::ipc::Response, &'static str> {
    if window.label() != "main" {
        return Err("HyperGlass is only available in the main window");
    }
    let state = window.state::<AppState>();
    let glass = state.hyperglass.lock().unwrap();
    let active = glass.as_ref().filter(|glass| !glass.failed())
        .ok_or("HyperGlass capture is unavailable")?;
    active.set_frost(frost);
    Ok(tauri::ipc::Response::new(active.take_frame()))
}

/// Акцент Windows для тонировки обложек. `None` — система не отдала цвет;
/// рендерер в этом случае держит нейтральный серый, а не красит всё в чёрный.
#[tauri::command(rename = "system-accent")]
fn system_accent() -> Option<String> {
    backdrop::accent_hex()
}

#[tauri::command(rename = "win-minimize")]
fn win_minimize(app: AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.minimize();
    }
}

#[tauri::command(rename = "open-repository")]
fn open_repository() -> Result<(), String> {
    open_browser(windows::core::w!("https://github.com/despoyledporcelain/seWer"))
        .map_err(|()| "Could not open the repository".into())
}

#[tauri::command(rename = "open-website")]
fn open_website() -> Result<(), String> {
    open_browser(windows::core::w!("https://sewer-player.vercel.app/"))
        .map_err(|()| "Could not open the website".into())
}

fn open_browser(url: windows::core::PCWSTR) -> Result<(), ()> {
    use windows::{
        core::{w, PCWSTR},
        Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL},
    };

    let result = unsafe {
        ShellExecuteW(
            None,
            w!("open"),
            url,
            PCWSTR::null(),
            PCWSTR::null(),
            SW_SHOWNORMAL,
        )
    };
    if result.0 as isize <= 32 {
        return Err(());
    }
    Ok(())
}

#[tauri::command(rename = "win-close")]
fn win_close(app: AppHandle) {
    request_close(&app, false);
}

fn place_external_panel(main: &tauri::WebviewWindow, panel: &tauri::WebviewWindow) -> tauri::Result<()> {
    let scale = main.scale_factor()?;
    let px = |logical: f64| (logical * scale).round() as i32;
    let origin = main.outer_position()?;
    let size = main.outer_size()?;
    let mut width = px(248.0);
    let mut height = (size.height as i32 - px(82.0)).max(1);
    let right = origin.x + size.width as i32 + px(12.0);
    let left = panel.label().ends_with("-left");
    let mut x = if left { origin.x - px(12.0) - width } else { right };
    let mut y = origin.y + px(62.0);
    if let Some(monitor) = main.current_monitor()? {
        let area = monitor.work_area();
        let left_edge = area.position.x;
        let right_edge = left_edge + area.size.width as i32;
        let bottom = area.position.y + area.size.height as i32;
        width = width.min(area.size.width as i32);
        height = height.min(area.size.height as i32);
        if left { x = origin.x - px(12.0) - width; }
        x = x.clamp(left_edge, right_edge - width);
        y = y.clamp(area.position.y, bottom - height);
    }
    panel.set_size(tauri::PhysicalSize::new(width as u32, height as u32))?;
    panel.set_position(tauri::PhysicalPosition::new(x, y))
}

#[tauri::command(rename = "set-external-panel")]
async fn set_external_panel(app: AppHandle, kind: String, open: bool, english: bool) -> Result<bool, String> {
    if !PANEL_KINDS.contains(&kind.as_str()) {
        return Err("invalid_panel".into());
    }
    let prefix = format!("panel-{kind}-");
    if let Some(panel) = external_panels(&app).find(|panel| panel.label().starts_with(&prefix)) {
        if open && !panel.is_visible().map_err(|error| error.to_string())? {
            panel.show().and_then(|_| panel.set_focus()).map_err(|error| error.to_string())?;
            return Ok(true);
        }
        panel.close().map_err(|error| error.to_string())?;
        return Ok(false);
    }
    if !open { return Ok(false); }

    let main = app.get_webview_window("main").ok_or("main window unavailable")?;
    let side = PANEL_SIDES.into_iter().find(|side| !external_panels(&app).any(|panel| panel.label().ends_with(side)))
        .ok_or("panel_limit")?;
    let title = match (kind.as_str(), english) {
        ("lyrics", true) => "Lyrics",
        ("lyrics", false) => "Текст песни",
        ("party", true) => "Listening rooms",
        ("party", false) => "Комнаты",
        (_, true) => "Equalizer",
        (_, false) => "Эквалайзер",
    };
    let panel = tauri::WebviewWindowBuilder::new(
        &app,
        format!("{prefix}{side}"),
        tauri::WebviewUrl::App(format!("index.html#panel-{kind}").into()),
    )
    .title(format!("{title} · seWer"))
    .decorations(false)
    .transparent(true)
    .shadow(false)
    .visible(false)
    .resizable(false)
    .skip_taskbar(true)
    .owner(&main)
    .and_then(|builder| builder.build())
    .map_err(|error| error.to_string())?;
    let (ready, applied) = tokio::sync::oneshot::channel();
    let panel_for_effect = panel.clone();
    panel.run_on_main_thread(move || {
        let effect = *panel_for_effect.state::<AppState>().window_effect.lock().unwrap();
        backdrop::apply(&panel_for_effect, effect);
        let _ = ready.send(());
    }).map_err(|error| error.to_string())?;
    applied.await.map_err(|error| error.to_string())?;
    place_external_panel(&main, &panel)
        .and_then(|_| panel.show())
        .and_then(|_| panel.set_focus())
        .map(|_| true)
        .map_err(|error| {
            let _ = panel.close();
            error.to_string()
        })
}

#[tauri::command(rename = "set-external-panels-visibility")]
fn set_external_panels_visibility(window: tauri::WebviewWindow, visible: bool, kinds: Vec<String>) -> Result<Vec<String>, String> {
    if window.label() != "main" {
        return Err("Panel visibility belongs to the main window".into());
    }

    let mut updated = Vec::new();
    for panel in external_panels(window.app_handle()) {
        let Some((kind, _)) = panel.label().strip_prefix("panel-").and_then(|label| label.rsplit_once('-')) else {
            continue;
        };
        let result = if visible && kinds.iter().any(|saved| saved == kind) {
            panel.show()
        } else if !visible && panel.is_visible().unwrap_or(false) {
            panel.hide()
        } else {
            continue;
        };
        match result {
            Ok(()) => updated.push(kind.to_owned()),
            Err(error) => eprintln!("[panel] could not change visibility for {kind}: {error}"),
        }
    }
    if !updated.is_empty() {
        let _ = window.set_focus();
    }
    Ok(updated)
}

// ── локальная библиотека ──────────────────────────────────────────────────

#[tauri::command(rename = "dialog-select-folder")]
async fn dialog_select_folder(app: AppHandle) -> Option<String> {
    let picked = app
        .dialog()
        .file()
        .set_title("Выбрать папку с музыкой")
        .blocking_pick_folder()?;
    let path = picked.as_path()?;
    app.state::<AppState>().media_folders.lock().ok()?.insert(path.to_path_buf());
    Some(path.to_string_lossy().into_owned())
}

#[tauri::command(rename = "scan-music-folder")]
async fn scan_music_folder(app: AppHandle, folder_path: Option<String>, min_duration: Option<u64>) -> Vec<library::TrackMeta> {
    let Some(folder) = folder_path.filter(|f| !f.is_empty()) else {
        return Vec::new();
    };
    let folder = PathBuf::from(folder);
    if !app.state::<AppState>().media_folders.lock().is_ok_and(|paths| paths.contains(&folder)) {
        return Vec::new();
    }
    let min = min_duration.unwrap_or(30);
    /* обход и чтение тегов бьют по диску — уводим с async-потока, иначе
       один сканMusicFolder встанет в очередь ко всем сетевым запросам */
    tauri::async_runtime::spawn_blocking(move || {
        let Ok(root) = folder.canonicalize() else { return Vec::new(); };
        let scoped = app.asset_protocol_scope();
        let mut tracks = library::scan_music_folder(&folder, min);
        let state = app.state::<AppState>();
        let Ok(mut files) = state.library_files.lock() else { return Vec::new(); };
        tracks.retain(|track| {
            let Ok(path) = Path::new(&track.path).canonicalize() else { return false; };
            if !path.starts_with(&root) {
                return false;
            }
            if files.contains(&path) {
                return true;
            }
            if scoped.allow_file(&path).is_err() {
                return false;
            }
            files.insert(path);
            true
        });
        tracks
    })
        .await
        .unwrap_or_default()
}

#[tauri::command(rename = "get-local-covers")]
async fn get_local_covers(app: AppHandle, paths: Vec<String>) -> HashMap<String, Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppState>();
        paths.into_par_iter().take(32).filter_map(|input| {
            let path = Path::new(&input).canonicalize().ok()?;
            if !state.library_files.lock().ok()?.contains(&path) {
                return None;
            }
            state.local_covers.get(&path).map(|cover| (input, cover))
        }).collect()
    })
        .await
    .unwrap_or_default()
}

#[tauri::command(rename = "get-inline-cover")]
async fn get_inline_cover(app: AppHandle, path: String) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = Path::new(&path).canonicalize().ok()?;
        if !app.state::<AppState>().library_files.lock().ok()?.contains(&path) {
            return None;
        }
        library::inline_cover(&path)
    }).await.ok().flatten()
}

/// выбор картинки для обложки плейлиста: сразу читаем в data url,
/// renderer дальше сам уменьшает/кропает через canvas
#[tauri::command(rename = "dialog-select-image")]
async fn dialog_select_image(app: AppHandle) -> Option<Value> {
    let picked = app
        .dialog()
        .file()
        .set_title("Выбрать обложку")
        .add_filter("Изображения", &["jpg", "jpeg", "png", "webp", "bmp"])
        .blocking_pick_file()?;
    let path = picked.as_path()?.to_path_buf();

    const MAX_IMAGE_BYTES: usize = 25 * 1024 * 1024;
    let mut bytes = Vec::new();
    std::fs::File::open(&path).ok()?.take(MAX_IMAGE_BYTES as u64 + 1).read_to_end(&mut bytes).ok()?;
    if bytes.len() > MAX_IMAGE_BYTES {
        return None;
    }
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    let mime = match ext.as_str() {
        "png" => "image/png",
        "webp" => "image/webp",
        "bmp" => "image/bmp",
        _ => "image/jpeg",
    };
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("cover")
        .to_string();
    Some(json!({ "dataUrl": format!("data:{mime};base64,{}", B64.encode(&bytes)), "name": name }))
}

// ── настройки ─────────────────────────────────────────────────────────────

#[tauri::command(rename = "load-settings")]
fn load_settings() -> Value {
    settings::load_settings()
}

#[tauri::command(rename = "save-settings")]
async fn save_settings(app: AppHandle, data: Value) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        app.state::<AppState>().sc.save_settings(data).map_err(|error| error.to_string())
    }).await.map_err(|error| error.to_string())?
}

#[tauri::command(rename = "set-login-item")]
fn set_login_item(app: AppHandle, enable: bool) {
    let manager = app.autolaunch();
    let res = if enable {
        manager.enable()
    } else {
        manager.disable()
    };
    if let Err(e) = res {
        eprintln!("[autostart] {e}");
    }
}

/// Пишет строку рендерера в тот же sewer.log, что и вся rust-часть.
///
/// Без неё логин читался наполовину вслепую: rust писал «токен получен»,
/// а что сделал с токеном рендерер — запросил ли он /me, пришёл ли ответ и
/// почему настройки не сохранились — не было видно нигде. Ошибка рендерера
/// в консоль tauri dev попадает, в лог — нет, а консоли у собранного
/// приложения нет вообще.
#[tauri::command(rename = "log")]
fn renderer_log(msg: String) {
    settings::log(&format!("[ui] {msg}"));
}

// ── soundcloud ────────────────────────────────────────────────────────────

/* Async-команды, берущие State, обязаны возвращать Result: State — это
   ссылка, а ссылка не может жить через await, поэтому tauri требует
   явный Result. Наружу отдаём Ok всегда: ошибочные формы ({error}, null)
   рендерер ждёт в теле ответа, а не как reject промиса — иначе пришлось бы
   переписывать 38 вызовов scFetch в ui. */

#[tauri::command(rename = "find-happ-proxy")]
async fn find_happ_proxy() -> Value {
    #[cfg(windows)]
    {
        use futures_util::{stream, StreamExt};

        let ports = match happ::proxy_ports() {
            Ok(ports) => ports,
            Err(error) => return json!({ "error": error }),
        };
        let port = stream::iter(ports)
            .map(|port| async move { netcmd::check_soundcloud_proxy(port).await.then_some(port) })
            .buffer_unordered(8)
            .filter_map(std::future::ready)
            .next()
            .await;
        match port {
            Some(port) => json!({ "port": port, "activePort": netcmd::active_soundcloud_proxy_port() }),
            None => json!({ "error": "sc_proxy_unreachable" }),
        }
    }
    #[cfg(not(windows))]
    json!({ "error": "sc_proxy_discovery_failed" })
}

#[tauri::command(rename = "sc-login")]
async fn sc_login(app: AppHandle, state: State<'_, AppState>, proxy: Option<String>, expired_token: Option<String>) -> Result<Value, String> {
    let _operation = state.sc.auth_operation.lock().await;
    let expired_token = expired_token.map(|token| state.sc.credentials(&token, "").0);
    let result = soundcloud::sc_login(&app, proxy, expired_token).await;
    if result["token"].is_string() {
        state.sc.set_signed_out(false);
    }
    Ok(result)
}

/* Выход — отдельная команда, а не «стереть поле в настройках»: окно сессии
   надо закрыть, а куки soundcloud удалить, иначе следующий вход проходит без
   пароля и сменить аккаунт невозможно (см. soundcloud::sc_logout). */
#[tauri::command(rename = "sc-logout")]
async fn sc_logout(app: AppHandle, state: State<'_, AppState>) -> Result<Value, String> {
    let _operation = state.sc.auth_operation.lock().await;
    state.sc.set_signed_out(true);
    Ok(soundcloud::sc_logout(&app).await)
}

#[tauri::command(rename = "sc-fetch")]
async fn sc_fetch(
    app: AppHandle,
    state: State<'_, AppState>,
    url: String,
    token: String,
    client_id: String,
    method: Option<String>,
    body: Option<Value>,
    content_type: Option<String>,
) -> Result<Value, String> {
    let method = method.as_deref().unwrap_or("GET");
    let credentials = state.sc.credentials(&token, &client_id);
    let retry_body = if method == "GET" { body.clone() } else { None };
    let result = soundcloud::sc_fetch(
        &app,
        &state.http,
        &state.sc,
        &url,
        &credentials.0,
        &credentials.1,
        method,
        body,
        content_type.clone(),
    )
    .await;
    if method == "GET" && result["error"].as_u64() == Some(401) {
        if let Some((token, client_id)) =
            soundcloud::recover_session(&app, &state.http, &state.sc, &token, &credentials).await
        {
            return Ok(soundcloud::sc_fetch(
                &app, &state.http, &state.sc, &url, &token, &client_id, method, retry_body, content_type,
            ).await);
        }
    }
    Ok(result)
}

#[tauri::command(rename = "net-fetch")]
async fn net_fetch(
    url: String,
    headers: Option<HashMap<String, String>>,
) -> Result<Value, String> {
    Ok(netcmd::net_fetch(&url, headers.unwrap_or_default()).await)
}

#[tauri::command(rename = "sc-check-covers")]
async fn sc_check_covers(ids: Vec<Value>) -> HashMap<String, String> {
    tauri::async_runtime::spawn_blocking(move || library::sc_check_covers(&ids)).await.unwrap_or_default()
}

#[tauri::command(rename = "sc-cache-cover")]
async fn sc_cache_cover(
    id: Value,
    url: String,
) -> Result<Option<String>, String> {
    Ok(library::cache_cover(&id, &url).await)
}

#[derive(Deserialize)]
struct SoundCloudCoverRequest {
    id: Value,
    url: String,
}

#[tauri::command(rename = "sc-cache-covers")]
async fn sc_cache_covers(covers: Vec<SoundCloudCoverRequest>) -> HashMap<String, String> {
    stream::iter(covers.into_iter().take(24))
        .filter_map(|cover| async move { Some((library::cover_cache_id(&cover.id)?, cover)) })
        .map(|(key, cover)| async move { library::cache_cover(&cover.id, &cover.url).await.map(|path| (key, path)) })
        .buffer_unordered(6)
        .filter_map(std::future::ready)
        .collect()
        .await
}

#[tauri::command(rename = "sc-clear-covers-cache")]
async fn sc_clear_covers_cache() -> usize {
    tauri::async_runtime::spawn_blocking(library::clear_covers_cache).await.unwrap_or_default()
}

#[tauri::command(rename = "sc-clear-likes-cache")]
fn sc_clear_likes_cache() -> bool {
    library::clear_likes_cache()
}

#[tauri::command(rename = "sc-load-likes-cache")]
fn sc_load_likes_cache() -> Value {
    library::load_likes_cache()
}

#[tauri::command(rename = "sc-save-likes-cache")]
fn sc_save_likes_cache(data: Value) {
    library::save_likes_cache(&data);
}

#[tauri::command(rename = "sc-download-track")]
async fn sc_download_track(app: AppHandle, state: State<'_, AppState>, mut t: download::DownloadReq) -> Result<Value, String> {
    let Some(dir) = t.dir.as_deref().filter(|dir| !dir.is_empty()) else {
        return Ok(json!({ "error": "no_dir" }));
    };
    if !state.media_folders.lock().is_ok_and(|paths| paths.contains(Path::new(dir))) {
        return Ok(json!({ "error": "no_dir" }));
    }
    if let Some(token) = t.token.as_mut() {
        *token = state.sc.credentials(token, "").0;
    }
    Ok(download::sc_download_track(&app, t).await)
}

/// Есть ли ffmpeg: от этого зависит, будет ли hls-трек в mp3 или в m4a.
/// Спрашивает диалог скачивания, чтобы не обещать в имени файла одно,
/// а сохранить другое.
#[tauri::command(rename = "sc-has-ffmpeg")]
fn sc_has_ffmpeg(app: AppHandle) -> bool {
    download::has_ffmpeg(&app)
}

// ── discord ───────────────────────────────────────────────────────────────

#[tauri::command(rename = "discord-rpc-enabled")]
fn discord_rpc_enabled(state: State<'_, AppState>, r#on: bool) {
    let _ = state.rpc.send(discord::Cmd::SetEnabled(r#on));
}

#[tauri::command(rename = "discord-update")]
fn discord_update(state: State<'_, AppState>, data: Value) -> Result<(), String> {
    let presence = discord::Presence {
        title: str_field(&data, "title"),
        artist: str_field(&data, "artist"),
        duration: num_field(&data, "duration"),
        position: opt_num_field(&data, "position"),
        playback_rate: opt_num_field(&data, "playbackRate"),
        progress: num_field(&data, "progress"),
        cover_url: str_field(&data, "coverUrl"),
        cover_key: str_field(&data, "coverKey"),
        is_playing: data.get("isPlaying").and_then(Value::as_bool).unwrap_or(false),
        sampled_at_ms: num_field(&data, "sampledAt"),
        timestamp: {
            let t = str_field(&data, "timestamp");
            if t.is_empty() { "progress".into() } else { t }
        },
    };
    state.rpc.send(discord::Cmd::Update(Box::new(presence))).map_err(|_| "rpc worker закрыт".into())
}

#[tauri::command(rename = "discord-clear")]
fn discord_clear(state: State<'_, AppState>) {
    let _ = state.rpc.send(discord::Cmd::Clear);
}

fn str_field(data: &Value, key: &str) -> String {
    data.get(key).and_then(Value::as_str).unwrap_or("").to_string()
}

/// Number(x) в js превращал в 0 и NaN, и non-finite — тоже; as_f64 на
/// не-числе даёт None, а json со значением NaN не сериализуется вовсе
fn num_field(data: &Value, key: &str) -> f64 {
    data.get(key)
        .and_then(Value::as_f64)
        .filter(|v| v.is_finite())
        .unwrap_or(0.0)
}

fn opt_num_field(data: &Value, key: &str) -> Option<f64> {
    data.get(key).and_then(Value::as_f64).filter(|v| v.is_finite())
}
