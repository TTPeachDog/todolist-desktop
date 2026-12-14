# TodoList · 桌面待办清单

一个贴屏幕右侧的 Windows 待办应用：卡片式任务列表、按日期自动分组、可收成一个小把手贴在边上。
绿色免安装，双击 exe 就能用，数据跟着文件夹走。

技术栈：**Tauri v2**（Rust 后端 + Vue 3 前端 + 系统 WebView2）。

## 截图

浅色 / 深色（380×720，右侧贴边面板）：

![浅色与深色](preview/04-apple-light-dark.png)

真实运行（含分组标题与居中标题栏）：

![真实运行](preview/07-apple-real-app.png)

新建任务弹窗：

![新建任务](preview/05-apple-dialog-light.png)

子待办：折叠态显示「箭头 + 环形进度」，展开后按截止时间列出（每屏 3 条）：

![子待办展开](preview/11-subtasks-expanded.png)

## 功能

- **任务管理**：创建 / 编辑 / 删除（删除后 5 秒可撤销）、三态（待办 / 进行中 / 已完成）
- **子待办**：父任务可挂轻量子任务（标题 / 完成 / 截止时间），不进主列表；卡片右侧「箭头 + 环形进度」，展开首屏 3 条、「还有 N 条」每次再加载 3 条，按截止时间排序、已完成沉底；父任务完成会连带完成子任务，删除父任务会连带删除（可撤销）
- **按日期分组**：逾期 / 今天 / 以后 / 无日期 / 已完成，每组带数量
- **分类**：单个分类 + 颜色，可增删改；卡片左侧色点、顶部按分类筛选
- **搜索与筛选**：标题 + 备注模糊搜索，一键隐藏已完成
- **提醒**：每个任务可设「截止前 N 分钟」提醒；每日固定时间推送汇总；过期标红 + 托盘数字角标
- **贴边隐藏**：鼠标移开 0.8 秒收成 6×40 小把手，贴在右边缘上部 1/4 处；收起时置顶且不占任务栏按钮，光标移上去自动展开
- **拖拽排序**：手动顺序持久化
- **主题**：跟随系统浅色 / 深色
- **托盘常驻**：左键唤起、右键菜单（显示窗口 / 新建任务 / 退出）；关窗只是收进托盘
- **本地存储**：单文件 JSON，临时文件 + 原子替换写入；目录不可写时自动回退 `%APPDATA%\TodoList\`

快捷键：`Ctrl+N` 新建、`Ctrl+F` 搜索、`Esc` 关闭弹窗。

## 直接运行

从 [Releases](https://github.com/TTPeachDog/todolist-desktop/releases/latest) 下载最新版（`TodoList-vX.Y.Z-win64.zip` 里已含 exe 与 dll），或直接用仓库里的 `release/TodoList.exe`。

需要 Windows 11 或 Windows 10 21H2+（系统自带 WebView2 运行时）。

> `WebView2Loader.dll` 必须和 exe 放在同一目录。首次运行会在旁边生成 `TodoList.data.json`（任务数据）和 `TodoList.WebView2/`（浏览器缓存，可删）。

## 从源码构建

前置：Node 18+、Rust 工具链、MinGW-w64（GNU 目标）或 MSVC（MSVC 目标）。

```powershell
cd todo-app
npm install
npm run build

