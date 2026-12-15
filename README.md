# TodoList · 桌面待办清单

一个贴屏幕右侧的 Windows 待办应用：卡片式任务列表、按日期自动分组、可收成一个小把手贴在边上。
绿色免安装，双击 exe 就能用，数据跟着文件夹走。

技术栈：**Tauri v2**（Rust 后端 + Vue 3 前端 + 系统 WebView2）。

## 截图

浅色 / 深色（380×720，右侧贴边面板）：

![浅色与深色](preview/04-apple-light-dark.png)

子待办展开态：

![子待办展开](preview/11-subtasks-expanded.png)

## 功能

- **任务管理**：创建 / 编辑 / 删除（删除后 5 秒可撤销）、三态（待办 / 进行中 / 已完成）
- **子待办**：父任务可挂轻量子任务（标题 / 完成 / 截止时间），子待办不出现在主列表；卡片右侧「箭头 + 环形进度」，展开首屏 3 条、「还有 N 条」每次再加载 3 条，按截止时间排序、已完成沉底；父任务完成会连带完成子任务，删除父任务会连带删除（可撤销）
- **按日期分组**：逾期 / 今天 / 以后 / 无日期 / 已完成，每组带数量
- **分类**：单个分类 + 颜色，可增删改；卡片左侧色点、顶部按分类筛选
- **搜索与筛选**：标题 + 备注模糊搜索，一键隐藏已完成
- **提醒**：每个任务可设「截止前 N 分钟」提醒；每日固定时间推送汇总；过期标红 + 托盘数字角标
- **开机自启动**：设置弹窗里的「启动 → 开机自启动」或托盘右键菜单都能开关，两处状态同步；开启后登录 Windows 时静默启动到托盘（不弹窗口）
- **贴边隐藏**：鼠标移开 0.8 秒收成 6×40 小把手，贴在右边缘上部 1/4 处；收起时置顶且不占任务栏按钮，光标移上去自动展开
- **拖拽排序**：手动顺序持久化
- **主题**：跟随系统浅色 / 深色
- **托盘常驻**：左键唤起、右键菜单（显示窗口 / 新建任务 / 开机自启动 / 退出）；关窗只是收进托盘
- **本地存储**：单文件 JSON，临时文件 + 原子替换写入；目录不可写时自动回退 `%APPDATA%\TodoList\`

快捷键：`Ctrl+N` 新建、`Ctrl+F` 搜索、`Esc` 关闭弹窗。

## 使用

- 系统要求：Windows 11 或 Windows 10 21H2 及以上（系统自带 WebView2 运行时）。
- 从仓库的 Releases 页面下载发布包，解压后双击 `TodoList.exe`。`WebView2Loader.dll` 必须和 exe 放在同一目录。
- 首次运行会在 exe 旁边生成 `TodoList.data.json`（任务数据）和 `TodoList.WebView2/`（浏览器缓存，可删）。
  数据目录不可写时会自动回退到 `%APPDATA%\TodoList\`。

## 从源码构建

前置：Node 18+、Rust 工具链、MinGW-w64（GNU 目标）。

```powershell
cd todo-app
npm install
npm run build

cd src-tauri
cargo build --release --target x86_64-pc-windows-gnu --features custom-protocol
```

- 必须带 `--features custom-protocol`，否则 exe 会去连开发服务器（localhost:5173）。
- MinGW 链接器不支持带空格的路径，请放在无空格目录构建（或用目录联接 / `subst` 绕开）。
- `src-tauri/build.rs` 已监听 `../dist`，改前端后重新 `cargo build` 会把新资源内嵌进 exe。

产物在 `todo-app/src-tauri/target/x86_64-pc-windows-gnu/release/`：
`todolist.exe` 与同目录的 `WebView2Loader.dll`。

## 目录结构

```
.
├─ todo-app/                 # 应用工程
│  ├─ src/                   # 前端（Vue 3 + TypeScript）
│  │  ├─ App.vue / store.ts  # 主界面 / 全局状态与业务操作
│  │  ├─ api.ts / time.ts    # 后端命令封装 / 时间工具
│  │  ├─ types.ts / styles.css
│  │  └─ components/         # 卡片、子待办行、进度环、弹窗、设置、Toast、图标
│  └─ src-tauri/             # 后端（Rust）
│     ├─ src/main.rs         # 命令注册、建窗口、几何持久化、关窗进托盘
│     ├─ src/tray.rs         # 托盘菜单、左键唤起、点阵数字角标
│     ├─ src/reminder.rs     # 20s 轮询：提前量提醒 + 每日汇总 + 角标刷新
│     ├─ src/autostart.rs    # 开机自启动（当前用户注册表 Run 项）
│     ├─ src/persist.rs / model.rs / state.rs / taskbar.rs
│     ├─ tauri.conf.json     # Tauri 配置
│     └─ Cargo.toml          # 应用清单（含版本号）
├─ tools/                    # 图标生成、静态预览服务器、演示数据
├─ preview/                  # 截图
├─ 使用说明.txt              # 发布包内附的使用说明
├─ CHANGELOG.md              # 更新记录
└─ RELEASING.md              # 发布流程规范
```

## 已知限制

- 依赖系统 WebView2 运行时（Win11 / Win10 21H2+ 自带）。
- 子待办只支持一级（子待办不能再建子待办）；未做重复任务、云同步——当前是纯本地单机。
- 分组由截止日期推导，拖拽任务到别的日期组后仍会回到它所属的组。

更新记录见 [CHANGELOG.md](CHANGELOG.md)，发布流程见 [RELEASING.md](RELEASING.md)。
