use tauri::image::Image;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter, Manager};

const TRAY_ID: &str = "main";

/// 托盘菜单（每次重建，勾选状态从系统里的自启动注册项实时读取）
fn tray_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let auto_enabled = crate::autostart::is_enabled();
    let show = MenuItem::with_id(app, "show", "显示窗口", true, None::<&str>)?;
    let new_task = MenuItem::with_id(app, "new", "新建任务", true, None::<&str>)?;
    let autostart = CheckMenuItem::with_id(
        app,
        "autostart",
        "开机自启动",
        true,
        auto_enabled,
        None::<&str>,
    )?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
    Menu::with_items(
        app,
        &[
            &show,
            &new_task,
            &autostart,
            &PredefinedMenuItem::separator(app)?,
            &quit,
        ],
    )
}

/// 自启动状态变化后刷新托盘的勾选状态
pub fn refresh_menu(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = tray_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn toggle_autostart(app: &AppHandle) {
    let target = !crate::autostart::is_enabled();
    if let Err(e) = crate::autostart::set_enabled(target) {
        eprintln!("[autostart] toggle failed: {e}");
    }
    let now = crate::autostart::is_enabled();
    refresh_menu(app);
    let _ = app.emit("autostart-changed", now);
}

pub fn build(app: &AppHandle) -> tauri::Result<()> {
    let menu = tray_menu(app)?;

    let icon = app
        .default_window_icon()
        .cloned()
        .unwrap_or_else(|| Image::new_owned(vec![0, 0, 0, 0], 1, 1));

    TrayIconBuilder::with_id(TRAY_ID)
        .icon(icon)
        .tooltip("待办清单")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "show" => show_window(app),
            "new" => {
                show_window(app);
                let _ = app.emit("new-task", ());
            }
            "autostart" => toggle_autostart(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_window(tray.app_handle());
            }
        })
        .build(app)?;

    Ok(())
}

pub fn show_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        // 若窗口正处于贴边收起状态，先把尺寸还原成完整窗口
        crate::force_expand(app);
        let _ = win.set_focus();
    }
}

/// 3x5 点阵数字，用来在托盘图标右下角画角标
const DIGITS: [[u8; 5]; 10] = [
    [0b111, 0b101, 0b101, 0b101, 0b111],
    [0b010, 0b110, 0b010, 0b010, 0b111],
    [0b111, 0b001, 0b111, 0b100, 0b111],
    [0b111, 0b001, 0b111, 0b001, 0b111],
    [0b101, 0b101, 0b111, 0b001, 0b001],
    [0b111, 0b100, 0b111, 0b001, 0b111],
    [0b111, 0b100, 0b111, 0b101, 0b111],
    [0b111, 0b001, 0b010, 0b010, 0b010],
    [0b111, 0b101, 0b111, 0b101, 0b111],
    [0b111, 0b101, 0b111, 0b001, 0b111],
];

/// 3×5 点阵的加号，用于 “9+”
const PLUS: [u8; 5] = [0b000, 0b010, 0b111, 0b010, 0b000];

fn glyph(ch: char) -> [u8; 5] {
    ch.to_digit(10)
        .map(|d| DIGITS[d as usize])
        .unwrap_or(PLUS)
}

pub fn update_badge(app: &AppHandle, count: usize) {
    let Some(tray) = app.tray_by_id(TRAY_ID) else {
        return;
    };
    let Some(base) = app.default_window_icon() else {
        return;
    };
    let (w, h) = (base.width() as usize, base.height() as usize);
    if w == 0 || h == 0 {
        return;
    }
    let mut rgba = base.rgba().to_vec();
    if count > 0 {
        draw_badge(&mut rgba, w, h, count);
    }
    let icon = Image::new_owned(rgba, w as u32, h as u32);
    let _ = tray.set_icon(Some(icon));
    let _ = tray.set_tooltip(Some(if count > 0 {
        format!("待办清单 · 今日 {count} 项")
    } else {
        "待办清单".to_string()
    }));
}

fn put(px: &mut [u8], w: usize, h: usize, x: i32, y: i32, c: [u8; 4]) {
    if x < 0 || y < 0 || x >= w as i32 || y >= h as i32 {
        return;
    }
    let i = (y as usize * w + x as usize) * 4;
    if i + 3 < px.len() {
        px[i..i + 4].copy_from_slice(&c);
    }
}

fn draw_badge(px: &mut [u8], w: usize, h: usize, count: usize) {
    // 角标只占图标右下角约一半直径，避免糊住整个图标（方案 B）
    let r = (w as f32 * 0.25).max(4.0);
    let cx = w as f32 - r - 1.0;
    let cy = h as f32 - r - 1.0;
    let red = [239u8, 68, 68, 255];
    let white = [255u8, 255, 255, 255];

    let mut y = 0i32;
    while y < h as i32 {
        let mut x = 0i32;
        while x < w as i32 {
            let dx = x as f32 - cx;
            let dy = y as f32 - cy;
            if dx * dx + dy * dy <= r * r {
                put(px, w, h, x, y, red);
            }
            x += 1;
        }
        y += 1;
    }

    // 超过 9 显示 9+，两位数在 16px 圆里放不下
    let text = if count > 9 {
        "9+".to_string()
    } else {
        count.to_string()
    };
    // 单倍点阵（3×5），字号比原来小一半
    let scale: i32 = 1;
    let glyph_w = 3 * scale;
    let gap = scale;
    let total = text.chars().count() as i32 * glyph_w + (text.chars().count() as i32 - 1) * gap;
    let start_x = cx.round() as i32 - total / 2;
    let start_y = cy.round() as i32 - (5 * scale) / 2;

    for (idx, ch) in text.chars().enumerate() {
        let rows = glyph(ch);
        let ox = start_x + idx as i32 * (glyph_w + gap);
        for (ry, row) in rows.iter().enumerate() {
            for rx in 0..3i32 {
                if row & (0b100 >> rx) != 0 {
                    for sy in 0..scale {
                        for sx in 0..scale {
                            put(
                                px,
                                w,
                                h,
                                ox + rx * scale + sx,
                                start_y + ry as i32 * scale + sy,
                                white,
                            );
                        }
                    }
                }
            }
        }
    }
}
