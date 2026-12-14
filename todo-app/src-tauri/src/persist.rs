use std::fs;
use std::path::{Path, PathBuf};

use crate::model::AppData;

pub const FILE_NAME: &str = "TodoList.data.json";

pub struct Store {
    pub path: PathBuf,
    pub fallback: bool,
}

/// 优先把数据放在 exe 旁边（绿色版）；目录不可写时回退到 AppData。
pub fn resolve() -> Store {
    if let Ok(exe) = std::env::current_exe() {
        if let Some(dir) = exe.parent() {
            if can_write(dir) {
                return Store {
                    path: dir.join(FILE_NAME),
                    fallback: false,
                };
            }
        }
    }
    let base = std::env::var("APPDATA").unwrap_or_else(|_| ".".to_string());
    let dir = PathBuf::from(base).join("TodoList");
    let _ = fs::create_dir_all(&dir);
    Store {
        path: dir.join(FILE_NAME),
        fallback: true,
    }
}

fn can_write(dir: &Path) -> bool {
    let probe = dir.join(".todolist_write_probe");
    match fs::write(&probe, b"ok") {
        Ok(_) => {
            let _ = fs::remove_file(&probe);
            true
        }
        Err(_) => false,
    }
}

pub fn read(path: &Path) -> AppData {
    match fs::read_to_string(path) {
        Ok(text) => match serde_json::from_str::<AppData>(&text) {
            Ok(data) => data,
            Err(e) => {
                eprintln!("[persist] 数据解析失败，已忽略旧文件: {e}");
                let backup = path.with_extension("json.bad");
                let _ = fs::copy(path, backup);
                AppData::default()
            }
        },
        Err(_) => AppData::default(),
    }
}

/// 原子写入：先写临时文件再替换，避免断电/崩溃写坏数据
pub fn write(path: &Path, data: &AppData) -> std::io::Result<()> {
    let json = serde_json::to_string_pretty(data)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, json)?;
    if path.exists() {
        let _ = fs::remove_file(path);
    }
    fs::rename(&tmp, path)
}
