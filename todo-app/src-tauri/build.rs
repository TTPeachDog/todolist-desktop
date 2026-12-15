fn main() {
    // 前端产物变了要重新内嵌到 exe（否则 cargo 认为源码没变，跳过重编译）
    println!("cargo:rerun-if-changed=../dist");

    // 版本号唯一来源：Cargo.toml 的 [package] version（CARGO_PKG_VERSION）。
    // tauri.conf.json 不再写 version；这里通过 Tauri 自带的 TAURI_CONFIG 合并机制把版本注入给
    // tauri-build，使 exe 的 FileVersion / ProductVersion 与 Cargo.toml 保持一致。
    // 若外部（tauri CLI --config）已设置 TAURI_CONFIG，则保留原内容、只补上 version。
    let version = env!("CARGO_PKG_VERSION");
    match std::env::var("TAURI_CONFIG") {
        Ok(existing) if !existing.trim().is_empty() => {
            let merged = inject_version(&existing, version);
            std::env::set_var("TAURI_CONFIG", merged);
        }
        _ => {
            std::env::set_var("TAURI_CONFIG", format!("{{\"version\":\"{version}\"}}"));
        }
    }

    tauri_build::build()
}

/// 往一段 JSON 对象字符串里补上 `"version":"x"`；解析失败时退回只含 version 的对象
fn inject_version(json: &str, version: &str) -> String {
    let trimmed = json.trim();
    let Some(rest) = trimmed.strip_prefix('{') else {
        return format!("{{\"version\":\"{version}\"}}");
    };
    let Some(body) = rest.strip_suffix('}') else {
        return format!("{{\"version\":\"{version}\"}}");
    };
    let body = body.trim();
    if body.is_empty() {
        format!("{{\"version\":\"{version}\"}}")
    } else if body.contains("\"version\"") {
        json.to_string()
    } else {
        format!("{{\"version\":\"{version}\",{body}}}")
    }
}
