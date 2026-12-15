# 发布规范

适用于本仓库的 GitHub 正式发布。流程保持手动、轻量，不依赖 CI 或额外工具。

## 版本号：单一来源

- 唯一可编辑位置：`todo-app/src-tauri/Cargo.toml` 的 `[package] version`。
- `tauri.conf.json` 不写 `version`：Tauri 构建时回退到 Cargo.toml 的版本（应用内 `package_info` 使用它）；
  `build.rs` 再通过 Tauri 自带的 `TAURI_CONFIG` 合并机制把 `CARGO_PKG_VERSION` 注入给 `tauri-build`，
  让 exe 的 `FileVersion` / `ProductVersion` 与 Cargo.toml 一致。
- `package.json` 不写 `version`，避免第二处维护。
- 发布时只改 Cargo.toml 一处；Tag、ZIP 文件名、CHANGELOG 标题都跟着这个版本号。

## 每次发布前必须做

1. 把 `todo-app/src-tauri/Cargo.toml` 的 version 改成新版本号（例如 `1.1.1`）。
2. 在 `CHANGELOG.md` 顶部新增对应条目，只写本次真实实现的改动。
3. 完整构建（前端 + Rust）：

   ```powershell
   cd todo-app
   npm run build

   cd src-tauri
   cargo build --release --target x86_64-pc-windows-gnu --features custom-protocol
   ```

   MinGW 链接器不支持带空格的路径，路径含空格时用目录联接 / `subst` 绕开。
4. 打包（`release/` 不入库，按需创建）：

   | 压缩包内文件 | 来源 |
   | --- | --- |
   | `TodoList.exe` | `todo-app/src-tauri/target/x86_64-pc-windows-gnu/release/todolist.exe` |
   | `WebView2Loader.dll` | 同目录的 `WebView2Loader.dll` |
   | `使用说明.txt` | 仓库根目录的 `使用说明.txt` |

   压缩包命名为 `TodoList-v<版本>-win64.zip`。
5. 核验（缺一不可）：
   - ZIP 里三个文件都在、文件名与路径正确、大小非 0；
   - exe 的版本资源等于本次版本号（`(Get-Item TodoList.exe).VersionInfo.FileVersion`）；
   - `cargo metadata` 里的本包版本等于本次版本号。
6. 从 main 切分支提交，开 PR；不直接推 main。PR 说明里写出变更、文档、版本号来源、构建与 ZIP 核验结果。
   合并后再发布；若需要从尚未合并的 PR 提交发布，必须在 Release 说明和汇报里注明。
7. 在 main 上打 Tag `v<版本>`，创建 GitHub Release：
   - 标题：`TodoList v<版本>`
   - 更新说明：与 `CHANGELOG.md` 对应条目一致
   - 附件：上传第 5 步核验过的 ZIP

## 始终遵守

- 每次更新 Release，必须同步更新版本号（Cargo.toml）与 `CHANGELOG.md`；Release 说明与 CHANGELOG 条目一致。
- 版本号保持单一来源，不在其它文件或脚本里重复写死。
- 每次发布前必须真实构建、打包并核验产物；未验证的产物不得上传。
- README 始终只保留项目介绍、核心功能与基本使用说明，不记录版本号、版本历史、Release 更新说明或发布流程。
- Release 说明只写已实现的改动，不编造功能。
