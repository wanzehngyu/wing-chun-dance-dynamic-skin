# Wing Chun Dance Dynamic Skin

DeepSeek Harness（dsh）的音频响应动态皮肤插件：把电脑正在播放的音乐（系统输出，或用麦克风收到的手机外放）变成界面底层的实时频谱，并让两位卡通角色在频谱下方跟着节奏、按舞种自动跳舞。

![效果图](docs/screenshots/demo-playing.png)

- npm 包名：`wing-chun-dance-dynamic-skin`
- 宿主：DeepSeek Harness 桌面端 / dsh web（`shell.overlay` UI 插件）；OpenCode Desktop ≥ 2.6.7（独立适配层 `opencode/`，不改动 dsh 入口）
- 平台：macOS 14.2+（Apple Silicon 与 Intel 通用）

## 声明

**声明：**

- **本人对舞蹈了解有限。** 这些动作主要由 AI 生成后自动编排，如果各位大佬认为部分动作不属于这个流派，还望见谅，也欢迎提 issue 指正或直接贡献更合适的素材。
- **本人对智能体插件制作了解有限。** 目前项目适配了 DeepSeek Harness 和 OpenCode Desktop，能用但还谈不上成熟，基本是一边查文档一边做的；后续可能会继续适配更多桌面智能体 GUI，也可能因为精力有限而烂尾。遇到 bug 欢迎提 issue，我尽量修。
- **本人对音乐识别和节拍判断了解有限。** 自动选舞种、切歌、踩拍用的都是比较朴素的启发式算法，不是专业音频分析；偶尔出现歌舞不同步，属于能力有限，不是灵异事件，会慢慢改进。
- **本人对角色形象和版权了解有限。** 两个卡通角色的参考图借用了 DeepSeek 与 OpenAI 的元素，素材由 Nano Banana 3 生成，目前仅适合个人学习与体验，不建议直接商用或正式上架，详情见 [`NOTICE.md`](NOTICE.md)。

## 效果

- **实时频谱**：全屏底层 canvas，64 段对数频段（30Hz–16kHz），跟随音乐实时跳动。
- **舞蹈背景**：频谱下方一层低透明度的双人卡通舞蹈视频（默认 0.15，可在设置里调 0.05–0.30），不挡字、不闪烁；每支舞从片头跳到片尾，动作单元之间按姿态与拍点衔接。
- **音源自适应**：自动优先电脑系统输出；系统安静而麦克风有声音时自动切到麦克风（手机外放也能收）；也可手动选「系统输出 / 麦克风」。macOS 原生采集，**不需要 Chrome 屏幕共享弹窗**。
- **启停联动**：音乐停 → 舞蹈淡出定格；音乐恢复 / 切歌 → 淡入并按新歌重新编排；长时间无声才收起。
- **舞种**：自动模式按节奏在街舞（≥120 BPM）/ 芭蕾（≤100 BPM）之间选；也可锁定 K-pop、Voguing、天下第一好 Dancing Only。内置 41 段 AI 双人舞（191 个动作单元）。
- **首次使用引导**：第一次打开自动弹出 3 步引导（权限 → 放歌测试 → 音源选择），之后可在设置里重看。

![设置面板](docs/screenshots/settings-panel.png)

## 安装

### 前置条件

