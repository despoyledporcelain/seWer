use std::cell::{Cell, RefCell};

use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use webview2_com::Microsoft::Web::WebView2::Win32::{
    ICoreWebView2_19, COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW,
    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL,
};
use windows::{
    core::{w, Interface},
    Win32::{
        Foundation::{HWND, LPARAM, LRESULT, WPARAM},
        UI::{
            Shell::{DefSubclassProc, RemoveWindowSubclass, SetWindowSubclass},
            WindowsAndMessaging::{
                IsIconic, IsWindowVisible, PostMessageW, RegisterWindowMessageW, WM_ENTERSIZEMOVE,
                WM_EXITSIZEMOVE, WM_NCDESTROY, WM_SIZE, WM_WINDOWPOSCHANGED,
            },
        },
    },
};

const SUBCLASS_ID: usize = 1;

thread_local! {
    static MAIN_WINDOW_APP: RefCell<Option<AppHandle>> = const { RefCell::new(None) };
    static WEBVIEW_HIDDEN: Cell<bool> = const { Cell::new(false) };
}

pub(crate) fn install(window: &WebviewWindow) {
    let Ok(hwnd) = window.hwnd() else { return };
    let visibility_message =
        unsafe { RegisterWindowMessageW(w!("seWer.WebViewVisibilityChanged")) };
    if unsafe {
        SetWindowSubclass(
            hwnd,
            Some(window_proc),
            SUBCLASS_ID,
            visibility_message as usize,
        )
    }
    .as_bool()
    {
        MAIN_WINDOW_APP.with_borrow_mut(|app| *app = Some(window.app_handle().clone()));
        sync_visibility(hwnd);
    }
}

fn window_hidden(hwnd: HWND) -> bool {
    unsafe { IsIconic(hwnd).as_bool() || !IsWindowVisible(hwnd).as_bool() }
}

fn sync_visibility(hwnd: HWND) {
    let hidden = window_hidden(hwnd);
    if WEBVIEW_HIDDEN.with(|previous| previous.replace(hidden)) == hidden {
        return;
    }
    let Some(app) = MAIN_WINDOW_APP.with_borrow(Clone::clone) else {
        return;
    };
    let Some(window) = app.get_webview_window("main") else {
        return;
    };
    let _ = window.with_webview(move |webview| {
        let controller = webview.controller();
        unsafe {
            let _ = controller.SetIsVisible(!hidden);
            // Ask Chromium to release memory while its playback and network scripts keep running.
            if let Ok(core) = controller
                .CoreWebView2()
                .and_then(|core| core.cast::<ICoreWebView2_19>())
            {
                let target = if hidden {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_LOW
                } else {
                    COREWEBVIEW2_MEMORY_USAGE_TARGET_LEVEL_NORMAL
                };
                let _ = core.SetMemoryUsageTargetLevel(target);
            }
        }
    });
}

unsafe extern "system" fn window_proc(
    hwnd: HWND,
    message: u32,
    wparam: WPARAM,
    lparam: LPARAM,
    _: usize,
    visibility_message: usize,
) -> LRESULT {
    if visibility_message != 0 && message == visibility_message as u32 {
        sync_visibility(hwnd);
        return LRESULT(0);
    }
    match message {
        WM_ENTERSIZEMOVE | WM_EXITSIZEMOVE => {
            if let Some(app) = MAIN_WINDOW_APP.with_borrow(|app| app.clone()) {
                let _ = app.emit_to("main", "window-moving", message == WM_ENTERSIZEMOVE);
            }
        }
        WM_NCDESTROY => {
            let _ = unsafe { RemoveWindowSubclass(hwnd, Some(window_proc), SUBCLASS_ID) };
            MAIN_WINDOW_APP.with_borrow_mut(Option::take);
            WEBVIEW_HIDDEN.set(false);
        }
        _ => {}
    }
    let result = unsafe { DefSubclassProc(hwnd, message, wparam, lparam) };
    if visibility_message != 0
        && matches!(message, WM_SIZE | WM_WINDOWPOSCHANGED)
        && window_hidden(hwnd) != WEBVIEW_HIDDEN.get()
    {
        // A Tauri show/hide call can still be on the stack during these messages.
        let _ =
            unsafe { PostMessageW(Some(hwnd), visibility_message as u32, WPARAM(0), LPARAM(0)) };
    }
    result
}
