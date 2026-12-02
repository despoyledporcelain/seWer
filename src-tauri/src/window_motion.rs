use std::cell::RefCell;

use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use windows::Win32::{
    Foundation::{HWND, LPARAM, LRESULT, WPARAM},
    UI::{
        Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
        WindowsAndMessaging::{WM_ENTERSIZEMOVE, WM_EXITSIZEMOVE, WM_NCDESTROY},
    },
};

const SUBCLASS_ID: usize = 1;

thread_local! {
    static MAIN_WINDOW_APP: RefCell<Option<AppHandle>> = const { RefCell::new(None) };
}

pub(crate) fn install(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else { return };
    if unsafe { SetWindowSubclass(hwnd, Some(window_proc), SUBCLASS_ID, 0) }.as_bool() {
        MAIN_WINDOW_APP.with_borrow_mut(|app| *app = Some(window.app_handle().clone()));
    }
}

unsafe extern "system" fn window_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _: usize,
    _: usize,
) -> LRESULT {
    match message {
        WM_ENTERSIZEMOVE | WM_EXITSIZEMOVE => {
            if let Some(app) = MAIN_WINDOW_APP.with_borrow(|app| app.clone()) {
                let _ = app.emit_to("main", "window-moving", message == WM_ENTERSIZEMOVE);
            }
        }
        WM_NCDESTROY => {
            let _ = unsafe { RemoveWindowSubclass(hwnd, Some(window_proc), SUBCLASS_ID) };
            MAIN_WINDOW_APP.with_borrow_mut(Option::take);
        }
        _ => {}
    }
    unsafe { DefSubclassProc(hwnd, message, wparam, lparam) }
}