- macOS **14.2 及以上**（系统输出原生采集依赖 Core Audio process tap）。
- [DeepSeek Harness 桌面端](https://download.deepseek.com/desktop/dsh-latest-macos-arm64.dmg)（推荐），或可用的 `dsh web`；dsh `>= 0.4.0-rc.1`。
- **不需要 Xcode Command Line Tools**：插件自带预编译的原生采集组件（arm64 + x86_64 通用二进制），下载即用。
- `ffmpeg` 仅在「设置里导入自己的舞段/绑歌」或命令行扩充素材时需要；内置舞库开箱即用，不依赖 ffmpeg。

### 装进 DeepSeek Harness 桌面端（推荐）

```bash
git clone https://github.com/zhengyu-wan/wing-chun-dance-dynamic-skin.git
cd wing-chun-dance-dynamic-skin

# 先打开一次 DeepSeek Harness 桌面端再完全退出（初始化 ~/.dsh/profiles/desktop）
DSH_CLI="/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
"$DSH_CLI" plugin --profile desktop add "$(pwd)/plugin"
# 也可以安装打包产物：cd plugin && npm pack → "$DSH_CLI" plugin --profile desktop add <tgz>
# 重新打开 DeepSeek Harness
```

首次启动会把随包预编译的采集组件装到 `~/.dsh/wcds-dance/bin/wcds-audio` 并自检，1 秒内就绪（无需本机编译），随后系统弹「录制系统音频」和「麦克风」授权框，授权对象都是 **DeepSeek Harness**。没弹或误点拒绝：系统设置 → 隐私与安全性 → 录屏与系统录音 / 麦克风 里重新勾选。如果组件安装/启动/权限出错，右下角会常驻红色提示说明原因（不会静默失败）；`⚙ 设置` 里可看到「原生采集：正常/异常」与组件来源。

### 装进 OpenCode Desktop（2.6.7+）

OpenCode 使用独立的透明点击穿透 HUD 窗口叠加在内容区上方，与 DeepSeek Harness 的 `plugin/`、`~/.dsh` 数据目录和 7891–7900 端口互不干扰：

```bash
node opencode/setup.mjs   # 复制运行时并登记插件路径
# 完全退出并重新打开 OpenCode
```

首次启用需在 OpenCode 的插件权限弹窗点「启用」。

**设置入口和 DeepSeek Harness 不一样**（OpenCode 的 HUD 是点击穿透的，画面上没有可点的控件）：

- **OpenCode**：点 macOS 顶部菜单栏 **OpenCode → 设置** → 在设置窗口左侧栏拉到最下面点 **Wing Chun Dance**（在「浏览器」下面、「实验」上面），里面是开关、舞种、音源、透明度、灵敏度、刷新状态、重载 HUD；全局开关快捷键 `⌘⌥⇧D`。
- **DeepSeek Harness**：在 DSH 页面右下角控件 / `⚙ 设置` 里调整，不用进系统菜单。

HUD 点击穿透、不抢焦点，切到其他应用自动隐藏；数据目录 `~/.config/opencode/wcds-dance`，端口 7910–7919。细节与限制见 [`opencode/README.md`](opencode/README.md)。

### 装进 dsh web

```bash
dsh plugin --profile web add "$(pwd)/plugin"
dsh web
```

本机音频桥从 `127.0.0.1:7891` 起自动找空闲端口（最多顺延到 7900），页面会自动发现端口并握手，不再要求固定 7891；`curl` 调试仍可用 `127.0.0.1:7891`（占用时用实际端口，`/status` 或 `/handshake` 里能看到）。

## 怎么用

1. 打开 DeepSeek Harness，首次会弹出引导：确认原生采集正常 → 放一首歌看是否检测到音乐 → 选音源。
2. 右下角控件：`🎵 频谱` 开关 · `🎚 音源`（自动 / 系统输出 / 麦克风）· `🕺 舞蹈` 开关 · `⚙ 设置`。
3. `⚙ 设置` 里可以调：
   - **舞蹈透明度** 0.05–0.30；
   - **舞种模式**：自动 / 只跳街舞 / 只跳芭蕾 / 只跳 K-pop / 只跳 Voguing / 天下第一好 Dancing Only；
   - **音源灵敏度** 0.5–2.0（越高越容易触发；手机外放太轻或环境吵时调高）；
   - **舞段管理**：查看内置/自定义舞段与已绑定歌曲；可视化「导入舞段视频」（mp4/mov，会自动切分动作单元）、「绑定歌曲」（整首歌 / 仅这段音乐）、移除自定义舞段；
   - **状态诊断**：原生采集状态、组件来源、当前音源、音乐判定、实时活跃度。
4. 停掉音乐：舞蹈淡出定格；恢复播放：淡入并从片头重开 / 换新路线；切歌：按新歌节奏重选舞种并换路线（同一首内保持整支跳完）。

命令行仍可用（细节见 `docs/move-library.md`）：

```bash
node plugin/tools/wcds-dance.mjs add --video <片段.mp4> --style hiphop
node plugin/tools/wcds-dance.mjs bind --song <歌.mp3> --dance duo-hiphop
node plugin/tools/wcds-dance.mjs list
```

### 手机外放测试

1. 装好插件并重启 DeepSeek Harness；`⚙ 设置` 确认「原生采集：正常 · 组件：随包预编译」。
2. 确认系统设置里 DeepSeek Harness 已获「麦克风」权限。
3. 手机音量调到 50–70%，放在电脑旁 30–50cm 外放音乐。
4. 看音源按钮：显示 `🎚 音源：自动 · 🎤` 即已切到麦克风；想强制走麦克风就手动点切到「麦克风」。
5. 核对状态：`curl -s http://127.0.0.1:7891/status?brief=1`，应出现 `"source":"mic"`、`"musicActive":true`；停掉手机音乐几秒后 `musicActive:false`，舞蹈淡出。
6. 手机放太远/音量太低时自动切源可能不触发：直接手动切「麦克风」并调高「音源灵敏度」。

## 内置内容

| 舞种 (style)            | 段数         | 动作单元      | 总时长          | 内容                                                                                         |
| ----------------------- | ------------ | ------------- | --------------- | -------------------------------------------------------------------------------------------- |
| 街舞 `hiphop`         | 10           | 51            | ~100s           | A–J：律动、Old School、Popping、下地、Locking、House、Krump 等；自动模式快歌档              |
| 芭蕾 `ballet`         | 10           | 51            | ~100s           | A–J：把杆、线条、旋转、小跳、大跳、Adagio 等；自动模式慢歌档                                |
| K-pop `kpop`          | 11           | 42            | ~84s            | A–K：刀群、力量、甜心手势、复古 Disco、腰胯、洗脑手势、队形、芭蕾融合、抒情、谢幕、元气弹跳 |
| Voguing `vogue`       | 9            | 36            | ~72s            | A/B/D–J：台步、手部画框、五连 Pose、蹲走、旋身走秀、手指手腕、地面造型、慢板后仰、谢幕      |
| 天下第一好 `yongchun` | 1            | 11            | 21.2s           | 《我俩天下第一好》双人编舞整段                                                               |
| **合计**          | **41** | **191** | **~378s** | 960×540 / 30fps（yongchun 24fps）/ 无音轨，AI 生成的两位卡通角色双人舞                      |

- 插件安装体积约 **33–45MB**（视频素材已压到 960×540 / H.264 CRF 28，共 ~30MB；全程在 0.15 左右透明度背景层播放，画质足够）。
- 启动时**不会预加载所有舞段**，只按当前播放的舞段按需请求，不会一开 App 就拉几十段视频。

## 技术原理

### 整体链路

```
系统音频 / 麦克风
  → Swift helper（Core Audio process tap + AVAudioEngine）
      30Hz JSON 行：64 段对数频谱 + rms
  → Node 宿主（lib/index.js）
      本机 HTTP/SSE 桥 127.0.0.1:7891–7900：/handshake /stream /status /ctl /video/<id> /dance/<id> /dance/import /dance/bind
      音乐启停门控、节拍估计、歌曲指纹匹配、舞种与舞段调度
  → 客户端（lib/client.js，运行在 dsh 页面）
      自动发现端口并带本次启动的随机 token；canvas 画 64 段频谱；双缓冲 <video> 舞蹈层在频谱下面；右下角控件
```

- **音频采集**：Swift helper 抓系统输出（Core Audio process tap）和麦克风（AVAudioEngine），2048 点 FFT + Hann 窗 → 64 个对数频段（30Hz–16kHz，0..1）。`auto` 音源按段电平切换：`(sysRms<0.02 或 sysLvl<0.06) 且 micLvl>0.075 → mic`。原生不可用时回退浏览器 `getDisplayMedia`（需勾“分享系统音频”）。
- **原生 helper 分发**：随包 `native/macos/prebuilt/wcds-audio` 是 arm64+x86_64 通用二进制，启动时拷贝到 `~/.dsh/wcds-dance/bin/wcds-audio` 并用 `--version` 自检；6 秒内没收到频谱帧会报明确的权限/超时错误。只有开发时源码比预编译新且本机有 `swiftc` 才现场编译。
- **本机桥安全**：宿主启动生成随机 token；页面通过 `/handshake`（白名单 Origin）拿到端口和 token，之后 `/status /stream /ctl /dance/import /dance/bind /dance/remove` 都带 token；其它网站因 Origin/CORS 被挡住。直接 `curl`（无 Origin）不受影响。
- **音乐启停门控**：取约 320Hz–7kHz 中高频段均值做 EMA 平滑（τ≈0.45s），滞回门限（系统输出 on/off=0.05/0.03，麦克风 0.115/0.085）+ 去抖（开 400ms / 关 900ms）+ 保持 2.4s；麦克风侧自适应学习环境底噪。设置里的「音源灵敏度」把判定电平乘以 0.5–2.0 系数，不改底噪学习。没音乐 → SSE `pause`（客户端淡出定格保留进度）；>10s 无音乐 → `stop` 收起；音乐回来 / 换歌 → `resume` + `restart`。
- **实时节拍估计（lib/tempo.js）**：低频加权谱通量 onset → 60Hz 重采样 → 60–180 BPM 梳状搜索 + 倍频消歧 → 最近 3.5s 拍点网格扫描相位，每 0.5s 输出 `{bpm, conf, nextBeatInMs}`。只用于拍点对齐和选舞种/能量档，不做页面闪烁。
- **自动选舞种**：取最近 12s 有效 BPM 快照中位数（≥8 个快照 ≈4s 才生效）：≥120 → 街舞，≤100 → 芭蕾，中间档维持当前；换档需持续稳定 3.5s 且冷却 8s；检测到换歌（≥1.2s 静音间隙或 BPM 持续跃迁）清空历史，换歌后 3–6s 内按新歌选档。K-pop / Voguing 不进自动档，只在手动选择时启用。
- **动作单元切分**：`wcds-dance.mjs analyze` 用 ffmpeg 抽 24fps 灰度帧（64×36）算帧间运动量 → 平滑 → 动态规划在动作低谷切段（每单元 0.8–2.4s，视频需 ≥3s），记录起止时间、能量 0–1、首尾姿态向量 `p0 / p1`（16×9 灰度网格，零均值单位化，144 维）。
- **舞段编排与衔接（客户端）**：同舞种所有片段的动作单元合成一个池；每首歌用确定性随机种子生成专属路线；同一支舞内从片头单元按时间顺序连续播到片尾，一支舞跳完才换下一支；跨片段进场取候选舞段的片头单元，按能量档过滤并按「当前结束姿态 vs 候选开始姿态」余弦相似度挑选（可镜像）；拍点对齐把每段速率量化到整拍，切段前可等拍 ≤420ms；A/B 双 `<video>` 预载下一单元并在边界溶接，避免黑帧/闪烁。
- **歌曲指纹（可选，lib/fp.js）**：歌解码为 48k 单声道 PCM → 30fps 64 段对数频段 → 15fps × 32 维去均值单位向量；宿主每 1s 对最近 3s 做滑动余弦匹配，连续 2 次 ≥ 阈值（默认 0.72）判命中。
- **程序化骨骼舞（兜底）**：`plugin/lib/moves.json` 是 28 段 2D 动作库，当 `dance.json` 的 default 设为 `rig` 时由 canvas 画双人骨骼舞；当前默认走视频舞库。

## 本地数据与兼容

- 状态目录：`~/.dsh/wcds-dance/`
  - `prefs.json`（`schemaVersion: 1`）：`stylePref`、`sensitivity`；
  - `dance.json`（`schemaVersion: 1`）：可选自定义舞段与歌曲绑定；升级时只补版本号，不覆盖用户自定义内容；
  - `bin/` 运行时 helper、`imports/` 设置页导入的视频、`songs/` 指纹、`song-src/` 绑定导入的音频。
- 环境变量（开发/测试）：`WCDS_DANCE_DIR`、`WCDS_CUES_DIR`、`WCDS_PORT`。
- 测试：`cd plugin && npm test`（Node 内置 test runner，覆盖指纹、节拍、manifest/资源完整性、预编译 helper 自检）；`ci/github-actions-ci.yml`（复制到 `ci/github-actions-ci.yml` 并用带 workflow 权限的凭证提交即可启用 GitHub Actions） 在 macOS 上跑同样的检查。
- 版本变化见 `CHANGELOG.md`；旧的开发记录在 `docs/dev-log.md`。

## 已知限制

- 原生采集目前仅 macOS 14.2+；Windows 尚未实现 WASAPI helper，会回退浏览器共享音频（`dsh web` 也可用屏幕共享回退）。
- 设置页「导入舞段 / 绑定歌曲」需要本机安装 `ffmpeg`（`brew install ffmpeg`）；仅使用内置舞段或命令行已有绑定不需要 ffmpeg。
- 手机外放靠笔记本麦克风拾音：环境嘈杂或手机离得远时，建议手动切「麦克风」、靠近一些并调高「音源灵敏度」。
- 公共分发前请阅读 [`NOTICE.md`](NOTICE.md)：舞蹈素材为 AI 生成，两个角色的参考图借用了 DeepSeek / OpenAI 吉祥物元素，仅按个人学习/演示定位提供，正式上架建议替换为原创形象。
- dsh 预览版若调整 `shell.overlay` 槽位或主题属性，插件可能需跟进（当前按 dsh 0.4.0-rc.1 测试）。

## 目录与文档

```
wing-chun-dance-dynamic-skin/
├─ README.md / LICENSE / NOTICE.md / CHANGELOG.md
├─ plugin/                     dsh 插件本体（无构建步骤，安装这个目录或 npm pack 产物）
│  ├─ lib/                     index.js 宿主 / client.js 客户端 / fp.js 指纹 / tempo.js 节拍 / moves.json 骨骼舞库
│  ├─ assets/dance/            内置舞蹈视频（~30MB）+ manifest.json
│  ├─ native/macos/            Swift helper 源码 + prebuilt/wcds-audio 通用二进制
│  ├─ tools/                   wcds-dance.mjs / wcds-cue.mjs
│  └─ test/                    单元测试
├─ market/                     插件市场索引 index.json + 图标
├─ docs/                       动作库清单、提示词、截图、开发记录
└─ ci/github-actions-ci.yml
```

- `docs/move-library.md`：动作库清单、素材生成/分析流程
- `docs/google-flow-kpop-prompts.md` / `docs/google-flow-vogue-prompts.md`：AI 视频生成提示词
- 调试：`curl -s http://127.0.0.1:7891/status?brief=1`（精简状态）；`curl -s http://127.0.0.1:7891/handshake` 看端口与本次 token；`curl 'http://127.0.0.1:7891/ctl?style=vogue'`
