use std::time::Duration;

use chrono::{Duration as ChronoDuration, Local, NaiveTime};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;

use crate::model::{badge_count, parse_due, parse_hhmm};
use crate::state::AppState;

pub fn spawn(app: AppHandle) {
    std::thread::spawn(move || loop {
        std::thread::sleep(Duration::from_secs(20));
        tick(&app);
    });
}

fn tick(app: &AppHandle) {
    let state = app.state::<AppState>();
    let now = Local::now().naive_local();
    let mut fired: Vec<(String, String)> = Vec::new();
    let mut changed = false;

    {
        let Ok(mut data) = state.data.lock() else {
            return;
        };

        // 先拍一份 id → 标题，供子待办提醒时查出父任务名
        let titles: std::collections::HashMap<String, String> = data
            .tasks
            .iter()
            .map(|t| (t.id.clone(), t.title.clone()))
            .collect();

        for t in data.tasks.iter_mut() {
            if t.status == "done" {
                continue;
            }
            let Some(due_str) = t.due_at.clone() else {
                continue;
            };
            let Some(due) = parse_due(&due_str) else {
                continue;
            };
            let fire_at = due - ChronoDuration::minutes(t.remind_before.max(0));
            if now >= fire_at && t.reminded_at.as_deref() != Some(due_str.as_str()) {
                t.reminded_at = Some(due_str.clone());
                changed = true;
                let label = match t
                    .parent_id
                    .as_ref()
                    .and_then(|pid| titles.get(pid))
                    .filter(|p| !p.is_empty())
                {
                    Some(parent) => format!("{parent} · {}", t.title),
                    None => t.title.clone(),
                };
                fired.push((
                    "任务提醒".to_string(),
                    format!("{}（{} 到期）", label, due_str.replace('T', " ")),
                ));
            }
        }

        if data.settings.digest_enabled {
            if let Some((h, m)) = parse_hhmm(&data.settings.digest_time) {
                let today = Local::now().format("%Y-%m-%d").to_string();
                let target = NaiveTime::from_hms_opt(h, m, 0).unwrap_or(NaiveTime::MIN);
                if now.time() >= target
                    && data.settings.digest_last.as_deref() != Some(today.as_str())
                {
                    data.settings.digest_last = Some(today);
                    changed = true;
                    let open = data.tasks.iter().filter(|t| t.status != "done").count();
                    let due_today = data
                        .tasks
                        .iter()
                        .filter(|t| {
                            t.status != "done"
                                && t.due_at
                                    .as_deref()
                                    .and_then(parse_due)
                                    .map(|d| d.date() == now.date())
                                    .unwrap_or(false)
                        })
                        .count();
                    if open > 0 {
                        fired.push((
                            "今日待办汇总".to_string(),
                            format!("共 {open} 项待办，其中 {due_today} 项今天到期"),
                        ));
                    }
                }
            }
        }

        if changed {
            let _ = crate::persist::write(&state.path, &data);
        }
        let badge = badge_count(&data);
        drop(data);

        if changed {
            crate::tray::update_badge(app, badge);
            let _ = app.emit("app-data-changed", ());
        }
    }

    for (title, body) in fired {
        let _ = app.emit(
            "reminder",
            serde_json::json!({ "title": title, "body": body }),
        );
        let _ = app
            .notification()
            .builder()
            .title(&title)
            .body(&body)
            .show();
    }
}
