//! Системные материалы прозрачного окна Windows.

use std::ffi::c_void;

use tauri::{
    window::{Effect as WindowEffect, EffectsBuilder},
    WebviewWindow,
};
use windows_sys::core::BOOL;
use windows_sys::Win32::Foundation::HWND;
use windows_sys::Win32::Graphics::Dwm::{
    DwmGetColorizationColor, DwmGetWindowAttribute, DwmSetWindowAttribute,
    DWMSBT_MAINWINDOW, DWMSBT_NONE, DWMSBT_TRANSIENTWINDOW, DWMWA_SYSTEMBACKDROP_TYPE,
    DWMWA_USE_IMMERSIVE_DARK_MODE, DWMWA_WINDOW_CORNER_PREFERENCE,
    DWMWCP_DONOTROUND, DWMWCP_ROUND,
};

/* Константы в windows-sys имеют тип DWMWINDOWATTRIBUTE = i32, а в вызове
   DwmSetWindowAttribute атрибут ждётся u32. Приводим здесь, один раз: в
   вызывающем коде за cast-ами не осталось бы ничего. */
const ATTR_BACKDROP: u32 = DWMWA_SYSTEMBACKDROP_TYPE as u32;
const ATTR_DARK: u32 = DWMWA_USE_IMMERSIVE_DARK_MODE as u32;
const ATTR_CORNERS: u32 = DWMWA_WINDOW_CORNER_PREFERENCE as u32;

/// `DWMWA_BORDER_COLOR`. В windows-sys этой константы нет — там выведены
/// только три атрибута про окно, — поэтому номер задан явно. Он
/// документированный и не менялся: 34.
const ATTR_BORDER: u32 = 34;

/// `DWMWA_COLOR_NONE` — «цвет не задан», `0xFFFFFF00` из `dwmapi.h`.
/// Именно это значение, а не чёрный, выключает рамку: чёрным мы бы просто
/// перекрасили её, и на тёмной теме она бы осталась. Как `i32` это -256.
const COLOR_NONE: i32 = 0xFFFF_FF00u32 as i32;

const HRESULT_OK: i32 = 0;

/// Убрать рамку окна.
///
/// DWM рисует вокруг любого верхнеуровневого окна рамку в 1px, и у frameless
/// (`decorations: false`) она никуда не девается. На скруглённой панели это
/// и есть «полоски на углах»: дуга рамки идёт по радиусу ОКНА, а панель
/// скруглена своим, и на стыке остаётся кусок рамки.
///
/// Отдельно про цвета: рамка белая, когда окно неактивно, и чёрная, когда
/// активное. Это не два разных дефекта, а одно и то же свойство окна в двух
/// состояниях, поэтому и лечится одним вызовом. Покрасить в цвет фона нельзя:
/// фон у нас прозрачный и меняется темой, а рамка всё равно осталась бы там,
/// где не совпала.
pub fn hide_border(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else { return };
    /* hwnd приходит из крейта `windows`, а DWM мы зовём из `windows-sys`.
       это разные крейты и один и тот же указатель: HWND у обоих — просто
       *mut c_void, поэтому достаточно приведения, новой зависимости не нужно */
    hide_border_hwnd(hwnd.0 as HWND);
}

/// То же самое, но hwnd уже на руках. Нужно apply(): он держит hwnd и после
/// установки материала обязан переснять рамку — заново доставать его из крейта
/// `windows` ради одного вызова незачем.
fn hide_border_hwnd(hwnd: HWND) {
    set(hwnd, ATTR_BORDER, COLOR_NONE);
}

fn set(hwnd: HWND, attr: u32, value: i32) -> i32 {
    unsafe {
        DwmSetWindowAttribute(
            hwnd,
            attr,
            &value as *const i32 as *const c_void,
            std::mem::size_of::<i32>() as u32,
        ) as i32
    }
}

fn get(hwnd: HWND, attr: u32) -> Option<i32> {
    let mut out: i32 = 0;
    let hr = unsafe {
        DwmGetWindowAttribute(
            hwnd,
            attr,
            &mut out as *mut i32 as *mut c_void,
            std::mem::size_of::<i32>() as u32,
        )
    } as i32;
    if hr < HRESULT_OK {
        None
    } else {
        Some(out)
    }
}

/// Вызывается на UI-потоке: Tauri применяет эффект синхронно на нём.
pub fn apply(window: &WebviewWindow, effect: &str) -> bool {
    let Ok(hwnd) = window.hwnd() else { return false };
    let hwnd = hwnd.0 as HWND;

    // Tauri очищает свой Acrylic перед установкой любого другого материала.
    if effect != "acrylic" && window.set_effects(None).is_err() {
        return false;
    }
    set(hwnd, ATTR_DARK, 1);
    set(hwnd, ATTR_CORNERS, if effect == "off" { DWMWCP_DONOTROUND } else { DWMWCP_ROUND });

    let applied = match effect {
        "acrylic" => {
            // На новых Windows Tauri использует DWM, на старых — Acrylic через
            // Window Composition Attribute. Проверка DWM доступна только в первом случае.
            set(hwnd, ATTR_BACKDROP, DWMSBT_NONE);
            let build = windows_version::OsVersion::current().build;
            build >= 17763
                && window.set_effects(EffectsBuilder::new().effect(WindowEffect::Acrylic).build()).is_ok()
                && (build < 22523 || get(hwnd, ATTR_BACKDROP) == Some(DWMSBT_TRANSIENTWINDOW))
        }
        "mica" => set(hwnd, ATTR_BACKDROP, DWMSBT_MAINWINDOW) >= HRESULT_OK
            && get(hwnd, ATTR_BACKDROP) == Some(DWMSBT_MAINWINDOW),
        _ => {
            set(hwnd, ATTR_BACKDROP, DWMSBT_NONE);
            true
        }
    };
    if !applied {
        let _ = window.set_effects(None);
        set(hwnd, ATTR_BACKDROP, DWMSBT_NONE);
        set(hwnd, ATTR_CORNERS, DWMWCP_DONOTROUND);
    }
    // Установка материала сбрасывает цвет рамки DWM.
    hide_border_hwnd(hwnd);
    applied
}

pub fn normalize(effect: &str) -> &'static str {
    match effect {
        "mica" => "mica",
        "acrylic" => "acrylic",
        "hyperglass" => "hyperglass",
        _ => "off",
    }
}

/// Акцент Windows в виде `#rrggbb` — тот самый цвет, которым система красит
/// заголовки окон, границы и материал. Нужен тонировке обложек «в цвет
/// системы»: без него третий режим пришлось бы держать на своём акценте, и он
/// не совпадал бы с микой.
///
/// `DwmGetColorizationColor` отдаёт AARRGGBB вместе с флагом непрозрачности.
/// Старшие байты альфы нас не интересуют: тонировка — это `mix-blend-mode:
/// color`, где берутся оттенок и насыщенность источника, а яркость остаётся у
/// обложки. Поэтому возвращаем только RGB.
pub fn accent_hex() -> Option<String> {
    let mut argb: u32 = 0;
    let mut opaque: BOOL = 0;
    let hr = unsafe { DwmGetColorizationColor(&mut argb, &mut opaque) } as i32;
    if hr < HRESULT_OK {
        return None;
    }
    Some(format!(
        "#{:02x}{:02x}{:02x}",
        (argb >> 16) & 0xff,
        (argb >> 8) & 0xff,
        argb & 0xff
    ))
}
