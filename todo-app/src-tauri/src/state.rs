use std::path::PathBuf;
use std::sync::Mutex;

use crate::model::{AppData, WindowRect};

pub struct AppState {
    pub data: Mutex<AppData>,
    pub path: PathBuf,
    pub fallback: bool,
    /// 贴边收起前保存的窗口矩形；Some 表示当前处于收起状态
    pub collapsed: Mutex<Option<WindowRect>>,
    pub geom_dirty: Mutex<bool>,
}

impl AppState {
    pub fn new(data: AppData, path: PathBuf, fallback: bool) -> Self {
        Self {
            data: Mutex::new(data),
            path,
            fallback,
            collapsed: Mutex::new(None),
            geom_dirty: Mutex::new(false),
        }
    }
}
