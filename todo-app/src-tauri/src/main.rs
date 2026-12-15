#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod model;
mod persist;
mod reminder;
mod state;
mod taskbar;
mod tray;
mod autostart;

use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, State, WindowEvent};

use model::{AppData, WindowRect};
use state::AppState;

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct LoadPayload {
    data: AppData,
    data_path: String,
    fallback: bool,
}

#[tauri::command]
fn load_app(state: State<'_, AppState>) -> LoadPayload {
    let data = state.data.lock().unwrap().clone();
    LoadPayload {
        data,
        data_path: state.path.to_string_lossy().to_string(),
        fallback: state.fallback,
    }
}

#[tauri::command]
fn save_app(app: AppHandle, state: State<'_, AppState>, mut data: AppData) -> Result<(), String> {
    let badge = {
        let mut cur = state.data.lock().unwrap();
        // 后端维护的字段不信任前端回传，保留原值
        data.settings.window = cur.settings.window.clone();
        data.settings.digest_last = cur.settings.digest_last.clone();
        // 保留后端已经触发过的提醒标记，避免前端回传陈旧数据导致重复提醒
        for t in data.tasks.iter_mut() {
            if let Some(prev) = cur.tasks.iter().find(|p| p.id == t.id) {
                if prev.due_at == t.due_at && t.reminded_at.is_none() {
                    t.reminded_at = prev.reminded_at.clone();
                }
            }
        }
        *cur = data;
        let snapshot = cur.clone();
        let badge = model::badge_count(&snapshot);
        persist::write(&state.path, &snapshot).map_err(|e| e.to_string())?;
        badge
    };
    tray::update_badge(&app, badge);
    Ok(())
}

#[tauri::command]
fn set_collapsed(app: AppHandle, state: State<'_, AppState>, hidden: bool) -> Result<(), String> {
    let win = app
        .get_webview_window("main")
        .ok_or_else(|| "窗口不存在".to_string())?;
    // 最小化时窗口矩形是 -32000 的图标矩形，不能当成收起前的几何保存
    if win.is_minimized().unwrap_or(false) {
        return Ok(());
    }
    let mut col = state.collapsed.lock().unwrap();
    if hidden {
        if col.is_some() {
            return Ok(());
        }
        let pos = win.outer_position().map_err(|e| e.to_string())?;
        let size = win.outer_size().map_err(|e| e.to_string())?;
        let (mx, my, mw, mh) = monitor_bounds(&win);
        *col = Some(WindowRect {
            x: pos.x,
            y: pos.y,
            w: size.width,
            h: size.height,
        });
        // 收起后只是一小段把手：6×40，放在原窗口「上部四分之一」的中间，
        // 不再整条贴边，避免挡住浏览器右侧滚动条 / 进度条。
        let anchor_y = pos.y + (size.height as i32) / 8 - (STRIP_H as i32) / 2;
        let anchor_y = anchor_y.clamp(my, (my + mh - STRIP_H as i32).max(my));
        // 6px 宽的窗口会整块落在 Windows 的 resize 边框里，鼠标事件会被非客户区吃掉，
        // 导致悬停无法展开；收起期间先关掉可调大小。
        let _ = win.set_resizable(false);
        win.set_size(PhysicalSize::new(STRIP_W, STRIP_H))
            .map_err(|e| e.to_string())?;
        win.set_position(PhysicalPosition::new(mx + mw - STRIP_W as i32, anchor_y))
            .map_err(|e| e.to_string())?;
        // 顺序很重要：set_always_on_top 会重算窗口样式，冲掉手动设置的 TOOLWINDOW，
        // 所以先置顶、再关任务栏按钮。把手始终留在最上层，避免被别的程序盖住。
        let _ = win.set_always_on_top(true);
        taskbar::set_in_taskbar(&win, false);
    } else if let Some(rect) = col.take() {
        let _ = win.set_resizable(true);
        let _ = win.set_always_on_top(false);
        taskbar::set_in_taskbar(&win, true);
        win.set_size(PhysicalSize::new(rect.w, rect.h))
            .map_err(|e| e.to_string())?;
        win.set_position(PhysicalPosition::new(rect.x, rect.y))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

#[tauri::command]
fn open_data_dir(state: State<'_, AppState>) -> Result<(), String> {
    let path = state.path.clone();
    let arg = format!("/select,{}", path.to_string_lossy());
    std::process::Command::new("explorer")
        .arg(arg)
        .spawn()
        .map_err(|e| e.to_string())?;
    Ok(())
}

#[tauri::command]
fn hide_to_tray(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.hide();
    }
}

#[tauri::command]
fn minimize_window(app: AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.minimize();
    }
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

#[tauri::command]
fn get_autostart(app: AppHandle) -> Result<bool, String> {
    let _ = app;
    Ok(autostart::is_enabled())
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<bool, String> {
    let now = autostart::set_enabled(enabled)?;
    eprintln!("[autostart] set {enabled} -> {now}");
    tray::refresh_menu(&app);
    let _ = app.emit("autostart-changed", now);
    Ok(now)
}

/// WebView2 的用户数据目录：优先放 exe 旁边（真正绿色、可随目录整体搬走），不可写则用默认位置
fn webview_data_dir() -> Option<std::path::PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let dir = exe.parent()?.join("TodoList.WebView2");
    if std::fs::create_dir_all(&dir).is_err() {
        return None;
    }
    let probe = dir.join(".write-probe");
    if std::fs::write(&probe, b"ok").is_err() {
        return None;
    }
    let _ = std::fs::remove_file(&probe);
    Some(dir)
}

fn build_main_window(app: &AppHandle) -> tauri::Result<tauri::WebviewWindow> {
    let mut builder =
        tauri::WebviewWindowBuilder::new(app, "main", tauri::WebviewUrl::App("index.html".into()))
            .title("待办清单")
            .inner_size(380.0, 720.0)
            .min_inner_size(320.0, 420.0)
            .decorations(false)
            .transparent(true)
            .shadow(false)
            .resizable(true)
            .maximizable(false)
            .visible(false);

    if let Some(dir) = webview_data_dir() {
        eprintln!("[setup] webview data dir = {}", dir.display());
        builder = builder.data_directory(dir);
    } else {
        eprintln!("[setup] webview data dir = 默认位置");
    }

    builder.build()
}

/// 强制从「贴边收起」状态恢复成完整窗口（托盘显示窗口、异常同步时兜底）
pub fn force_expand(app: &AppHandle) {
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    let state = app.state::<AppState>();
    let rect = state
        .collapsed
        .lock()
        .ok()
        .and_then(|mut guard| guard.take());
    if let Some(rect) = rect {
        let _ = win.set_resizable(true);
        let _ = win.set_always_on_top(false);
        taskbar::set_in_taskbar(&win, true);
        let _ = win.set_size(PhysicalSize::new(rect.w, rect.h));
        let _ = win.set_position(PhysicalPosition::new(rect.x, rect.y));
    }
}

/// 贴边收起后的把手尺寸
const STRIP_W: u32 = 6;
const STRIP_H: u32 = 40;

/// 收起成 6×40 把手后，WebView2 的 6px 视口不一定能拿到鼠标事件，
/// 所以直接轮询系统光标：一旦进入把手范围就主动展开。
fn spawn_edge_watcher(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_millis(150));
        let collapsed = {
            let state = app.state::<AppState>();
            state
                .collapsed
                .lock()
                .map(|c| c.is_some())
                .unwrap_or(false)
        };
        if !collapsed {
            continue;
        }
        let Some(win) = app.get_webview_window("main") else {
            continue;
        };
        let (Ok(pos), Ok(size), Ok(cur)) = (
            win.outer_position(),
            win.outer_size(),
            win.cursor_position(),
        ) else {
            continue;
        };
        let pad = 2.0;
        let inside = cur.x >= pos.x as f64 - pad
            && cur.x <= (pos.x + size.width as i32) as f64 + pad
            && cur.y >= pos.y as f64 - pad
            && cur.y <= (pos.y + size.height as i32) as f64 + pad;
        if inside {
            force_expand(&app);
            let _ = app.emit("expanded", ());
        }
    });
}

