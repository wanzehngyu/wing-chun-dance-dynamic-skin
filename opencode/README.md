# OpenCode Desktop 适配（OpenCode ≥ 2.6.7 / Rune GUI 插件）

这是 **OpenCode Desktop 的独立适配层**，不修改 DeepSeek Harness（DSH）的入口、数据与端口，两个宿主可同时安装、互不干扰：

| | DeepSeek Harness | OpenCode Desktop |
|---|---|---|
| 入口 | `plugin/`（DSH 插件） | `opencode/`（OpenCode GUI 插件） |
| 数据目录 | `~/.dsh/wcds-dance` | `~/.config/opencode/wcds-dance` |
| 本机音频桥端口 | 7891–7900 | 7910–7919 |
| 操作入口 | 页面右下角控件 / `⚙ 设置` | 顶部菜单 **OpenCode → 设置 → 左侧栏 Wing Chun Dance**，快捷键 `⌘⌥⇧D` 开关 HUD |

## 效果

- 复用同一套 **64 段实时频谱 + 低透明度双人舞** 渲染（`plugin/lib/client.js`）和同一批 41 段内置舞蹈素材、6 种舞种模式（自动 / 街舞 / 芭蕾 / K-pop / Voguing / 天下第一好 Dancing Only）。
- **原生透明 HUD 窗口**：由 `opencode/native/hud-window`（Swift + WKWebView）创建无边框、置顶、**点击穿透**、不抢键盘焦点的窗口，覆盖在 OpenCode 主窗口上，不修改 OpenCode 的页面和主题。
- 白底舞蹈素材在页面内用 `#wcds-key` canvas 逐帧去白底（按像素把白色变为透明，强度跟随透明度设置）；频谱用正常 alpha 叠层，不挡字。
- 仅在 **OpenCode 位于前台** 时显示并自动跟随主窗口位置/大小，切到其他应用会自动隐藏。
- 支持音乐启停联动、切歌/舞种自动切换、系统输出（电脑/耳机）与麦克风（手机外放）自动/手动切源。

## 安装 / 更新

在仓库根目录执行一次（需要本机已有 Node；若缺少 `opencode/native/hud-window`，需有 Swift 工具链）：

```bash
node opencode/setup.mjs
```

脚本会：

1. 把 `plugin/` 的宿主、素材、预编译音频 helper、`opencode/runtime/` 和原生透明 HUD helper 复制到 `~/.config/opencode/wcds-dance/runtime/`；
2. 把仓库的 `opencode/` 目录登记进 `~/.config/opencode/opencode.json` 的 `plugins` 数组（并清理旧的测试路径）。

然后**完全退出并重新打开 OpenCode**（若旧进程残留，先 `killall -9 OpenCode` 并结束 `co.anomaly.opencode` 相关 helper 进程）。首次启用时 OpenCode 会弹出「启用插件 Wing Chun Dance Dynamic Skin?」，需要点一次**启用**（权限为 process / network 等）；首次采集音频还会弹系统「录制系统音频 / 麦克风」授权，授权对象是 OpenCode。之后若改了 `plugin/` 或 `opencode/` 代码，重新执行 `node opencode/setup.mjs` 并重启 OpenCode。

> 依赖 OpenCode Desktop 2.6+ 的 Rune GUI 插件 API（contract 1.22：`AddSettingsPage` / `AddCommand` / `Process` 等）。透明 HUD 不使用 `Embeds` 窗口，因为 OpenCode 2.6.7 的 embed WebView 不支持透明背景（会变成不透明白块）。

## 使用

- 打开 OpenCode，透明频谱和双人舞会自动出现在主窗口上；因为它不抢焦点，可以正常在下面打字和点击。
- 首次若 HUD 没有出现：确认已点过插件启用弹窗，并查看 `~/.config/opencode/wcds-dance/host.log` / OpenCode 日志。
- **设置入口（与 DSH 不同，重点）**：OpenCode 的 HUD 是点击穿透层，画面上没有按钮。请点 macOS 顶部菜单栏 **OpenCode → 设置**，在设置窗口左侧栏拉到最下面点 **Wing Chun Dance**（位于「浏览器」下面、「实验」上面）：
  - 动态皮肤 HUD 显示 / 隐藏；
  - 舞种模式（自动 / 街舞 / 芭蕾 / K-pop / Voguing / 天下第一好 Dancing Only）；
  - 音源（自动 / 系统输出 / 麦克风）；
  - 舞蹈透明度 0.05–0.30（会重建 HUD 窗口使其立即生效）；
  - 音源灵敏度 0.5–2.0；
  - 状态诊断、刷新状态、重载 HUD。
- 快捷键 `⌘⌥⇧D`：开关动态皮肤（`⌘⌥D` 与 macOS 显示 Dock 冲突，因此加了 Shift）。
- 音频采集日志：`~/.config/opencode/wcds-dance/host.log`。

## 文件

| 文件 | 作用 |
|---|---|
| `plugin.toml` | OpenCode GUI 插件清单（id `wingchun-dance-skin`，contract 1.22） |
| `init.js` | OpenCode 插件主逻辑：启动宿主、探测端口、启动原生透明 HUD helper、注册设置页/命令 |
| `native/hud-window.swift` / `hud-window` | 原生透明点击穿透置顶 HUD 窗口（WKWebView），仅 OpenCode 前台时显示并跟随主窗口 |
| `hud/hud.html` | HUD 页面：透明底、canvas 逐帧去白底、隐藏原 DSH 控件，只加载视觉层 |
| `hud/hud-boot.js` | 假 `__ModuleLoader__`/React，调用原 `client.js` 的视觉挂载逻辑 |
| `runtime/runner.mjs` | 以假 ctx 启动原 `plugin/lib/index.js` 的 `apply(ctx)` |
| `runtime/start.sh` | 查找系统 Node 并启动宿主 |
| `setup.mjs` | 复制运行时到 `~/.config/opencode/wcds-dance/runtime` 并登记插件路径 |

## 已知限制

- 只适配 macOS（OpenCode Desktop 2.6.7 实测）；透明窗口 helper 为 macOS 原生（arm64）。
- 窗口以 0.45s 间隔轮询跟随 OpenCode 主窗口，快速拖动时可能有轻微延迟；OpenCode 最小化或切到别的应用时 HUD 自动隐藏。
- 更改透明度会重建一次 HUD 窗口（约 1–2 秒重新加载），不是实时渐变。
- 未实现 OpenCode 内 HUD 控件交互（鼠标穿透），所有设置都在顶部菜单 **OpenCode → 设置 → 左侧栏 Wing Chun Dance** 或快捷键完成。
