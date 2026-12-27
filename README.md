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
│  │  ├─ index.js          宿主（Node）：编译/拉起原生 helper + 127.0.0.1:7891 音频桥（SSE）+ cue 匹配 + 节拍广播
│  │  ├─ fp.js             音频指纹的共享算法（64 段对数频段 → 15fps×32 维单位向量 → 滑动余弦匹配）
│  │  ├─ tempo.js          实时节拍估计（ONSet → BPM 搜索 + 倍频消歧 + 拍点相位 nextBeatInMs）
│  │  └─ client.js         浏览器半边：canvas 频谱层 + shell.overlay 控件 + cue 视频淡入层 + 随歌跳舞层
│  ├─ tools/
│  │  ├─ wcds-cue.mjs      命令行：给一首歌建指纹 + 登记「歌 → 视频」cue（依赖 ffmpeg 解码）
│  │  └─ wcds-dance.mjs    命令行：登记「通用舞段（自带 BPM）」，自动从视频音轨估 BPM 或手动 --bpm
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
- [x] 2026-12-27：桌面端（Electron，DeepSeek Harness 0.4.0-rc.1）实测通过：装进 `~/.dsh/profiles/desktop`、免共享弹窗、系统输出与麦克风两路都能驱动频谱；修了一个跨源白名单问题（桌面端页面 scheme 是 `dsh-app://app`，之前被 403 挡掉）。见 `docs/stage2-desktop-screenshot.png`
- [x] 2026-12-27：Stage 3 cue —— 本地音频指纹（`lib/fp.js`）+ 滑动余弦匹配（宿主每 1s 匹配一次，连续 2 次 ≥ 阈值命中）+ SSE `event: cue` → 客户端淡入全屏 `<video>`（在 UI 之下、频谱之上）；`plugin/tools/wcds-cue.mjs` 建指纹/登记 cue；`/video/<id>` 支持 Range 流式播放。用合成测试歌 + ffmpeg 测试视频在桌面端端到端验证通过（见 `docs/stage3-screenshot.png`）
- [x] 2026-12-27：Stage 4 随歌换节奏的跳舞层 —— `lib/tempo.js` 实时估 BPM + 拍点相位（SSE `event: tempo`）；`tools/wcds-dance.mjs` 登记「自带 BPM 的通用舞段」（`~/.dsh/wcds-dance/dance.json`，`/dance/<id>` 流式播放）；客户端 `#wcds-dance` 以低透明度淡在频谱柱后面的背景里，按实时 BPM 选段 + `playbackRate` 调速 + 拍点相位对齐；停歌淡出、命中专属 cue 时让位。合成歌 92→148 BPM 切歌端到端验证通过（见 `docs/stage4-screenshot.png`）
- [ ] Stage 2 原生版（Windows）—— WASAPI loopback helper（本机是 Apple Silicon Mac mini，没法本地测；等有 Windows 机器再写/验）

![Stage 1 截图](docs/stage1-screenshot.png)

> 截图 1：dsh Web UI 首次启动时，底部是假数据频谱，右下角是两个控件按钮（无头 Chrome）。

![Stage 2 原生频谱截图](docs/stage2-screenshot.png)

> 截图 2（网页版）：原生采集（Core Audio process tap）实时驱动频谱——播放一个 110Hz + 440Hz 的测试音，低频段和中频段同时亮起；右下角按钮显示 `🎚 音源：自动 · 🔊`。

![Stage 2 桌面端截图](docs/stage2-desktop-screenshot.png)

> 截图 3（桌面端 Electron）：同一个插件装进 `~/.dsh/profiles/desktop`，同样不需要屏幕共享弹窗，右下角按钮也是 `🎚 音源：自动 · 🔊`。

![Stage 3 cue 截图](docs/stage3-screenshot.png)

> 截图 4（Stage 3 cue，桌面端）：播放测试歌命中指纹后，全屏测试视频（testsrc2 彩条）作为壁纸层淡入，UI 面板变透明透出视频；歌停后 4s 内自动淡出并暂停（实测 opacity 1→0、paused=true）。

![Stage 4 跳舞层截图](docs/stage4-screenshot.png)

> 截图 5（Stage 4 跳舞层，桌面端）：播 92 BPM 测试歌时，测试舞段以低透明度（≈0.26–0.32，随拍点轻微脉动）淡在背景里、频谱柱画在它上面（`#wcds-dance` 在 canvas 之前）；切到 148 BPM 歌后自动提速到 1.23×，停歌后淡出并暂停。

## Stage 3：歌 → 跳舞视频 cue

把「放某首歌 → 淡入一段视频」做成了本地指纹匹配，不依赖联网/听歌识曲服务。

```bash
# 给一首歌建指纹 + 登记 cue（需要 ffmpeg 解码；ffmpeg 也可以 brew install ffmpeg）
node plugin/tools/wcds-cue.mjs build \
  --audio "/path/咏春DJ版.mp3" \
  --video "/path/跳舞视频.mp4" \
  --id yongchun-dj --title "咏春 DJ 版"

node plugin/tools/wcds-cue.mjs list        # 看已登记的 cue
node plugin/tools/wcds-cue.mjs remove --id yongchun-dj
```

