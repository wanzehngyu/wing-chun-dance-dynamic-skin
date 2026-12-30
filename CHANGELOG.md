# 更新日志

## 0.6.0 — 2026-12-30

- **Windows 桌面端支持**：新增 `plugin/native/win32/`（WASAPI loopback helper `wcds-audio.exe` 预编译随包分发），DeepSeek Harness 在 Windows 10/11 上开箱即用，开机自检与权限诊断同 macOS；不需要安装 .NET 运行库或编译工具链。macOS 端原有 Core Audio 采集与 OpenCode 适配保持独立，不受影响。
- **频谱 UI 改版**：改为彩色点阵 LED 频谱——金→橙红→玫红→亮紫→蓝紫→青→青绿渐变，柱状图上方加入山峰状点阵折线，并加入上升/掉落的小方块粒子；频谱峰值压到屏高 28%（上限 300px）。
- **修复**：
  - 舞蹈片段切换改为预载后直接切换，消除叠化重影与闪烁；
  - 音乐暂停/停止时同时隐藏卡片舞层与程序化骨骼小人，频谱回落到底部；
  - 客户端增加单实例保护，宿主热重载/重复注入时先停掉旧实例并清理残留 canvas/video，避免新旧频谱与舞层叠在一起。
- **插件市场索引**：`market/index.json` 更新至 0.6.0，Windows 与 macOS 用户可直接从自定义插件索引安装最新版。


## 0.5.1 — 2026-12-29

- **OpenCode Desktop 适配**：新增独立 `opencode/` 适配层（OpenCode ≥ 2.6.7 Rune GUI 插件）：`node opencode/setup.mjs` 一键安装，复用同一套音频宿主、41 段舞蹈素材与频谱/双人舞渲染；透明无边框点击穿透的原生 HUD 窗口（`opencode/native/hud-window`，WKWebView）叠加在 OpenCode 主窗口上方，白底素材用 canvas 逐帧去白底；仅 OpenCode 前台时显示并自动跟随窗口，切到其他应用自动隐藏；`Settings → Wing Chun Dance` 提供舞种/音源/透明度/灵敏度/状态诊断，`⌘⌥⇧D` 开关。端口 7910–7919、数据目录 `~/.config/opencode/wcds-dance`，与 dsh 的 `plugin/`、`~/.dsh`、7891–7900 完全隔离，不影响 DSH 功能。
- **静态 HUD 路由**：`plugin/lib/index.js` 新增 `WCDS_HUD_DIR` 白名单静态路由（`/hud.html`、`/client.js`、`/hud-boot.js`），仅在 OpenCode 适配运行时设置；`plugin/lib/client.js` 支持 `window.__WCDS_PORT_START__/END__` 与 `window.__WCDS_HUD__`（跳过引导、只挂视觉层），dsh 默认行为不变。
- **仓库清理**：`.gitignore` 补充本地开发素材（根目录参考视频），不随 clone/push/pull 同步；历史提交中既有的文件仍留在 git 历史，不影响本地使用。

## 0.5.0 — 2026-12-29

首个面向分发的初版。

- **开箱即用**：随包分发预编译通用二进制 helper（arm64 + x86_64，无需 Xcode Command Line Tools），安装到 `~/.dsh/wcds-dance/bin/`，`--version` 自检 + 首帧 6 秒超时诊断。
- **素材体积**：41 段内置舞蹈视频统一压到 960×540 / H.264 CRF 28，插件体积从 ~110MB 降到 ~33–45MB；启动不预加载全部舞段。
- **本机桥**：端口 7891–7900 自动顺延与自动发现；随机 token 校验（防其它网页调 `/status` `/stream` `/ctl` 及素材管理接口）；新增 `/status?brief=1` 轻量轮询。
- **引导与诊断**：首次启动 3 步引导（权限 / 放歌测试 / 音源选择）；设置面板显示原生采集状态、组件来源、当前音源与活跃度；失败原因在界面常驻提示；新增音源灵敏度 0.5–2.0。
- **可视化管理**：设置面板可导入本地舞蹈视频（自动切动作单元）、绑定歌曲（整首歌 / 仅这段音乐）、移除自定义舞段，无需敲命令行（需要本机有 ffmpeg）。
- **数据与兼容**：`prefs.json` / `dance.json` 增加 `schemaVersion: 1` 原地迁移，不覆盖用户自定义；`engines.dsh >= 0.4.0-rc.1`；macOS 14.2+（Apple Silicon / Intel）。
- **分发材料**：MIT `LICENSE`、`NOTICE.md` 素材来源与 IP 说明、插件图标、效果图、`market/index.json` 插件市场索引；GitHub Actions macOS CI 与单元测试（`cd plugin && npm test`）。

## 0.4.0 及以前

- 实时频谱 + 低透明度双人卡通舞蹈层；系统输出 / 麦克风（手机外放）原生采集与自动切源；音乐启停联动。
- 41 段 AI 生成动作素材：街舞 10、芭蕾 10、K-pop 11、Voguing 9、天下第一好 1；动作单元切分、姿态衔接、拍点对齐、A/B 双缓冲防闪烁。
- 舞种模式（自动按 BPM 分档 + 手动锁定）、透明度和设置持久化；歌曲指纹绑定与片段对齐绑定。
