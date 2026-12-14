use chrono::{Local, NaiveDateTime};
use serde::{Deserialize, Serialize};

fn default_remind() -> i64 {
    10
}

fn default_status() -> String {
    "todo".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Category {
    pub id: String,
    pub name: String,
    pub color: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub id: String,
    #[serde(default)]
    pub title: String,
    #[serde(default)]
    pub note: String,
    #[serde(default = "default_status")]
    pub status: String,
    #[serde(default)]
    pub category_id: Option<String>,
    #[serde(default)]
    pub due_at: Option<String>,
    #[serde(default = "default_remind")]
    pub remind_before: i64,
    #[serde(default)]
    pub order: f64,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub reminded_at: Option<String>,
    /// 父任务 id；None 表示顶级任务，Some 表示这是一条子待办
    #[serde(default)]
    pub parent_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub x: i32,
    pub y: i32,
    pub w: u32,
    pub h: u32,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Settings {
    pub default_remind_before: i64,
    pub digest_enabled: bool,
    pub digest_time: String,
    pub hide_completed: bool,
    pub auto_hide_edge: bool,
    #[serde(default)]
    pub window: Option<WindowRect>,
    #[serde(default)]
    pub digest_last: Option<String>,
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            default_remind_before: 10,
            digest_enabled: true,
            digest_time: "09:00".to_string(),
            hide_completed: false,
            auto_hide_edge: true,
            window: None,
            digest_last: None,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppData {
    pub version: u32,
    pub tasks: Vec<Task>,
    pub categories: Vec<Category>,
    pub settings: Settings,
}

impl Default for AppData {
    fn default() -> Self {
        Self {
            version: 1,
            tasks: Vec::new(),
            categories: vec![Category {
                id: "default".to_string(),
                name: "默认".to_string(),
                color: "#007aff".to_string(),
            }],
            settings: Settings::default(),
        }
    }
}

pub fn parse_due(s: &str) -> Option<NaiveDateTime> {
    NaiveDateTime::parse_from_str(s, "%Y-%m-%dT%H:%M").ok()
}

pub fn parse_hhmm(s: &str) -> Option<(u32, u32)> {
    let mut it = s.split(':');
    let h = it.next()?.trim().parse::<u32>().ok()?;
    let m = it.next()?.trim().parse::<u32>().ok()?;
    if h > 23 || m > 59 {
        return None;
    }
    Some((h, m))
}

/// 托盘角标数字：未完成且今天到期（含已逾期）的任务数
pub fn badge_count(data: &AppData) -> usize {
    let today = Local::now().date_naive();
    data.tasks
        .iter()
        .filter(|t| {
            if t.status == "done" {
                return false;
            }
            match t.due_at.as_deref().and_then(parse_due) {
                Some(d) => d.date() <= today,
                None => false,
            }
        })
        .count()
}