- cue 数据默认放在 `~/.dsh/wcds-cues/`（`cues.json` 清单 + `<id>.fp.json` 指纹）；可用 `--dir` 或环境变量 `WCDS_CUES_DIR` 覆盖。
- 宿主启动时读清单；改完清单可以 `curl "http://127.0.0.1:7891/ctl?reload=1"` 热重载，不用重启 App。
- 匹配参数（`lib/index.js` 顶部）：live 特征 15fps（30fps 帧每 2 帧取 1），窗口 3s（45 帧），每 1s 匹配一次，连续 2 次 `score ≥ threshold`（默认 0.72）算命中；命中后播放视频（muted + loop，`object-fit: cover`，z-index 0 在 UI 之下），连续 4 次掉到 `threshold-0.12` 以下或静音 ≥4s 就淡出暂停。离屏后 12s 冷却防抖。
- 调试：`curl "http://127.0.0.1:7891/ctl?cue=<id>"` 手动触发、`?cue=stop` 停止；`/status` 里能看到 `cues / cueActive / cueScores`。
- 本仓库不附带真实歌曲/视频；本机 `~/.dsh/wcds-cues/` 里放了一套**合成测试用**的 `test-song.wav`（24s 合成旋律）+ `test-dance.mp4`（ffmpeg testsrc2 彩条）+ `test-dance.fp.json`，用 `afplay ~/.dsh/wcds-cues/test-song.wav` 就能复现截图 4。
- 校准数据（合成测试）：同一首歌任意 2–3s 窗口 score=1.000；另一首结构相似的合成歌最高 0.60–0.64，默认阈值 0.72 留了余量。真实歌曲经扬声器/麦克风拾音会掉一些分，需要按需调 `threshold`。

## Stage 4：随歌换节奏的跳舞层（任意歌曲都能跟着跳）

和 Stage 3 不同：cue 是「某首歌 → 专属视频」（精确指纹）；Stage 4 是「**任何**在放的歌 → 一批通用舞段里挑最合拍的，并跟着歌的拍速变快/变慢」（实时估 BPM，不需要预知曲目）。

```bash
# 登记一段舞：--bpm auto 会用视频自带音轨离线估 BPM；视频没音轨就手动给 --bpm <数字>
node plugin/tools/wcds-dance.mjs add --video "/path/跳舞视频.mp4" --id dance-a --title "某段舞" --bpm auto
node plugin/tools/wcds-dance.mjs list
node plugin/tools/wcds-dance.mjs remove --id dance-a
curl "http://127.0.0.1:7891/ctl?reload=1"    # 热重载（不用重启 App）
```

- 工作流：宿主对 30Hz 帧喂 `tempo.js`（低频加权谱通量 onset → 60Hz 重采样 → 60..180 BPM 梳状搜索 + 倍频消歧（一半速度能量 ≥50% 时折回，慢歌不会被当倍速）→ 最近 3.5s 拍点网格扫描求相位），每 0.5s 通过 SSE 发一条 `event: tempo` `{bpm, conf, active, energy, nextBeatInMs, at}`，`/status` 里也有 `tempo` 与 `dances`。
- 客户端 `#wcds-dance`：`<video muted loop playsinline>` 插在 canvas 之前（所以频谱柱在它上面、UI 又在频谱之上），默认 `opacity 0.32`（每条舞段可配 `opacity`），叠一个随拍点衰减的轻微脉动；没声/置信度 <0.45/关频谱/命中专属 cue 时淡出；窗口在后台 rAF 被暂停时用定时器兜底淡出并暂停。
- 匹配规则：`rate = clamp(liveBpm / clipBpm, 0.7, 1.45)`，挑 `|ln(clip.bpm*rate / liveBpm)|` 最小的舞段；同段内 BPM 变化 >1.5% 就改 `playbackRate`；新起播/调速时把视频跳到拍点相位对齐的位置（`nextBeatInMs`），运行中偏差 >0.22 拍且冷却 3s 才微调（≤半拍）。想有「慢版/快版」的差别就 `add` 多段不同 bpm 的舞。
- 校准（合成鼓点歌 80–165 BPM，离线）：BPM 估计误差 ≤1.5%，conf 0.76–0.95，拍点相位误差中位数 12–80 ms；100→150 BPM 切歌 ~3s 跟上。桌面端实测：92 BPM 歌 → 舞段 `rate 0.79`；切 148 BPM → `rate 1.23`；停歌 → 淡出暂停。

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

### 桌面端（Electron，DeepSeek Harness 0.4.0-rc.1）

安装包：`https://download.deepseek.com/desktop/dsh-latest-macos-arm64.dmg`（约 274MB）→ 拖进 `/Applications`。

```bash
# 1) 先打开一次桌面端 App（它会初始化 ~/.dsh/profiles/desktop），然后完全退出
# 2) 用桌面端自带的内置 CLI 装插件（用的是 App 里那份 Electron Node，不是 npm 的 dsh）
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH_CLI" plugin --profile desktop add /Users/wanzhengyu/myclawd_app/wing-chun-dance-dynamic-skin/plugin
# 3) 重新打开桌面端 App
```

- 桌面端页面来自自定义 scheme `dsh-app://app`，宿主音频桥的跨源白名单已经放行（`originAllowed()` 里的 `dsh-app://`）。
- 桌面端会自己起宿主进程（Electron main），helper 由它 `spawn`；TCC 弹窗归属 “DeepSeek Harness”（首次会弹“访问麦克风”；系统音频 tap 能直接用，Info.plist 里已有 `NSAudioCaptureUsageDescription`）。
- 端口冲突提醒：`127.0.0.1:7891` 只能被一个桥占用。dsh web 和桌面端**不要同时开**（后开的那个会自动换到 7892…，但客户端写死 7891，会连到先开的那个）。

GitHub: <https://github.com/wanzehngyu/wing-chun-dance-dynamic-skin>