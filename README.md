# Wing Chun Dance Dynamic Skin

给 DeepSeek Harness（dsh）做的音频响应皮肤插件：电脑在放的音乐（系统输出 / 麦克风收到的外放）实时驱动界面里的频谱层；进阶玩法是识别到指定曲目（如《咏春 DJ 版》）时，淡入一段本地跳舞视频。

- 宿主：DeepSeek Harness（Web UI 客户端 UI 插件，`platform: 'web'`，注册 `shell.overlay` 槽位）
- npm 包名：`wing-chun-dance-dynamic-skin`
- 展示名：Wing Chun Dance Dynamic Skin

## 目录

```
wing-chun-dance-dynamic-skin/
├─ README.md              本文件
├─ .gitignore             忽略只读上游 deepseek-harness/
├─ plugin/                我们的 dsh 插件包（手写 bundle，无构建步骤）
│  ├─ package.json        name/exports + dsh.client / dsh.bundle 声明
│  ├─ cordis.patch.yml    bundle patch：insert 一行插件树条目
│  ├─ README.md           安装、结构、已知限制
│  ├─ lib/
│  │  ├─ index.js          宿主（Node）：编译/拉起原生 helper + 127.0.0.1:7891 音频桥（SSE）
│  │  └─ client.js         浏览器半边：canvas 频谱层 + shell.overlay 控件（原生优先，getDisplayMedia 回退）
│  └─ native/macos/
│     ├─ wcds-audio.swift   原生采集 helper：Core Audio process tap（系统输出）+ AVAudioEngine（麦克风）
│     ├─ README.md          helper 协议 / 权限 / 手动测试
│     └─ bin/               编译产物（不进 git，dsh 启动时自动 swiftc 编译）
└─ deepseek-harness/      dsh 上游源码浅克隆（只读参考，本地保留、不进仓库）
```

## 进度

- [x] 2026-12-27：建项目目录，移入 dsh 源码浅克隆（87MB，commit a27af8b）
- [x] 2026-12-27：Stage 1 插件骨架 —— `shell.overlay` 注册按钮 + body 级全屏 canvas，假数据 64 段频谱
- [x] 2026-12-27：Stage 2 纯前端版 —— `getDisplayMedia` 抓系统音频 → `AnalyserNode` → 64 对数频段
- [x] 2026-12-27：装进 dsh web profile，`dsh web` 启动后在无头 Chrome 里确认 canvas / 按钮已挂载（见 `docs/stage1-screenshot.png`）
- [x] 2026-12-27：Stage 2 原生版（macOS）—— `plugin/native/macos/wcds-audio.swift`（Core Audio process tap 抓系统输出 + AVAudioEngine 抓麦克风）→ 宿主 SSE 桥 `127.0.0.1:7891` → 客户端 canvas；免 Chrome 共享弹窗，网页端/桌面端通用（见 `docs/stage2-screenshot.png`）
- [ ] Stage 2 原生版（Windows）—— WASAPI loopback helper
- [ ] Stage 3 —— 本地音频指纹 + cue 规则（《咏春 DJ 版》→ 本地跳舞视频）

![Stage 1 截图](docs/stage1-screenshot.png)

> 截图 1：dsh Web UI 首次启动时，底部是假数据频谱，右下角是两个控件按钮（无头 Chrome）。

![Stage 2 原生频谱截图](docs/stage2-screenshot.png)

> 截图 2：原生采集（Core Audio process tap）实时驱动频谱——播放一个 110Hz + 440Hz 的测试音，低频段和中频段同时亮起；右下角按钮显示 `🎚 音源：自动 · 🔊`。

## 安装（本地）

```bash
dsh plugin --profile web add ./plugin
dsh web
```

### 原生采集怎么跑起来的

1. `dsh` 启动 → 加载宿主插件 `plugin/lib/index.js`：
   - 若 `plugin/native/macos/bin/wcds-audio` 不存在或比 `.swift` 源码旧 → 用 `/usr/bin/swiftc -O` 自动编译（需要 Xcode Command Line Tools）；
   - `spawn` helper（带 `--watch-pid <dsh 的 pid>`），解析它 stdout 的 JSON 行；
   - 起 HTTP 服务 `127.0.0.1:7891`：`/stream`（SSE 推帧）、`/status`、`/ctl?source=auto|system|mic`。
2. 浏览器/桌面端页面加载客户端插件 `plugin/lib/client.js` → `new EventSource("http://127.0.0.1:7891/stream")` → 收到帧就画；连不上就退回 `getDisplayMedia`、再不行是演示频谱。
3. 权限（首次）：macOS 会弹“录制系统音频 / 麦克风”，授权对象是启动 dsh 的那个 App（终端 / 桌面端 App）。拒绝的话对应音源只有 0，可在 系统设置→隐私与安全性 里补授权。

> 桌面端（Electron）：同一套 Web UI + 同一套插件，把插件加到 desktop profile 即可（`dsh plugin --profile desktop add <path>`）；原生 helper 由桌面端宿主进程拉起，免屏幕共享弹窗的体验同样成立（首次同样要过 TCC 授权）。

GitHub: <https://github.com/wanzehngyu/wing-chun-dance-dynamic-skin>