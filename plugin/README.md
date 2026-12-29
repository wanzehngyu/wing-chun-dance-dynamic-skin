# wing-chun-dance-dynamic-skin（dsh 插件）

DeepSeek Harness 的音频响应动态皮肤：界面底层 64 段实时频谱 + 低透明度双人卡通舞蹈背景，按音乐节奏自动选舞种，支持系统输出与麦克风（手机外放）两种音源。

手写 bundle，无构建步骤（`lib/client.js` 按 `window.__ModuleLoader__.load({id, factory})` 格式）。

## 安装

```bash
# 桌面端（推荐）
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH_CLI" plugin --profile desktop add "$(pwd)/plugin"

# web
dsh plugin --profile web add "$(pwd)/plugin"
```

详见仓库根目录 `README.md`。

## 结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主（Node）：准备并拉起原生采集 helper（优先随包预编译通用二进制，装到 `~/.dsh/wcds-dance/bin/`，无需 Xcode CLT；开发时才用 swiftc 兜底）；启动本机 HTTP/SSE 桥 `127.0.0.1:7891`（`/stream` `/status` `/ctl` `/video/<id>`）；音乐启停门控、节拍估计、歌曲指纹匹配、舞种与舞段调度 |
| `lib/client.js` | 客户端：连接本机桥（失败回退 `getDisplayMedia`）；画 64 段频谱；双缓冲 `<video>` 舞蹈层；动作单元编排与拍点对齐；右下角控件与设置面板 |
| `lib/fp.js` | 歌曲指纹：64 段对数频段 → 15fps × 32 维单位向量 → 滑动余弦匹配 |
| `lib/tempo.js` | 实时节拍：谱通量 onset → 60Hz 重采样 → 60–180 BPM 梳状搜索 + 倍频消歧 + 相位网格 |
| `lib/moves.json` | 程序化 2D 骨骼舞动作库（街舞/芭蕾各 14 段，兜底用） |
| `assets/dance/` | 内置 41 段舞蹈视频 + `manifest.json`（41 段 / 191 个动作单元，含起止时间、能量、首尾姿态向量） |
| `native/macos/` | Swift 原生采集 helper 源码 + `prebuilt/wcds-audio` 预编译通用二进制（arm64 + x86_64，ad-hoc 签名） |
| `tools/wcds-dance.mjs` | 命令行：`add / analyze / bind / unbind / default / list / remove` |
| `tools/wcds-cue.mjs` | 命令行：整屏视频 cue（`build / list / remove`），旧功能保留 |
| `cordis.patch.yml` / `package.json` | dsh bundle 声明与插件元数据 |

## 控件与接口

- `🎵 频谱`：开/关频谱层。
- `🎚 音源`：自动 / 系统输出 / 麦克风 循环切换（`GET /ctl?source=auto|system|mic`）。
- `🕺 舞蹈`：开/关舞蹈层。
- `⚙ 设置`：舞蹈透明度 0.05–0.30（存 localStorage）；舞种模式：自动 / 街舞 / 芭蕾 / K-pop / Voguing / 天下第一好（`GET /ctl?style=...`，宿主存 `~/.dsh/wcds-dance/prefs.json`）。
- 其他调试接口：`/ctl?reload=1` 重载清单；`/ctl?cue=<id>|stop` 手动触发/停止整屏 cue；`/status` 查看音频门控、节拍、当前舞段与舞种。
- 端口固定 `127.0.0.1:7891`，桌面端与 web 不要同时开。

## 内置舞种

- 街舞 `hiphop` 10 段 / 51 单元，芭蕾 `ballet` 10 段 / 51 单元：自动模式按 BPM 中位数分档（≥120 街舞、≤100 芭蕾）。
- K-pop `kpop` 11 段 / 42 单元，Voguing `vogue` 9 段 / 36 单元，天下第一好 `yongchun` 1 段 / 11 单元：手动选择时启用。
- 用户可在 `~/.dsh/wcds-dance/dance.json` 登记自定义素材/绑歌，同 id 优先于内置库。

## 依赖与限制

- macOS 14.2+；随包自带预编译 helper（无需 Xcode Command Line Tools），首次启动装到 `~/.dsh/wcds-dance/bin/wcds-audio` 并自检；安装/启动/权限失败会在 UI 红色提示。仅当源码比预编译新且本机有 `swiftc` 时才现场编译。原生不可用时回退浏览器 `getDisplayMedia`。
- 权限归启动它的 App（DeepSeek Harness 或终端）：需授权「录制系统音频 / 麦克风」。
- 隐藏/最小化窗口时客户端用 150ms 后台定时器兜底；渲染帧率受系统节流。
- 插件目录约 110MB（内置视频素材占绝大部分）。