fn monitor_bounds(win: &tauri::WebviewWindow) -> (i32, i32, i32, i32) {
    let m = win
        .current_monitor()
        .ok()
        .flatten()
        .or_else(|| win.primary_monitor().ok().flatten());
    match m {
        Some(m) => (
            m.position().x,
            m.position().y,
            m.size().width as i32,
            m.size().height as i32,
        ),
        None => (0, 0, 1920, 1080),
    }
}

/// 找出保存的矩形落在哪个显示器上（多屏时不要把它拉回主屏）
fn monitor_for_rect(
    win: &tauri::WebviewWindow,
    rect: Option<&WindowRect>,
) -> Option<tauri::Monitor> {
    let r = rect?;
    let cx = r.x + r.w as i32 / 2;
    let cy = r.y + r.h as i32 / 2;
    let monitors = win.available_monitors().ok()?;
    monitors.into_iter().find(|m| {
        let p = m.position();
        let s = m.size();
        cx >= p.x && cx < p.x + s.width as i32 && cy >= p.y && cy < p.y + s.height as i32
    })
}

fn restore_window(app: &AppHandle, win: &tauri::WebviewWindow) {
    let state = app.state::<AppState>();
    let saved = state
        .data
        .lock()
        .map(|d| d.settings.window.clone())
        .unwrap_or(None);

    let monitor = monitor_for_rect(win, saved.as_ref())
        .or_else(|| win.current_monitor().ok().flatten())
        .or_else(|| win.primary_monitor().ok().flatten());
    let (mx, my, mw, mh) = match monitor.as_ref() {
        Some(m) => (
            m.position().x,
            m.position().y,
            m.size().width as i32,
            m.size().height as i32,
        ),
        None => (0, 0, 1280, 800),
    };

    // 高 DPI：默认尺寸按逻辑像素设计，保存下来的是物理像素，两者不能混用
    let scale = monitor
        .as_ref()
        .map(|m| m.scale_factor())
        .or_else(|| win.scale_factor().ok())
        .unwrap_or(1.0)
        .clamp(0.5, 4.0);
    let min_w = (320.0 * scale).round() as i32;
    let min_h = (420.0 * scale).round() as i32;

    match saved {
        Some(r) => {
            let w = (r.w as i32).max(min_w);
            let h = (r.h as i32).max(min_h);
            let x = r.x.clamp(mx - w + 80, mx + mw - 80);
            let y = r.y.clamp(my, my + mh - 80);
            let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
        None => {
            // 首次启动：380×720 是逻辑像素，按当前显示器缩放换算成物理像素
            let w = (380.0 * scale).round() as i32;
            let h = (720.0 * scale).round() as i32;
            let margin = (24.0 * scale).round() as i32;
            let x = mx + mw - w - margin;
            let y = my + (mh - h) / 2;
            let _ = win.set_size(PhysicalSize::new(w as u32, h as u32));
            let _ = win.set_position(PhysicalPosition::new(x, y));
        }
    }
}

fn mark_geom_dirty(app: &AppHandle) {
    let state = app.state::<AppState>();
    if let Ok(mut d) = state.geom_dirty.lock() {
        *d = true;
    };
}

fn save_geometry_if_dirty(app: &AppHandle) {
    let state = app.state::<AppState>();
    let dirty = {
        let Ok(mut d) = state.geom_dirty.lock() else {
            return;
        };
        let v = *d;
        *d = false;
        v
    };
    if !dirty {
        return;
    }
    // 收起状态下不记录几何，避免下次启动变成 6px 宽
    if state
        .collapsed
        .lock()
        .map(|c| c.is_some())
        .unwrap_or(false)
    {
        return;
    }
    let Some(win) = app.get_webview_window("main") else {
        return;
    };
    // 最小化时 GetWindowRect 返回 (-32000,-32000) 和图标尺寸，写进数据会毁掉保存的位置
    if win.is_minimized().unwrap_or(false) {
        return;
    }
    let (Ok(pos), Ok(size)) = (win.outer_position(), win.outer_size()) else {
        return;
    };
    let rect = WindowRect {
        x: pos.x,
        y: pos.y,
        w: size.width,
        h: size.height,
    };
    let Ok(mut data) = state.data.lock() else {
        return;
    };
    data.settings.window = Some(rect);
    let _ = persist::write(&state.path, &data);
}

fn main() {
    let store = persist::resolve();
    let existed = store.path.exists();
    let data = persist::read(&store.path);
    if !existed {
        // 首次运行就把数据文件落盘，用户能直接看到它、也方便备份
        let _ = persist::write(&store.path, &data);
    }
    let app_state = AppState::new(data, store.path.clone(), store.fallback);

    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .manage(app_state)
        .invoke_handler(tauri::generate_handler![
            load_app,
            save_app,
            set_collapsed,
            open_data_dir,
            hide_to_tray,
            minimize_window,
            quit_app,
            get_autostart,
            set_autostart
        ])
        .setup(|app| {
            let handle = app.handle().clone();
            // 由「开机自启动」拉起时带 --autostart 参数：静默启动到托盘，不弹窗口
            let launched_by_autostart = std::env::args().any(|a| a == "--autostart");
            match build_main_window(&handle) {
                Ok(win) => {
                    eprintln!("[setup] window created");
                    restore_window(&handle, &win);
                    if launched_by_autostart {
                        eprintln!("[setup] launched by autostart, stay hidden in tray");
                    } else if let Err(e) = win.show() {
                        eprintln!("[setup] window.show failed: {e}");
                    } else {
                        eprintln!("[setup] window shown");
                    }

                    let win_for_events = win.clone();
                    let handle_for_events = handle.clone();
                    win.on_window_event(move |event| match event {
                        WindowEvent::CloseRequested { api, .. } => {
                            api.prevent_close();
                            let _ = win_for_events.hide();
                        }
                        WindowEvent::Moved(_) | WindowEvent::Resized(_) => {
                            mark_geom_dirty(&handle_for_events);
                        }
                        _ => {}
                    });
                }
                Err(e) => {
                    eprintln!("[setup] window build failed: {e}");
                    return Err(e.into());
                }
            }

            match tray::build(&handle) {
                Ok(()) => eprintln!("[setup] tray ok"),
                Err(e) => eprintln!("[setup] tray build failed: {e}"),
            }

            let geo_handle = handle.clone();
            std::thread::spawn(move || loop {
                std::thread::sleep(Duration::from_millis(1200));
                save_geometry_if_dirty(&geo_handle);
            });

            let badge_handle = handle.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(900));
                let state = badge_handle.state::<AppState>();
                let count = state
                    .data
                    .lock()
                    .map(|d| model::badge_count(&d))
                    .unwrap_or(0);
                tray::update_badge(&badge_handle, count);
            });

            reminder::spawn(handle.clone());
            spawn_edge_watcher(handle.clone());
            Ok(())
        })
        .build(tauri::generate_context!())
        .expect("Tauri 应用初始化失败")
        .run(|_app, _event| {});
}
