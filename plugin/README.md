# wing-chun-dance-dynamic-skin（dsh 插件）

给 DeepSeek Harness（dsh）的音频响应皮肤：Web UI 背后一层全屏 canvas 频谱，后续加"识别到某首歌就切跳舞视频"的 cue。

手写 bundle，**无构建步骤**（`lib/client.js` 直接按 `window.__ModuleLoader__.load({id, factory})` 格式写）。

## 安装（本地开发）

```bash
# 在 dsh 的 web profile 里加本地目录（会转发给 pnpm add）
dsh plugin --profile web add /Users/wanzhengyu/myclawd_app/wing-chun-dance-dynamic-skin/plugin
# 然后照常启动
dsh web
```

## 结构

| 文件 | 作用 |
|---|---|
| `lib/index.js` | 宿主（Node）入口：自动编译/拉起原生采集 helper，起 `127.0.0.1:7891` 本地音频桥（SSE `/stream`、`/status`、`/ctl?source=...`、`/ctl?reload=1`、`/ctl?cue=<id>|stop`、`/video/<id>`），并做 cue 指纹滑动匹配 |
| `lib/fp.js` | 音频指纹/匹配算法（与 Swift helper 同一套 64 段对数频段；15fps × 32 维去均值单位向量；`bestMatch` 滑动余弦） |
| `lib/tempo.js` | 实时节拍估计：低频加权谱通量 onset → 60Hz 重采样 → 60..180 BPM 梳状搜索 + 倍频消歧 + 拍点网格扫描相位（每 0.5s 输出 `{bpm, conf, active, energy, nextBeatInMs, at}`） |
| `lib/client.js` | 浏览器半边：优先连本机音频桥（原生采集），连不上再回退 `getDisplayMedia`，最后是演示频谱；`shell.overlay` 浮层控件 + body 级 canvas + cue 视频淡入层 `#wcds-video` + Stage 5/6 背景跳舞层 `#wcds-dance`（`event: dance` 换舞段视频、淡入淡出、定值透明度 0.15/0.16 无脉动、专属 cue 让位；动作单元编排：按歌曲 BPM 分 high/mid/low 档选能量单元、洗牌轮播、镜像、0.82–1.3× 变速；后台定时器兜底，`window.__WCDS__` 可调状态） |
| `tools/wcds-cue.mjs` | 命令行：`build / list / remove`，用 ffmpeg 解码歌曲 → 建指纹 → 登记到 `~/.dsh/wcds-cues/cues.json` |
| `tools/wcds-dance.mjs` | 命令行：`add` 登记舞步素材（默认自动 `analyze` 切出动作单元 units）/ `analyze` 单独分析视频 / `bind --song --dance` 歌曲指纹绑定舞段 / `unbind` / `default` 兜底 / `list` / `remove`（`~/.dsh/wcds-dance/dance.json` + `songs/*.fp.json`） |
| `native/macos/wcds-audio.swift` | 原生采集 helper：Core Audio process tap（系统输出）+ AVAudioEngine（麦克风），输出 64 段频谱 JSON 行 |
| `native/macos/README.md` | helper 的协议、权限说明、手动测试方法 |
| `cordis.patch.yml` | bundle 的 patch 层：一行 `insert` 把 `wingchun-dance-skin` 加进插件树 |
| `package.json` | `dsh.client` / `dsh.bundle` 声明 |

## 音源与界面

- 右下角按钮：
  - `🎵 频谱：开/关` —— 关掉整个频谱层；
  - `🎚 音源：自动/系统输出/麦克风` —— 点击循环切换，走 `GET /ctl?source=...`；连接正常时后面带 `🔊`（系统输出）或 `🎤`（麦克风）；
  - 原生采集不可用时才会出现 `🎧 接入系统音频（共享）` 回退按钮（Chrome 屏幕共享弹窗，需勾“分享系统音频”）；
  - `🕺 舞蹈：开/关` —— 关掉程序化骨骼舞层（Stage 8）；
  - `⚙ 设置` —— 展开设置面板：**舞蹈透明度**滑杆（0.05–0.30，记忆到 localStorage；覆盖素材自带 0.15）/ **舞种模式**（自动按节奏分档 / 只跳街舞 / 只跳芭蕾，走 `GET /ctl?style=auto|hiphop|ballet`，宿主持久化到 `~/.dsh/wcds-dance/prefs.json`，手动选舞种会立即生效、客户端仍等当前这支舞跳到片尾再溶接切入）。
- 本地音频桥固定端口 `127.0.0.1:7891`（被占用时宿主会自动换到 7892…7900，但客户端写死 7891，所以通常单开一个 dsh 就行）。

## 内置动作库（Stage 17；Stage 18 扩容）

