//! 开机自启动：写当前用户注册表 HKCU\Software\Microsoft\Windows\CurrentVersion\Run
//!
//! 只写当前用户（HKCU），不需要管理员权限；不依赖 tauri-plugin-autostart。

use winreg::enums::{HKEY_CURRENT_USER, KEY_READ, KEY_SET_VALUE};
use winreg::RegKey;

const RUN_KEY: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const VALUE_NAME: &str = "TodoList";

/// 注册表里是否已有本程序的启动项
pub fn is_enabled() -> bool {
    RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(RUN_KEY, KEY_READ)
        .and_then(|key| key.get_value::<String, _>(VALUE_NAME))
        .is_ok()
}

/// 开启/关闭开机自启动；返回操作后的实际状态
pub fn set_enabled(enabled: bool) -> Result<bool, String> {
    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if enabled {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        // 路径带空格，必须加引号；--autostart 让程序开机时静默进托盘
        let command = format!("\"{}\" --autostart", exe.display());
        // 不用 create_subkey：它默认请求 KEY_ALL_ACCESS，在受限令牌下会被拒；
        // 只要 KEY_SET_VALUE 就够写值了
        let (key, _) = hkcu
            .create_subkey_with_flags(RUN_KEY, KEY_SET_VALUE | KEY_READ)
            .map_err(|e| e.to_string())?;
        key.set_value(VALUE_NAME, &command)
            .map_err(|e| e.to_string())?;
    } else if let Ok(key) = hkcu.open_subkey_with_flags(RUN_KEY, KEY_SET_VALUE | KEY_READ) {
        // 没有这个值也无所谓，忽略 NotFound
        let _ = key.delete_value(VALUE_NAME);
    }
    Ok(is_enabled())
}
