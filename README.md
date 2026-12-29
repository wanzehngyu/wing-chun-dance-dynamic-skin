# Wing Chun Dance Dynamic Skin

DeepSeek Harness（dsh）的音频响应动态皮肤插件：把电脑正在播放的音乐（系统输出，或用麦克风收到的手机外放）变成界面底层的实时频谱，并让两位卡通角色在频谱下方跟着节奏、按舞种自动跳舞。

- npm 包名：`wing-chun-dance-dynamic-skin`
- 宿主：DeepSeek Harness 桌面端 / dsh web（`shell.overlay` UI 插件）
- 平台：macOS 14.2+（Apple Silicon）

## 效果

- **实时频谱**：全屏底层 canvas，64 段对数频段（30Hz–16kHz），跟随音乐实时跳动。
- **舞蹈背景**：频谱下方一层低透明度的双人卡通舞蹈视频（默认 0.15，可在设置里调 0.05–0.30），不挡字、不闪烁；每支舞从片头跳到片尾，动作单元之间按姿态与拍点衔接。
- **音源自适应**：自动优先电脑系统输出；系统安静而麦克风有声音时自动切到麦克风（手机外放也能收）；也可手动选「系统输出 / 麦克风」。macOS 原生采集，**不需要 Chrome 屏幕共享弹窗**。
- **启停联动**：音乐停 → 舞蹈淡出定格；音乐恢复 / 切歌 → 淡入并按新歌重新编排；长时间无声才收起。
- **节奏判断选舞种**：自动模式按最近 12 秒 BPM 中位数把歌分到街舞（≥120 BPM）或芭蕾（≤100 BPM），中速保持当前舞种；也可以手动锁定 K-pop、Voguing、天下第一好等。
- **右下角控件**：`🎵 频谱` 开关 · `🎚 音源`（自动 / 系统输出 / 麦克风）· `🕺 舞蹈` 开关 · `⚙ 设置`（舞蹈透明度、舞种模式）。

## 安装

### 前置条件（macOS）