- `assets/dance/*.mp4` + `assets/dance/manifest.json` 随插件分发：街舞 10 段（A–J，51 动作单元）+ 芭蕾 10 段（A–J，51 动作单元），外加 1 段「我俩天下第一好·咏春 DJ 21s」白底卡通双人编舞 `duo-yongchun`（21.208s / 1280×720 / 24fps / 11 动作单元，`style:"yongchun"` 独立舞种：在右下 ⚙ 设置 → 舞种模式里选「天下第一好 Dancing Only」后，不管放什么歌都只循环这一支整段编舞（已取消《咏春 DJ》歌曲强绑定，也不并入街舞/芭蕾池）；用户在其他平台生成的白底双角色成片，去水印后由 15.04s 匀速拉伸对齐 21s 参考编舞），都是按参考角色图生成的 AI 真人双人舞（1280×720，约 10s/段）。Stage 18 新增街舞 F House 律动 / G Krump / H 太空步与分离 / I 爆款 2 / J Locking，芭蕾 F Allegro 小跳 / G 分腿跳 / H Adagio 慢板控制 / I 旋转进阶 / J 大跳进阶定格。
- 宿主启动时把内置舞段自动并入 `~/.dsh/wcds-dance/dance.json` 的运行时清单（同 id 以用户自己的登记为准），**新装用户不用跑 `wcds-dance add` 就能直接用**；`/status` 的 `builtinDances` 是本次从内置库补进的条数。
- 想让某首常听的歌有固定专属路线：`node plugin/tools/wcds-dance.mjs bind --song <歌.mp3> --dance <舞段id>`（指纹识别到这首歌 → 固定舞段 + 按歌 id 生成专属动作路线，同歌同路线、不同歌不同路线），改完 `curl 'http://127.0.0.1:7891/ctl?reload=1'` 即可。

## 现在的状态

- [x] Stage 1：假数据 64 段频谱 + 右下角两个按钮（开/关、接入系统音频）
- [x] Stage 2（纯前端版）：`getDisplayMedia({video:true,audio:true})` → `AnalyserNode` → 64 对数频段
- [x] Stage 2（原生版 · macOS）：Swift helper（Core Audio system tap + 麦克风）→ Node 宿主 SSE 桥 → 客户端 canvas；免屏幕共享弹窗，网页端/桌面端（Electron）都用同一套
- [x] Stage 3 cue：本地音频指纹 + 滑动匹配 + SSE `event: cue` → 客户端全屏视频淡入（`~/.dsh/wcds-cues/cues.json`，`tools/wcds-cue.mjs` 制作）
- [x] Stage 4 实时节拍：`tempo.js` 实时 BPM/拍点 → SSE `event: tempo`（拍点脉动已按反馈去掉，避免整页闪烁；事件仍在，供以后使用）
- [x] Stage 5 歌 → 舞段：同一素材的不同舞步片段 + 歌曲指纹绑定（`wcds-dance.mjs add/bind`）→ 宿主指纹命中发 SSE `event: dance` → 客户端 `#wcds-dance` 淡背景换舞段；未绑定歌兜底轮换（`default` 或默认 `rotate`）、停歌淡出、看门狗收敛（`~/.dsh/wcds-dance/dance.json`，`/dance/<id>` 流式播放）
- [x] Stage 6 动作单元编排：`wcds-dance.mjs analyze` 抽帧算运动曲线、DP 在动作低谷把一段视频切成 5 个动作单元（带 energy 0–1）；客户端按歌曲 BPM 分 high（≥120）/ mid / low（≤100）档，high 挑 energy≥0.45 的单元、low 挑 energy≤0.6 的单元，洗牌轮播 + 每轮镜像 + 速率 `clamp(bpm/118, 0.82, 1.3)`；换段检查挂 rAF + `timeupdate`，另加 150ms 后台定时器（窗口被遮挡/rAF 被节流也能工作）。实测：148 BPM → high 档 + 1.23× + 镜像；92 BPM → low 档 + 0.82×
- [x] Stage 7 姿态衔接 + 踩拍：`analyze` 细粒度（0.8–2.4s）+ 首尾姿态描述子 `p0/p1`（16×9 灰度格子，144 维零均值单位向量）；客户端 `pickNextUnit` 余弦相似度选段（含镜像判断）、`unitRate` 速率按整拍量化、60–320ms 内等到拍点再切（rAF + `timeupdate` + 150ms 定时器）；宿主透传 `p0/p1`。真实剪影素材 `women-shadow`（17s+4s 拼 21s，10 单元）实测通过
- [x] Stage 20 音乐启停门控：宿主改用 `bands[24..56)`（≈320Hz–7kHz）均值 + 滞回门限判「音乐在不在播」（mic on/off=0.125/0.10、system=0.05/0.03），麦克风的空调/风扇低频底噪（≈0.07–0.09）不再被当成音乐；节拍跟踪 `isActive` 同源。没音乐持续 1.2s → SSE `dance{type:"pause"}`（客户端淡出定格在当前帧、保留编排）；10s 没音乐才 `clearDance("silence-long")`；音乐回来 `resume{restart}`（静音算新边界 → 单片段回片头单元 0、多片段换新路线）或连续播换歌（BPM 跃迁）`restart`（当前单元跳完在边界换）；`🕺 舞蹈` 开关也控制视频舞段显隐
- [x] Stage 21 修「只跳街舞仍循环天下第一好 / 21 秒播不全」：`play` 事件为权威指令先清旧 pending；`syncDance()` 暂停/关闭时保留 `dancePendingSwitch`，`danceClipId===d.id` 分支不再误清新舞段 pending；`restartDanceNow()` 优先采纳 pending 并校验 `seq.clipId===d.id`；`restartDanceAtBoundary()` 忽略 `singleClip`（单支舞不被换歌边界拉回片头）；`stop` 清 pending
- [x] Stage 22 修「片段闪几帧就消失换下一个」：宿主音乐门控加 EMA 平滑（τ=0.45s）+ mic 自适应底噪 + 去抖（on 400ms / off 900ms）+ hold 1200→2400ms，真实歌曲轻段/低音量不再让 pause/resume 反复跳；客户端单片段 `restartDanceNow` 消费 `forceRestart`，resume 后不再在片头单元末尾拉回 0.0
- [x] Stage 22.1 修门控关不掉：helper `auto` 源改按中高频段电平切源；宿主切 system 不再清 mic 底噪，并新增「gate 开但长期低于 on 门限 → 慢学底噪」；`/status` 加 `musicSmooth/musicNoiseFloor` 诊断
- [x] Stage 23 K-pop 舞种：11 段 Google Flow 素材入内置库（`duo-kpop-a…k`，f 段裁掉前 3.85s 窗框伪影，共 42 单元）；设置面板舞种新增「只跳 K-pop 编舞」(style=kpop)，auto 仍只走 hiphop/ballet；跨片段进场只从另一支舞的片头单元开始（每支都跳满 8s 再换）
- [x] Stage 24 Voguing 舞种：9 段 Google Flow 素材入内置库（`duo-vogue-{a,b,d,e,f,g,h,i,j}`，各 4 单元共 36 单元；源 `vogue/` 10 段里 C 段画框被 AI 画成实体白框+灰板，干净段不足 3s 暂不入池，待重生成）；设置面板舞种新增「只跳 Voguing 编舞」(style=vogue)，auto 仍只走 hiphop/ballet；实测 60s 连续每支从片头跳满 8s，切舞种/暂停恢复均在单元边界或片头重开
- [ ] Stage 2（原生版 · Windows）：WASAPI loopback helper（本机无法测试，待有 Windows 环境）