cd src-tauri
cargo build --release --target x86_64-pc-windows-gnu --features custom-protocol
```

产物：`target/x86_64-pc-windows-gnu/release/todolist.exe`（连同 `WebView2Loader.dll` 一起拷出）。

### 三个坑

1. **必须带 `--features custom-protocol`**：否则 exe 会去连 `devUrl`（localhost:5173），启动后显示 `ERR_CONNECTION_REFUSED`。
2. **MinGW 链接器不支持带空格的路径**：工程路径含空格时会链接失败，请放在无空格目录构建（或用目录联接/`subst` 绕开）。
3. **前端改动要重新编译 Rust 侧**：`src-tauri/build.rs` 里已加 `cargo:rerun-if-changed=../dist`，改了前端后重新 `cargo build` 才会把新资源内嵌进去。

### 关于「单文件」

GNU 工具链无法静态链接 WebView2 官方提供的 MSVC 编译版 loader（缺 `__security_cookie`、`operator new/delete` 等 MSVC CRT 符号），
所以产物是「exe + 157KB `WebView2Loader.dll`」的绿色文件夹。若需要严格单文件，改用 MSVC 目标构建即可（约 8–10 MB）。

## 目录结构

```
.
├─ todo-app/                 # 应用工程
│  ├─ src/                   # 前端（Vue 3 + TypeScript）
│  │  ├─ App.vue             # 主界面：标题栏 / 搜索 / 分组列表 / 输入框 / 贴边逻辑
│  │  ├─ store.ts            # 全局状态与业务操作（增删改、排序、撤销、分类、分组）
│  │  ├─ api.ts              # 后端命令封装；无 Tauri 时降级 localStorage（浏览器预览）
│  │  ├─ time.ts             # 本地时间、逾期判断、友好时间文案
│  │  ├─ types.ts            # 数据结构
│  │  ├─ styles.css          # 设计令牌 + 深浅色 + 全部样式
│  │  └─ components/         # 卡片、子待办行、进度环、弹窗、设置、Toast、图标
│  └─ src-tauri/             # 后端（Rust）
│     ├─ src/main.rs         # 命令注册、建窗口、几何持久化、关窗进托盘、贴边收起/展开
│     ├─ src/reminder.rs     # 20s 轮询：提前量提醒 + 每日汇总 + 角标刷新
│     ├─ src/taskbar.rs      # 收起时隐藏任务栏按钮（WS_EX_TOOLWINDOW）
│     ├─ src/tray.rs         # 托盘菜单、左键唤起、点阵数字角标（0.25w 圆、>9 显示 9+）
│     ├─ src/persist.rs      # 路径选择（exe 旁 → AppData 回退）+ 写入
│     ├─ src/model.rs        # 数据模型与 JSON 兼容（含 parentId）
│     └─ src/state.rs        # 共享状态
├─ release/                  # 可直接运行的产物
├─ tools/                    # 图标生成、静态预览服务器、演示数据
└─ preview/                  # 截图
```

## 数据结构（`TodoList.data.json`）

```jsonc
{
  "version": 1,
  "tasks": [
    {
      "id": "t_xxx",
      "title": "整理季度复盘文档",
      "note": "把 Q4 数据补进模板",
      "status": "doing",                  // todo | doing | done
      "categoryId": "c1",
      "dueAt": "2026-12-14T18:30",        // 本地时间，无时区
      "remindBefore": 30,                 // 提前 30 分钟；0 = 准点
      "order": 0,                         // 越小越靠上
      "createdAt": "…",
      "updatedAt": "…",
      "remindedAt": "2026-12-14T18:30",   // 已提醒标记，防止重复弹
      "parentId": null                    // 顶级任务；子待办填父任务 id
    },
    {
      "id": "s_xxx",                      // 子待办：不出现在主列表
      "title": "导出 Q4 原始数据",
      "status": "done",
      "dueAt": "2026-12-14T09:00",
      "parentId": "t_xxx"
    }
  ],
  "categories": [{ "id": "c1", "name": "工作", "color": "#007aff" }],
  "settings": {
    "defaultRemindBefore": 10,
    "digestEnabled": true,
    "digestTime": "09:00",
    "hideCompleted": false,
    "autoHideEdge": true,
    "window": { "x": 1516, "y": 180, "w": 380, "h": 720 },
    "digestLast": "2026-12-14"
  }
}
```

## 已知限制

- 依赖系统 WebView2 运行时（Win11 / Win10 21H2+ 自带）。
- 子待办只支持一级（子待办不能再建子待办）；未做重复任务、云同步——当前是纯本地单机。
- 分组由截止日期推导，拖拽任务到别的日期组后仍会回到它所属的组。

## 版本与发布

发布页：<https://github.com/TTPeachDog/todolist-desktop/releases>

### v1.1.0（最新）

**新增子待办**

- 父任务可挂轻量子待办（标题 / 完成状态 / 截止时间），**子待办不出现在主列表**
- 父卡片右侧常显「箭头 + 环形进度」，悬停看 `1/5`，全部完成变绿；没有子任务时悬停出现「+」入口
- 展开首屏 3 条，下方「还有 N 条」每次再加载 3 条
- 排序：截止时间升序 → 无日期最后 → 已完成沉底
- 子项行内操作：勾选完成、双击改名、点击修改截止时间、删除（5 秒撤销）
- 两个创建入口：展开区内联输入（截止时间继承父任务）+ 编辑弹窗里的子任务区
- 父任务完成 → 子任务全部完成（单向，取消父不回滚）；删除父任务连带删子任务，撤销一并恢复
- 底部统计与托盘角标都包含子待办；提醒文案为「父任务名 · 子任务名」
- 搜索命中子待办时，显示父任务并自动展开、高亮命中项

**其他**

- 托盘角标缩小到 0.25w，超过 9 显示 `9+`
- Apple 风格界面：居中标题、按日期分组、系统蓝强调色、蓝色图标

### v1.0.0

首个版本：卡片列表、日期分组、贴边隐藏、提醒、托盘常驻、本地 JSON 存储。