- macOS **14.2 及以上**（系统输出原生采集依赖 Core Audio process tap）。
- [DeepSeek Harness 桌面端](https://download.deepseek.com/desktop/dsh-latest-macos-arm64.dmg)（推荐），或可用的 `dsh web`。
- **不需要 Xcode Command Line Tools**：插件自带预编译的原生采集组件（arm64 + x86_64 通用二进制），下载即用；只有修改 Swift 源码开发时才需要 `swiftc`。
- `ffmpeg` 仅在用命令行扩充素材 / 绑歌时需要；内置舞库开箱即用，不依赖 ffmpeg。

### 装进 DeepSeek Harness 桌面端（推荐）

```bash
git clone https://github.com/zhengyu-wan/wing-chun-dance-dynamic-skin.git
cd wing-chun-dance-dynamic-skin

# 先打开一次 DeepSeek Harness 桌面端再完全退出（初始化 ~/.dsh/profiles/desktop）
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH_CLI" plugin --profile desktop add "$(pwd)/plugin"
# 重新打开 DeepSeek Harness
```

首次启动会把随包预编译的采集组件装到 `~/.dsh/wcds-dance/bin/wcds-audio` 并自检，1 秒内就绪（无需本机编译），随后系统弹「录制系统音频」和「麦克风」授权框，授权对象都是 **DeepSeek Harness**。没弹或误点拒绝：系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 里重新勾选。如果组件安装/启动/权限出错，右下角会常驻红色提示说明原因（不会静默失败）；`⚙ 设置` 里可看到「原生采集：正常/异常」与组件来源。

### 装进 dsh web

```bash
dsh plugin --profile web add "$(pwd)/plugin"
dsh web
```

桌面端和 web 不要同时开（共用本机 `127.0.0.1:7891` 音频桥）。

## 怎么用

1. 打开 DeepSeek Harness，随便放一首歌，右下角出现四个控件。
2. 点 `🎚 音源` 在「自动 → 系统输出 → 麦克风」间切换：电脑放歌用系统输出（🔊）；手机外放用麦克风（🎤），「自动」在系统安静且麦克风有声时会自己切过去。
3. 点 `⚙ 设置`：
   - **舞蹈透明度**：0.05–0.30；
   - **舞种模式**：自动（按歌曲节奏分档）/ 只跳街舞 / 只跳芭蕾 / 只跳 K-pop 编舞 / 只跳 Voguing 编舞 / 天下第一好 Dancing Only。
4. 停掉音乐：舞蹈淡出定格；恢复播放：淡入并从片头重开 / 换新路线；切歌：按新歌节奏重选舞种并换路线（同一首内保持整支跳完）。
5. （可选）给某首歌固定舞段：
   ```bash
   node plugin/tools/wcds-dance.mjs bind --song <歌.mp3> --dance duo-hiphop
   curl 'http://127.0.0.1:7891/ctl?reload=1'
   ```
   新增自己的舞蹈素材：`wcds-dance.mjs add --video <片段.mp4> --style hiphop`，细节见 `docs/move-library.md`。

### 手机外放测试（换到 MacBook 时）

1. 按「安装」装好插件并重启 DeepSeek Harness；打开右下角 `⚙ 设置`，确认「原生采集：正常 · 组件：随包预编译」。
2. 打开 App，确认系统设置里 DeepSeek Harness 已获「麦克风」权限。
3. 手机音量调到 50–70%，放在电脑旁 30–50cm 外放音乐。
4. 看右下角音源按钮：显示 `🎚 音源：自动 · 🎤` 即已切到麦克风；想强制走麦克风就点按钮切到「麦克风」。
5. 打开终端核对状态：`curl -s http://127.0.0.1:7891/status`，应出现 `"source":"mic"`、`"musicActive":true`，`rms / musicLevel` 随音乐跳动；界面频谱亮起、舞蹈层出现；停掉手机音乐几秒后 `musicActive:false`，舞蹈淡出。
6. 小贴士：手机放太远/音量太低时自动切源可能不触发，直接手动切「麦克风」；麦克风门限比系统输出高（防风扇/空调底噪误触发），手机尽量靠近电脑，环境吵时也建议手动切麦克风。

## 内置内容

| 舞种 (style) | 段数 | 动作单元 | 总时长 | 内容 |
| --- | --- | --- | --- | --- |
| 街舞 `hiphop` | 10 | 51 | ~100s | A–J：律动、Old School、Popping、下地、Locking、House、Krump 等；自动模式快歌档（≥120 BPM） |
| 芭蕾 `ballet` | 10 | 51 | ~100s | A–J：把杆、线条、旋转、小跳、大跳、Adagio 等；自动模式慢歌档（≤100 BPM） |
| K-pop `kpop` | 11 | 42 | ~84s | A–K：刀群、力量、甜心手势、复古 Disco、腰胯、洗脑手势、队形、芭蕾融合、抒情、谢幕、元气弹跳 |
| Voguing `vogue` | 9 | 36 | ~72s | A/B/D–J：台步、手部画框、五连 Pose、蹲走、旋身走秀、手指手腕、地面造型、慢板后仰、谢幕 |
| 天下第一好 `yongchun` | 1 | 11 | 21.2s | 《我俩天下第一好》双人编舞整段 |
| **合计** | **41** | **191** | **~378s** | 1280×720 / 30fps（yongchun 24fps）/ 无音轨，AI 生成的两位卡通角色双人舞 |

占空间：插件目录约 **110MB**（主要是内置视频素材）。

## 技术原理

### 整体链路

```
系统音频 / 麦克风
  → Swift helper（Core Audio process tap + AVAudioEngine）
      30Hz JSON 行：64 段对数频谱 + rms
  → Node 宿主（lib/index.js）
      本机 HTTP/SSE 桥 127.0.0.1:7891：/stream /status /ctl /video/<id>
      音乐启停门控、节拍估计、歌曲指纹匹配、舞种与舞段调度
  → 客户端（lib/client.js，运行在 dsh 页面）
      canvas 画 64 段频谱；双缓冲 <video> 舞蹈层在频谱下面；右下角控件
```

- **音频采集**：Swift helper 抓系统输出（Core Audio process tap）和麦克风（AVAudioEngine），2048 点 FFT + Hann 窗 → 64 个对数频段（30Hz–16kHz，0..1）。`auto` 音源按段电平切换：`(sysRms<0.02 或 sysLvl<0.06) 且 micLvl>0.075 → mic`。原生不可用时回退浏览器 `getDisplayMedia`（需勾“分享系统音频”）。

- **音乐启停门控**：取约 320Hz–7kHz 中高频段均值做 EMA 平滑（τ≈0.45s），滞回门限（系统输出 on/off=0.05/0.03，麦克风 0.125/0.10）+ 去抖（开 400ms / 关 900ms）+ 保持 2.4s；麦克风侧自适应学习环境底噪（门控开着但长期低于门限也会慢学）。没音乐 → SSE `pause`（客户端淡出定格保留进度）；>10s 无音乐 → `stop` 收起；音乐回来 / 换歌 → `resume` + `restart`。

- **实时节拍估计（lib/tempo.js）**：低频加权谱通量 onset → 60Hz 重采样 → 60–180 BPM 梳状搜索 + 倍频消歧 → 最近 3.5s 拍点网格扫描相位，每 0.5s 输出 `{bpm, conf, nextBeatInMs}`。只用于拍点对齐和选舞种/能量档，不做页面闪烁。

- **自动选舞种**：取最近 12s 有效 BPM 快照中位数（≥8 个快照 ≈4s 才生效）：≥120 → 街舞，≤100 → 芭蕾，中间档维持当前；换档需持续稳定 3.5s 且冷却 8s，避免一首歌里来回换；检测到换歌（≥1.2s 静音间隙或 BPM 持续跃迁）清空历史，换歌后 3–6s 内按新歌选档。K-pop / Voguing 不进自动档，只在手动选择时启用。

- **动作单元切分**：`wcds-dance.mjs analyze` 用 ffmpeg 抽 24fps 灰度帧（64×36）算帧间运动量 → 平滑 → 动态规划在动作低谷切段（每单元 0.8–2.4s，视频需 ≥3s），记录起止时间、能量 0–1、首尾姿态向量 `p0 / p1`（16×9 灰度网格，零均值单位化，144 维）。

- **舞段编排与衔接（客户端）**：
  - 同舞种所有片段的动作单元合成一个池；每首歌用确定性随机种子（已绑定歌按歌 id，未绑定歌按时间盐）生成专属路线。
  - 同一支舞内**从片头单元按时间顺序连续播到片尾**（物理连续）；一支舞跳完才换下一支。
  - 跨片段进场只取另一支舞的**片头单元**：按歌曲能量档过滤（快歌偏高能量、慢歌偏低能量）、避开最近两支，再用「当前结束姿态 p1 vs 候选开始姿态 p0」的余弦相似度挑最顺的一支（可左右镜像）。
  - 拍点对齐：每段速率量化到整拍（或让段尾落在拍点上，0.82–1.30×），切段前可等拍 ≤420ms；A/B 双 `<video>` 预载下一单元并在边界溶接，避免黑帧/闪烁；窗口被遮挡时用 150ms 后台定时器兜底。
  - 状态机：暂停/恢复、切歌、切舞种只在动作单元或整支舞边界生效；单片段模式（天下第一好）从片头整段循环；静音立即淡出定格、不丢进度。

- **歌曲指纹（可选，lib/fp.js + `wcds-dance.mjs bind`）**：歌解码为 48k 单声道 PCM → 30fps 64 段对数频段 → 15fps × 32 维去均值单位向量；宿主每 1s 对最近 3s 做滑动余弦匹配，连续 2 次 ≥ 阈值（默认 0.72）判命中。用于给特定歌曲固定专属舞段/路线（默认不依赖）。

- **程序化骨骼舞（兜底）**：`plugin/lib/moves.json` 是 28 段 2D 动作库（街舞/芭蕾各 14 段），当 `dance.json` 的 default 设为 `rig` 时由 canvas 画双人骨骼舞，不依赖视频；当前默认走视频舞库。

## 已知限制

- 原生采集目前仅 macOS 14.2+；Windows 尚未实现 WASAPI helper，会回退浏览器共享音频。
- 固定端口 `127.0.0.1:7891`：桌面端和 dsh web 同时只开一个。
- 手机外放靠笔记本麦克风拾音：环境嘈杂或手机离得远时，建议手动切「麦克风」并靠近一些。
- 内置视频约 110MB；如需更小体积可自行降分辨率或删减素材并更新 manifest。
- dsh 预览版若调整 `shell.overlay` 槽位或主题属性，插件可能需跟进。

## 目录与文档

```
wing-chun-dance-dynamic-skin/
├─ README.md
├─ plugin/                     dsh 插件本体（无构建步骤，安装这个目录）
│  ├─ lib/                     index.js 宿主 / client.js 客户端 / fp.js 指纹 / tempo.js 节拍 / moves.json 骨骼舞库
│  ├─ assets/dance/            内置舞蹈视频 + manifest.json
│  ├─ native/macos/            Swift 原生音频采集 helper
│  └─ tools/                   wcds-dance.mjs / wcds-cue.mjs
└─ docs/                       动作库清单、生成提示词、开发记录、参考图
```

- `docs/move-library.md`：动作库清单、素材生成/分析流程与开发记录
- `docs/google-flow-kpop-prompts.md` / `docs/google-flow-vogue-prompts.md`：AI 视频生成提示词
- 本地状态：`~/.dsh/wcds-dance/`（`prefs.json` 舞种偏好，可选 `dance.json` 自定义与 `songs/` 指纹）
- 调试：`curl -s http://127.0.0.1:7891/status`；`curl 'http://127.0.0.1:7891/ctl?style=vogue'`