## 已知限制

- 未知歌自动轮换只在两首歌之间有短暂静音间隙时触发；连续串烧想换舞步需要把歌 `bind` 到特定舞段。
- 单段 15s 素材只能做“剪辑式混剪”：快歌挑热烈的段、慢歌挑安静的段 + 变速/镜像/洗牌；想让激情歌真的跳另一套舞蹈，需要再提供不同风格舞段视频并各自 `add` 成 clip 再 `bind`（或后续做按风格/能量选 clip）。
- 窗口被遮挡/最小化时 Chromium 会暂停视频帧与 rAF；客户端已用 150ms 后台定时器兜底淡入淡出与换段（实测可见窗口下正常、隐藏窗口下也能换段），但渲染帧率受系统节流限制。
- 静默时系统 tap 可能不再送帧，宿主看门狗（帧流停 >1.5s）会按“没声音”收掉 `cue`/`dance`。
- 原生采集目前只在 macOS 14.2+ 可用（Core Audio process tap 是 macOS 14.2 引入的）；Windows 还没写 helper，会回退到 `getDisplayMedia`。
- 原生 helper 的权限归“启动 dsh 的 App”：终端启动 dsh 就归终端，桌面端启动就归桌面端，首次会弹“录制系统音频 / 麦克风”授权框；在 系统设置→隐私与安全性 里可以改。
- 宿主侧用来编译 helper 的 `swiftc` 需要 Xcode Command Line Tools（`xcode-select --install`）；没有的话 helper 编不出来，客户端自动回退。
- `getDisplayMedia` 回退路径的系统音频能力取决于浏览器/载体和系统：Chrome 上需要选"整个屏幕"并勾选"分享系统音频"。
- 手机外放走麦克风路径（`🎤`），需要离电脑够近；`自动` 模式靠音量阈值判断（系统输出几乎无声 + 麦克风明显有声音才切），环境吵的时候建议手动切。
- "让底色透明"的 CSS 覆盖（`--dsw-alias-bg-base: transparent !important`）会同时影响 app 的所有面板，这是照搬社区壁纸插件（dsh-client-ui-pet）的做法，关掉频谱会恢复。
- 依赖 dsh 的 `shell.overlay` 槽位与 `data-ds-dark-theme` 主题属性，dsh 预览版更新后可能要跟。