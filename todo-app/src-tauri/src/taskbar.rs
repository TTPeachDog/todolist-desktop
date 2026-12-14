use std::ffi::c_void;

#[link(name = "user32")]
extern "system" {
    fn GetWindowLongPtrW(hwnd: *mut c_void, index: i32) -> isize;
    fn SetWindowLongPtrW(hwnd: *mut c_void, index: i32, value: isize) -> isize;
    fn ShowWindow(hwnd: *mut c_void, cmd: i32) -> i32;
    fn IsWindowVisible(hwnd: *mut c_void) -> i32;
}

const GWL_EXSTYLE: i32 = -20;
const WS_EX_TOOLWINDOW: isize = 0x0000_0080;
const WS_EX_APPWINDOW: isize = 0x0004_0000;
const SW_HIDE: i32 = 0;
const SW_SHOWNA: i32 = 8;

/// 控制窗口是否在任务栏出现按钮。
///
/// tao 的 `set_skip_taskbar` 走的是 `ITaskbarList::DeleteTab`，Windows 11 的新任务栏
/// 会忽略这个调用（实测按钮仍在）。这里直接改扩展样式 `WS_EX_TOOLWINDOW`，
/// 再隐藏-显示一次让任务栏刷新按钮。
pub fn set_in_taskbar(win: &tauri::WebviewWindow, visible: bool) {
    let Ok(hwnd) = win.hwnd() else {
        return;
    };
    let h = hwnd.0;
    unsafe {
        let ex = GetWindowLongPtrW(h, GWL_EXSTYLE);
        let target = if visible {
            (ex & !WS_EX_TOOLWINDOW) | WS_EX_APPWINDOW
        } else {
            (ex | WS_EX_TOOLWINDOW) & !WS_EX_APPWINDOW
        };
        if target == ex {
            return;
        }
        SetWindowLongPtrW(h, GWL_EXSTYLE, target);
        if IsWindowVisible(h) != 0 {
            ShowWindow(h, SW_HIDE);
            ShowWindow(h, SW_SHOWNA);
        }
    }
}
