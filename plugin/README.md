# wing-chun-dance-dynamic-skin（dsh 插件）

DeepSeek Harness 的音频响应动态皮肤：界面底层 64 段实时频谱 + 低透明度双人卡通舞蹈背景，按音乐节奏自动选舞种，支持系统输出与麦克风（手机外放）两种音源。

手写 bundle，无构建步骤（`lib/client.js` 按 `window.__ModuleLoader__.load({id, factory})` 格式）。

## 安装

```bash
# 桌面端（推荐，macOS）
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH_CLI" plugin --profile desktop add "$(pwd)/plugin"

# 桌面端（Windows PowerShell）
# $DSH_CLI = "$env:LOCALAPPDATA\Programs\DeepSeek Harness\resources\runtime\cli\bin\dsh.cmd"
# & $DSH_CLI plugin --profile desktop add "$PWD\plugin"

# web
dsh plugin --profile web add "$(pwd)/plugin"
```

详见仓库根目录 `README.md`。

## 结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主（Node）：准备并拉起原生采集 helper（优先随包预编译通用二进制，装到 `~/.dsh/wcds-dance/bin/`，无需 Xcode CLT；开发时才用 swiftc 兜底）；启动本机 HTTP/SSE 桥（`127.0.0.1:7891` 起找空闲端口）：`/handshake` `/stream` `/status`（支持 `?brief=1`）`/ctl` `/video/<id>` `/dance/<id>` `/dance/import` `/dance/bind` `/dance/remove`；音乐启停门控、灵敏度、节拍估计、歌曲指纹匹配、舞种与舞段调度；数据文件 `prefs.json` / `dance.json` 带 `schemaVersion: 1` 迁移 |
| `lib/client.js` | 客户端：自动发现桥端口并通过 `/handshake` 拿本次 token（失败回退 `getDisplayMedia`）；首次 3 步引导；画 64 段频谱；双缓冲 `<video>` 舞蹈层；动作单元编排与拍点对齐；右下角控件、设置面板（透明度 / 舞种 / 灵敏度 / 舞段与绑歌管理 / 状态诊断 / 错误提示） |
| `lib/fp.js` | 歌曲指纹：64 段对数频段 → 15fps × 32 维单位向量 → 滑动余弦匹配 |
| `lib/tempo.js` | 实时节拍：谱通量 onset → 60Hz 重采样 → 60–180 BPM 梳状搜索 + 倍频消歧 + 相位网格 |
| `lib/moves.json` | 程序化 2D 骨骼舞动作库（街舞/芭蕾各 14 段，兜底用） |
| `assets/dance/` | 内置 41 段舞蹈视频（960×540 H.264，共 ~30MB）+ `manifest.json`（41 段 / 191 个动作单元，含起止时间、能量、首尾姿态向量） |
| `native/macos/` | Swift 原生采集 helper 源码 + `prebuilt/wcds-audio` 预编译通用二进制（arm64 + x86_64，ad-hoc 签名） |
| `native/win32/` | Windows 原生采集 helper：C#（WASAPI loopback / 麦克风）源码 + `prebuilt/wcds-audio.exe`（.NET Framework 4.8），另含 `build.ps1` 与说明 |
| `tools/wcds-dance.mjs` | 命令行：`add / analyze / bind / unbind / default / list / remove` |
| `tools/wcds-cue.mjs` | 命令行：整屏视频 cue（`build / list / remove`），旧功能保留 |
| `test/` | Node 内置 test runner 单元测试：指纹 / 节拍 / manifest 与 helper 完整性 |
| `cordis.patch.yml` / `package.json` | dsh bundle 声明与插件元数据 |

## 控件与接口

- `🎵 频谱`：开/关频谱层。
- `🎚 音源`：自动 / 系统输出 / 麦克风 循环切换（`GET /ctl?source=auto|system|mic`）。
- `🕺 舞蹈`：开/关舞蹈层。
- `⚙ 设置`：舞蹈透明度 0.05–0.30（存 localStorage）；舞种模式：自动 / 街舞 / 芭蕾 / K-pop / Voguing / 天下第一好（`GET /ctl?style=...`，宿主存 `~/.dsh/wcds-dance/prefs.json`）；音源灵敏度 0.5–2.0（`/ctl?sensitivity=`）；舞段管理（导入视频 / 绑定歌曲 / 移除自定义）；原生采集状态与诊断；首次引导重看。
- 其他调试接口：`/ctl?reload=1` 重载清单；`/ctl?cue=<id>|stop` 手动触发/停止整屏 cue；`/status` 查看音频门控、节拍、当前舞段与舞种（完整）；`/status?brief=1` 轻量轮询；`/handshake` 查端口与本次 token。
- 桥端口从 `127.0.0.1:7891` 起顺延（7891–7900），客户端自动发现；带 Origin 的 `/status /stream /ctl /dance/import /dance/bind /dance/remove` 需要 token（防本机其它网页调用），无 Origin 的本机 `curl` 不受限。桌面端与 web 现在可同时运行（各自占不同端口）。

## 内置舞种

- 街舞 `hiphop` 10 段 / 51 单元，芭蕾 `ballet` 10 段 / 51 单元：自动模式按 BPM 中位数分档（≥120 街舞、≤100 芭蕾）。
- K-pop `kpop` 11 段 / 42 单元，Voguing `vogue` 9 段 / 36 单元，天下第一好 `yongchun` 1 段 / 11 单元：手动选择时启用。
- 用户可在设置面板或通过 `tools/wcds-dance.mjs` 登记自定义素材/绑歌，写在 `~/.dsh/wcds-dance/dance.json`（同 id 优先于内置库；`schemaVersion: 1`）。

## 依赖与限制

- macOS 14.2+ / Windows 10/11（DeepSeek Harness 桌面端）；随包自带预编译 helper（macOS 无需 Xcode Command Line Tools，Windows 无需安装运行库），首次启动装到 `~/.dsh/wcds-dance/bin/wcds-audio`（Windows 为 `wcds-audio.exe`）并自检；安装/启动/权限失败会在 UI 红色提示。macOS 仅当源码比预编译新且本机有 `swiftc` 时才现场编译；Windows 使用随包 exe。原生不可用时回退浏览器 `getDisplayMedia`。
- 权限归启动它的 App（DeepSeek Harness 或终端）：macOS 需授权「录制系统音频 / 麦克风」；Windows 采集系统输出无需授权弹窗（麦克风受系统隐私设置管理）。
- 隐藏/最小化窗口时客户端用 150ms 后台定时器兜底；渲染帧率受系统节流。
- 插件目录约 33–45MB（内置视频素材已压到 960×540 / CRF 28，约 30MB）；启动不预加载全部视频，只在播放时按需请求当前舞段。