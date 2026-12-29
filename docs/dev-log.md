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
│  │  ├─ tempo.js          实时节拍估计（给背景跳舞层做拍点脉动；不再用于选段/调速）
│  │  └─ client.js         浏览器半边：canvas 频谱层 + shell.overlay 控件 + cue 视频淡入层 + 背景跳舞层
│  ├─ tools/
│  │  ├─ wcds-cue.mjs      命令行：给一首歌建指纹 + 登记「歌 → 视频」cue（依赖 ffmpeg 解码）
│  │  └─ wcds-dance.mjs    命令行：add 登记舞步片段 / bind 把某首歌绑定到某段舞（建歌指纹）/ default 设兜底 / list / remove
│  └─ native/macos/
│     ├─ wcds-audio.swift   原生采集 helper：Core Audio process tap（系统输出）+ AVAudioEngine（麦克风）
│     ├─ README.md          helper 协议 / 权限 / 手动测试
│     └─ bin/               编译产物（不进 git，dsh 启动时自动 swiftc 编译）
└─ deepseek-harness/      dsh 上游源码浅克隆（只读参考，本地保留、不进仓库）
```

## 初版 demo（v0.1.0）怎么用

1. 装好插件（见 `plugin/README.md` 的安装段），启动 DeepSeek Harness 桌面端，随便放一首歌（系统输出/麦克风自动切换）。
2. 右下角：`🎵 频谱` 开关 · `🎚 音源` 自动/系统输出/麦克风 · `⚙ 设置`（舞蹈透明度 0.05–0.30、舞种 自动/只街舞/只芭蕾）。
3. 舞种规则：自动模式按「最近 12s BPM 中位数」一歌一舞种（≥120 街舞、≤100 芭蕾，中间保持当前）；一支舞从落点顺跳到片尾才换下一支（同舞种 5 支轮换）；检测到换歌（静音间隙/BPM 跃迁）后 4–5s 内切到新歌舞种。
4. 给常听歌固定专属路线（可选）：`node plugin/tools/wcds-dance.mjs bind --song <歌.mp3> --dance duo-hiphop`，然后 `curl 'http://127.0.0.1:7891/ctl?reload=1'`。
5. 已知限制：Windows 原生采集还没写（见下面的 `[ ] Stage 2 原生版（Windows）`）；网页端用 dsh web 时同样走本机 `127.0.0.1:7891` 音频桥。

## 进度

- [x] 2026-12-27：建项目目录，移入 dsh 源码浅克隆（87MB，commit a27af8b）
- [x] 2026-12-27：Stage 1 插件骨架 —— `shell.overlay` 注册按钮 + body 级全屏 canvas，假数据 64 段频谱
- [x] 2026-12-27：Stage 2 纯前端版 —— `getDisplayMedia` 抓系统音频 → `AnalyserNode` → 64 对数频段
- [x] 2026-12-27：装进 dsh web profile，`dsh web` 启动后在无头 Chrome 里确认 canvas / 按钮已挂载（见 `docs/stage1-screenshot.png`）
- [x] 2026-12-27：Stage 2 原生版（macOS）—— `plugin/native/macos/wcds-audio.swift`（Core Audio process tap 抓系统输出 + AVAudioEngine 抓麦克风）→ 宿主 SSE 桥 `127.0.0.1:7891` → 客户端 canvas；免 Chrome 共享弹窗，网页端/桌面端通用（见 `docs/stage2-screenshot.png`）
- [x] 2026-12-27：桌面端（Electron，DeepSeek Harness 0.4.0-rc.1）实测通过：装进 `~/.dsh/profiles/desktop`、免共享弹窗、系统输出与麦克风两路都能驱动频谱；修了一个跨源白名单问题（桌面端页面 scheme 是 `dsh-app://app`，之前被 403 挡掉）。见 `docs/stage2-desktop-screenshot.png`
- [x] 2026-12-27：Stage 3 cue —— 本地音频指纹（`lib/fp.js`）+ 滑动余弦匹配（宿主每 1s 匹配一次，连续 2 次 ≥ 阈值命中）+ SSE `event: cue` → 客户端淡入全屏 `<video>`（在 UI 之下、频谱之上）；`plugin/tools/wcds-cue.mjs` 建指纹/登记 cue；`/video/<id>` 支持 Range 流式播放。用合成测试歌 + ffmpeg 测试视频在桌面端端到端验证通过（见 `docs/stage3-screenshot.png`）
- [x] 2026-12-27：Stage 4 实时节拍估计（`lib/tempo.js`，SSE `event: tempo`，背景跳舞层的拍点脉动在用）—— 原「按 BPM 选段 + 调速」的版本已按需求澄清改为 Stage 5 的「歌 → 舞段」模型
- [x] 2026-12-27：Stage 5 歌 → 舞段（不同歌跳不同舞步）—— 同一份舞段素材（如「我俩天下第一好」陶俑视频切出的几段舞步）登记进 `~/.dsh/wcds-dance/dance.json`，用 `wcds-dance.mjs bind` 给歌曲建指纹并绑定舞段；宿主用和 Stage 3 同一套指纹匹配识别在放的歌 → SSE `event: dance` `{type:"play", id, url, ...}` → 客户端背景跳舞层 `#wcds-dance`（淡在频谱柱后面、`opacity≈0.32` + 拍点脉动）换视频源；没绑定的歌按 `default`（默认 `rotate`）每次换歌轮换下一段舞；停歌 4–5s 淡出暂停；帧流停滞 1.5s 由看门狗兜底收掉。合成 3 首测试歌 + 2 段测试舞步端到端验证通过（见 `docs/stage5-screenshot.png`）
- [x] 2026-12-27：Stage 6 打磨：动作单元编排（不再把视频切成 3 条独立舞段）—— `wcds-dance.mjs analyze` 用 ffmpeg 抽帧算运动曲线、动态规划在动作低谷切出 5 个「动作单元」（每段 1.8–4.0s，带 energy 0–1），整段视频登记为 1 条 clip `women-dance`（`dance.json` 里带 `units`）；客户端按当前歌曲 BPM 分 high（≥120）/ mid / low（≤100）三档，high 档只挑 energy ≥0.45 的单元、low 档只挑 energy ≤0.6 的单元，洗牌轮播 + 每轮左右镜像 + 播放速率 0.82–1.3×（按 BPM）；换段检查同时挂在 rAF 与 `timeupdate` 上，并加 150ms 后台定时器（窗口被遮挡/rAF 被节流时仍能淡入淡出与换段）。实测 148 BPM → high 档单元 + 1.23× + 镜像；92 BPM → low 档单元 + 0.82×；见 `docs/stage6-high.png` / `docs/stage6-low.png`
- [x] 2026-12-27：Stage 7 姿态衔接 + 踩拍（针对「天下第一好素材」3 段剪影素材：`5秒.mp4` 与 `17秒.mp4` 前 5 秒逐帧一致 → 丢弃；`17秒.mp4` 与 `视频节点 1.mp4` 正好首尾相接 → ffmpeg 拼成 21s 主素材 `~/.dsh/wcds-dance/clips/women-shadow-21s.mp4`，登记为 `women-shadow`，默认兜底）。`analyze` 切段粒度改细（0.8–2.4s，21s → 10 个动作单元）并给每段加首/尾姿态描述子 `p0/p1`（16×9 灰度格子、零均值单位向量，144 维）；客户端选段由「洗牌」升级为「姿态匹配」：在当前档位候选里挑起点姿态最接近当前结束姿态（余弦相似度，可镜像翻转）的下一段，播放速率按「整拍」量化（`dur/(beatSec*base)` 取整，0.8–1.32×），换段时若距下一个拍点 60–320ms 就定格等到拍点再切（`timeupdate` + rAF + 150ms 后台定时器三路触发）；宿主 `loadDances` 透传 `p0/p1`。实测 148 BPM → high 档（单元 3→4→8→3→4→6，镜像、1.16–1.30×，接缝相似度 1.00/0.81/0.67）；92 BPM → low 档（0.80–0.95×，镜像、0.90–1.00）；见 `docs/stage7-high.png` / `docs/stage7-low.png`
- [x] 2026-12-27：Stage 8 程序化双人卡通骨骼舞（不用视频生成额度，动作库 `plugin/lib/moves.json` 随插件分发、所有用户同一套）—— 以根目录 `人物跳舞素材/` 两张卡通人像为角色基础（DeepSeek 蓝发卫衣吉祥物 + OpenAI 银头盔角色，参考裁剪图 `docs/ref-deepseek-mascot.png` / `docs/ref-openai-mascot.png`）：左边蓝发角色正向、右边银盔角色水平镜像，同一套动作跳双人舞；**街舞 Hip-hop 14 段 + 芭蕾 Ballet 14 段**，每段 2–4 拍、由 3–5 个关键帧姿态（`base/bounceDown/wide/upV/crouch/lungeR/lungeL/clap/…`、`stand/plie/tenduR/arabR/attR/passeR/releve/glissR/saute/…`）组成，边界姿态共用同一姿态库；`rigStep` 用宿主 tempo 快照做「下一拍相位纠偏」的连续拍点时钟，动作按整拍切换、切换时 0.5 拍 smoothstep 从上一帧真实姿态过渡（衔接顺滑）；BPM 分档选舞种：≥120 → 街舞、≤100 → 芭蕾、中间保持当前（免来回跳）；角色画在 `#wcds-dancer` canvas（插在频谱 canvas 之前 → 频谱柱在角色之上），恒定 `opacity 0.40`（不做闪烁），底部居中 Q 版尺寸 `min(H*0.40, W*0.24)` 不挡正文；无声音 1.5s 淡出；`dance.json` 的 `default` 设为 `"rig"`（宿主 `pickFallbackDance` 返回 null，不再下放兜底视频；想回视频舞段把 default 改回 clip id 即可）；`/moves` 由宿主 `index.js` 提供；控制浮层新增 `🕺 舞蹈：开/关`。另外把 `paint` 拆出 `drawFrame`，150ms 后台定时器在 rAF 停摆（窗口被遮挡）时也重绘频谱柱。实测桌面端：148 BPM → 街舞档（`hh-toprock/hh-armpush/hh-bounce/hh-point…` 轮换，conf 0.74–0.80）；92 BPM → 芭蕾档（`bl-arabesque/bl-chasse/bl-attitude/bl-portdebras…`，conf 0.68–0.87）；见 `docs/stage8-high.png` / `docs/stage8-low.png`
- [x] 2026-12-27：Stage 9 AI 双人舞视频（即梦 Seedance，角色形象与参考图一致）—— 即梦插件账号为非会员（100 积分：40 当天 23:59 过期 + 60 到 2027-01-10），Seedance 2.5/2.0 mini/2.6、Wan、Vidu、HappyWan 等全部视频模型询价返回 5006「需要 VIP 会员」，与积分多少无关；唯一非会员可用的视频模型是 **`seedance_pro_fast`（即梦 Seedance 1.0 Fast，720p）**，只支持单张首帧图 + t2v。路线：先用非会员可用的 **Seedream 5.5（1.5K，0 积分）** i2i 引用两张角色参考图（`docs/ref-deepseek-mascot.png` / `docs/ref-openai-mascot.png`）生成 16:9 双人并排站立首帧 `docs/duo-first-frame.png`，再用 Seedance 1.0 Fast `first_last_frame`（首帧=合影）各生成 10s / 720p / 60fps 两段：**`duo-hiphop`**（双人街舞：bounce、rock、wave、指天、侧弓步、击掌、转身）与 **`duo-ballet`**（双人芭蕾：plié、port de bras、relevé 旋转、arabesque、双臂高举），每段 20 积分共花 40 积分（当天过期的那 40）；两段都经 ffmpeg `delogo` 去掉角标水印、转 30fps 1280×720、`crf 24` 去音轨压到 2.7MB / 3.1MB，随仓库放在 `plugin/assets/dance/`（同时拷到 `~/.dsh/wcds-dance/clips/`），`wcds-dance.mjs add --style hiphop|ballet --opacity 0.15` 登记并自动切出 5 个动作单元（含 p0/p1，沿用 Stage 7 姿态匹配踩拍选段）；新增 `--style` 舞种标签与 `default: "auto"`：宿主 `runDanceMatch` 按实时 BPM 分档（与 rigPickStyle 同口径：≥120→hiphop、≤100→ballet、100–120 或未测准保持当前）挑同舞种的舞段，播放途中节拍换档或 BPM 测准后会换舞段；同时 `default:"rig"` 仍可切回程序化骨骼舞。实测桌面端（系统输出音源）：148 BPM → `duo-hiphop`（opacity 0.15、playing、rig 隐藏）；92 BPM → `duo-ballet`（5.5s 左右 BPM 测准后自动从街舞切到芭蕾，rate 0.82）。见 `docs/stage9-hiphop.png` / `docs/stage9-ballet.png`
- [x] 2026-12-27：Stage 10 规划 —— ① 查明 **豆包客户端「AI 创作 → 视频」** 可用：Seedance 2.6/2.6 Flash/2.5/2.5 Flash/2.0/2.0 Fast/2.0 Mini、比例可选（含 16:9）、时长滑块 4–15s、「+」可加本地参考图/视频；3800 积分在这个入口用，工作模式对话内 `video_generation` 工具仍报「免费视频额度已用完」（两个额度池）。② 检索整理 **街舞 Hip-hop（律动/Old School/New School/Popping/下地/连接步 6 层约 70 个动作）+ 芭蕾 Ballet（姿态/把杆/连接步/跳/转/表演 6 层约 55 个动作）** 的动作词典，并给出「额度有限时先做深」的 15s 动作采集分镜（街舞 B/C/D/E、芭蕾 B/C/D/E 各 5–6 个动作 + 可直接粘贴的提示词），全部写入 `docs/move-library.md`。③ 待办：同 style 多 clip 的「单元池」跨片段组合（Stage 10 代码升级）
- [x] 2026-12-27：Stage 10 **按拍组合引擎（客户端）** —— `plugin/lib/client.js`：① 同 `style` 的所有舞段 units 合并成「单元池」（`buildDancePool`，每个单元带来源 `clipId/url`），跨片段选段时自动切 `<video>.src` 并定位到 `unit.start`；② 每首歌专属随机种子（已识别歌 `songId|style|BPM` 确定性 → 同一首歌路线固定；未识别歌加时间盐 → 不同歌/不同次不重样），`mulberry32`；③ 踩拍等待从 ≤320ms 放宽到 ≤420ms（宁可比音乐慢半拍也不抢拍），且允许在拍点上先停顿等拍；④ `S.danceSeq` 暴露 `seed / poolClips / switches` 便于验证。实测：临时复制一个 `duo-hiphop-b` 进池 → `pool=10, clips=[duo-hiphop, duo-hiphop-b]`，20 秒内 10 次换段、跨片段切换 2 次（`sw=2`）、多次 `pend` 等拍命中；测试副本已清理（`dance.json` 恢复原样）
- [x] 2026-12-27：Stage 10 **新增两段 AI 动作素材进池** —— `plugin/assets/dance/duo-hiphop-b.mp4`（街舞 B 段：Running Man / Cabbage Patch / Roger Rabbit / Kick Ball Change / Happy Feet，10s 5 units）与 `duo-ballet-b.mp4`（芭蕾 B 段：demi-plié / tendu / jeté / rond de jambe / développé / grand battement，10s 5 units），即梦 Seedance 1.0 Fast 生成（各 20 积分，剩 20），去水印 1280×720 30fps，`wcds-dance.mjs add --style` 入池 → **hiphop 池 10 units（2 片段）、ballet 池 10 units（2 片段）**。实测：148BPM → 街舞池 `clips=[duo-hiphop, duo-hiphop-b]`；92BPM → 芭蕾池 `clips=[duo-ballet, duo-ballet-b]`，跨片段切换 2 次（`sw=2`），截图 `docs/stage10-hiphop-b.png`、`docs/stage10-ballet-b.png`。**豆包 PC 端「AI 创作 → 视频」实测仍走豆包工作对话的 `video_generation` 工具，报「免费视频额度已用完」，3800 积分未在此入口生效**。
- [x] 2026-12-27：Stage 10 文档 —— 新增 `docs/ai-video-brief.md`（给外部 AI 视频模型如 Gemini/Veo 的交接说明：背景一句话 + 参考图清单 + 通用角色/场景设定块 + 街舞B/C/D、芭蕾B/C 的英文提示词 + 验收清单）；核实豆包 3,800 额度为「订阅与额度管理 → 免费体验 活动赠送额度（12/30、12/31 到期）」，属豆包 App/网页 AI 创作额度池，PC 端豆包工作客户端内 AI 创作走的仍是 `video_generation` 工具（免费视频额度已用完），两池不通
- [x] 2026-12-27：Stage 11 **街舞 C 入池（豆包 Seedance 2.0，用户网页端 3800 活动额度生成）** —— `豆包动作视频/生成指定风格街舞视频.mp4`（1280×720 24fps 10.08s，左上/右下交替换位「豆包AI生成」水印）→ ffmpeg 双 delogo（40,28,215×62 / 1060,632,200×58）+ fps30 + crf24 + -an → `plugin/assets/dance/duo-hiphop-c.mp4`（2.06MB）→ `wcds-dance.mjs add --style hiphop --opacity 0.15` → 5 units；实测 148BPM：hiphop 池 **15 units / 3 clips**（duo-hiphop, duo-hiphop-b, duo-hiphop-c）、跨片段切换 sw=1，截图 `docs/stage11-hiphop-c.png`。新增 `docs/doubao-video-prompts.md`（剩余街舞 D/E、芭蕾 C/D/E 的豆包中文提示词）。
- [x] 2026-12-27：Stage 12 **用 GUI 自动化在 Chrome 豆包网页版批量生成 + 下载**（omni_device_use）：AI 创作页 → 视频（Seedance 2.0 Fast，16:9，10s）→ 上传 3 张参考图 → 发提示词 → 对话里回「确认，开始生成」→ 约 2–3 分钟出片 → 视频预览点「保存」直接下载到 ~/Downloads。本日跑出 2 段：`街舞D-机械卡点.mp4` → `duo-hiphop-d`（Popping：Robot/Pop/Tutting/Lock，5 units，style hiphop）；`芭蕾C-流动连接.mp4` → `duo-ballet-c`（Chassé/Glissade/Pas de bourrée/Échappé，5 units，style ballet）。两段水印位置与 C 相同（左上 40,28,215×62 / 右下 1060,632,200×58 delogo + fps30 + crf24 + -an）。实测：hiphop 池 **20 units / 4 clips**、ballet 池 **15 units / 3 clips**（92BPM 跨片段 sw=1）。**顺手修 client.js bug**：`/status` 初始化 `danceCurrent` 时漏带 `style` 字段，导致重载后首个舞段退化成单 clip 池（补 `style: j.dance.style || ""`）。第 4 段「芭蕾 D」确认后网页返回「今日视频生成免费额度已用完」（当天共 3 次），剩 芭蕾 D / 街舞 E / 芭蕾 E 待续。
- [x] 2026-12-28：Stage 13 **补齐街舞/芭蕾动作池（各 5 片段 · 25 单元）** —— 仍用 Chrome 豆包网页版「AI 创作 → 视频」对话（`doubao.com/chat/38462264261888770`，对话内已带 3 张参考图）逐段生成，本轮 3 段：`芭蕾D-旋转大跳.mp4` → `duo-ballet-d`（Pirouette/Chaînés/Piqué arabesque/Grand jeté，5 units）；`街舞E-下地旋转.mp4` → `duo-hiphop-e`（C-Walk/6-step/Baby Freeze/起身转身，5 units）；`芭蕾E-表演谢幕.mp4` → `duo-ballet-e`（Cambré/Penché/Pas de chat/Révérence，6 units）。三段均走同一管线：双 delogo 去「豆包AI生成」水印（左上 40,28,215×62 / 右下 1060,632,200×58）+ fps30 + scale 1280:720 + crf24 + -an → `plugin/assets/dance/` → `wcds-dance.mjs add --style hiphop|ballet --opacity 0.15` → `curl 127.0.0.1:7891/ctl?reload=1`。实测（桌面端，系统输出音源）：148BPM → hiphop 池 `[duo-hiphop, -b, -c, -d, -e]` **5 片段 / 25 units**、sw=1；92BPM → ballet 池 `[duo-ballet, -b, -c, -d, -e]` **5 片段 / 26 units**（截图 `docs/stage13-full-pools.png`）。当天每日免费额度 3 次已用完，街舞/芭蕾 A–E 各 5 段全部就位；新舞种（K-pop / 民族舞 / 伦巴）待后续再开。
- [x] 2026-12-28：Stage 14 **衔接丝滑：双 video 双缓冲 + 速率锁拍（不再冻结等拍）+ 舞种切换滞回/边界切换** —— `plugin/lib/client.js`：① 前台 `#wcds-dance` / 后台 `#wcds-dance-b` 双缓冲：每个动作单元一开始就预选下一段——同片段内物理连续 → 直接接着播（不 seek、不换元素）；跨片段 / 同片段跳位置 → 后台提前 `load()+currentTime=u.start` 就位，边界一到直接交换前后台（不重新 load、无黑帧、不停顿）；② 原来「下一拍 ≤420ms 就 `pause()` 定格等拍」→ 改成 `beatRate()` 按 `msToNextBeat()` 算速率，让本段正好在拍点上结束（速率在 0.82–1.30 内生效），不再冻结；③ 舞种换档不腰斩：宿主 `runDanceMatch` 加滞回（新舞种要稳定 2.5s 且距上次切换 ≥6s 才下发新舞段），客户端收到新舞段先预载到后台、等当前动作单元跳完在边界上换上来（`dancePendingSwitch`）。实测（桌面端，系统输出音源）：148BPM 连播 42s：`seq.slow=0`、sw=8，前台元素起播后 **0 次 `waiting`、0 次 `seeking`**（所有 load/seek 都发生在隐藏的后台元素上）；30ms 采样 30s 可见期 **≥60ms 停顿 0 次**；148→92BPM 中途换曲：BPM≤100 后约 4s 宿主才下发芭蕾段，客户端收到后 0.8s 内在当前单元边界切到 `duo-ballet-e`（先 `pending switch` → 边界 swap）。截图 `docs/stage14-smooth.png`。⚠️ 改 `index.js` 后需重启桌面端 App（本轮已重启并带 `--remote-debugging-port=9222`），只改 `client.js` 用 `cdp-eval reload` 即可。
- [x] 2026-12-28：Stage 15 **换片段「像网页刷新（人物先消失再加载出来）」的根治：溶接过渡 + 任何路径都不再空白** —— `plugin/lib/client.js`：① `crossSwap()` 溶接：交换前后台后约 240ms 内旧画面（停在最后一帧）按 (1-k) 淡出、新画面按 k 淡入（`S.danceFade`，danceTick 逐帧驱动），两张互补 → 旧画面不会瞬间消失、新画面不会硬切进来，观感是柔和溶接而非换页；② 慢路径（兜底跨片段/首次切/换歌）也改成「旧画面留在前台，新片段先加载到后台元素，`loadeddata` 后再溶接交换」，不再把前台的 `src` 换掉导致空白；③ 后台预载若碰上正在淡出的旧元素 → 等溶接结束（≈280ms）再 load，不把淡出画面清空。实测（桌面端）：148BPM 连播 28s：871 帧呈递（p50 34ms / p95 36ms / max 69ms / **>100ms 0 次**），溶接 6 次，期间新旧两元素不透明度之和恒为 **0.150**（min 0.150 / max 0.150，总透明度不变亮不闪）；148→92BPM 中途换曲：`pending` → 单元边界 `duo-hiphop-e#24` → `duo-ballet-e#25` 溶接切入，sum 0.149–0.150，>100ms 空窗 0 次。
- [x] 2026-12-28：Stage 16 **「一首歌只跳一种舞、一支舞跳完再换」——同一首歌里芭蕾/街舞来回跳 + 片段像被腰斩的根治** —— `plugin/lib/index.js`：① 判舞种不再看瞬时 BPM（实测同一首歌内节拍估计在 89–168 之间抖，92 的三连音/倍拍会被读成 122、153，一跨 100/120 阈值就换舞种），改成**最近 12s 有效 BPM 快照的中位数**（≥8 个快照才出中位数；≥120→街舞、≤100→芭蕾、中间档维持当前舞种；停歌/重载清空历史）；② 舞种换档的「稳定 3.5s + 冷却 8s」滞回保留，起播 7–8s 后允许按本歌中位数纠一次舞种。`plugin/lib/client.js`：③ 同一片段里物理相连的下一段动作**无条件顺着跳**（不受 tempo 能量档过滤、不做姿态挑选）→ 一支舞从落点一路跳到片尾；④ 只有到了片尾才换片段，且换到**另一支**（避开最近跳过的 3 支，5 支同舞种片段轮着上，不在同一首歌里反复重播同一支）；⑤ 舞种切换（`pendingSwitch`）也**等到当前这支舞跳到片尾**才溶接切入（`hasContiguousNext()` 判断），任何情况下都不再腰斩片段；同舞种的换片段请求直接忽略（池子里本来就有该舞种全部片段）。实测（真实歌曲，QQ音乐系统输出源，连播 70s + 60s + 45s）：宿主舞蹈切换 **0 次**（同一首歌中位数在 97.9–147.5 间波动仍锁定街舞）；片段按 `duo-hiphop-e → a → b → c → d …` 轮换、每支从落点顺跳到片尾；45s 1370 帧 p50 35ms / p95 36ms / max 69ms / **>100ms 0 次**，6 次溶接新旧不透明度之和恒 **0.150**；片段中段注入假「待切芭蕾」→ 先续跳 `#13→#14` 到片尾才溶接切到 `duo-ballet-d#15`（延迟 2.6s，不腰斩）；离线用实采 BPM 序列回放：整首只切 1 次（节奏真的掉到 91 并持续后）。

- [x] 2026-12-28：Stage 17 **P0 四件套：换歌边界检测 + 内置动作库 + 设置面板 + 歌曲专属路线（v0.1.0 初版 demo 就绪）** —— ① **换歌边界检测**（`plugin/lib/index.js`）：歌单连续播放时 12s BPM 中位数要拖 10–20s 才翻档。现在 `tempoOnFrame` 检测两种边界：两首之间 ≥1.2s 的安静间隙（换播放器等）、或无缝连播时连续 5 个快照（≈2.5s）偏离旧中位数 >28% 且彼此 ±12% 内一致 → 清空中位数历史、记 `songBoundaryAt`，并在换歌后头 20s 把中位数门槛降到 6 个快照（≈3s）、稳定/冷却缩到 2.0s/2.2s → 离线仿真：`148→92→148` 每首都 +2.0s 识别边界、+4.5s 完成舞种切换；`92→1.8s 静音→148` 边界后 +4.5s 切完；用真实歌曲抖动序列回放不误报边界。② **内置动作库**（`plugin/assets/dance/manifest.json` + `loadDances` 合并）：街舞 5 段 + 芭蕾 5 段（51 单元）随插件分发，同 id 以用户登记优先；实测把 `dance.json` 移走后 `reload` → `builtinDances=10`、`/dance/duo-hiphop-c` 200 OK；恢复后 13 条、`builtin=0`。③ **⚙ 设置面板**（`plugin/lib/client.js`）：右下角新增「⚙ 设置」，含舞蹈透明度滑杆 0.05–0.30（localStorage 记忆，覆盖素材 0.15）与舞种模式 自动/只跳街舞/只跳芭蕾（`/ctl?style=`，宿主写 `prefs.json`、`/status.stylePref` 同步；手动选舞种立即切段）。实测点开面板→拖到 0.22→视频层 opacity 变 0.22、ls 记住；选「只跳芭蕾」→ 宿主立刻 `duo-ballet-b`，客户端等当前片片段尾溶接切入；恢复 auto 正常。④ **歌曲绑定验证**：`wcds-dance.mjs bind --song /tmp/wcds-bpm-148-long.wav --dance duo-hiphop` 生成 1320 帧指纹 → `/status.danceSongs` 出现 → `unbind` 后清空（同歌同路线、不同歌不同路线）。回归（真实歌曲 30s）：1840 帧 p95 36ms / max 55ms / >60ms 0 次，4 次溶接和恒 0.149–0.150；`package.json` 版本升到 **0.1.0** 并把 `assets/dance/*`、`tools/wcds-dance.mjs`、`lib/tempo.js` 加入 `files`。

- [x] 2026-12-28：Stage 18 **动作库扩容：街舞 F–J + 芭蕾 F–J 共 10 段（各舞种 10 片段 · 51 单元）** —— 与 A–E 区分的新覆盖：街舞 F House 律动（Jacking/Loosening/Sidewalk/Heel Toe Twist）、G Krump 狂派（Chest Pop/Arm Swing/Stomp/Point）、H Gliding+Isolation（Moonwalk/Side Glide/Body Wave/Chest Isolation）、I 抖音爆款 2（Nae Nae/Whip/Dab/Stanky Legg，6 units）、J Locking 全套（Scooby Doo/Which-a-way/Muscle Man/Wrist Rolls）；芭蕾 F Allegro 小跳（Sauté/Changement/Soubresaut/Assemblé）、G 分腿跳（Sissonne fermée/ouverte/Ballonné/Cabriole）、H Adagio 慢板控制（Attitude/Promenade/Développé lent/Grand rond de jambe）、I 旋转进阶（Piqué/Soutenu/Attitude turn/Fouetté）、J 大跳进阶与定格（Pas couru/Tour jeté/Saut de chat/Arabesque 定格）。全部用豆包网页版同一条对话（`doubao.com/chat/38462264261888770`，图1/2/3 参考图）逐段 GUI 生成：Seedance 2.0 Mini、10s、16:9（原片 1280×720 24fps 241 帧 10.04s，同 A–E）；当日免费额度 3 次用完后提示「今日视频生成免费额度已用完，本次将消耗付费额度」→ 点「确认生成」走学生标准套餐付费额度（优先生成通道，约 2 分钟出片）；下载走后自动进 `~/Downloads` → 归档 `豆包动作视频/`。统一管线：双 delogo（40,28,215×62 / 1060,632,200×58）+ fps30 + scale 1280:720 + crf24 + -an → `plugin/assets/dance/duo-{hiphop,ballet}-{f..j}.mp4`（301 帧 10.03s，各约 2.6–3.4MB）→ `wcds-dance.mjs add --style ... --opacity 0.15` 入池 → `plugin/assets/dance/manifest.json` 扩到 20 段（内置库）→ 热重载 + 客户端重载。实测：`/status` 23 条（hiphop 10 / ballet 10 / legacy 3）；客户端 `dances=23`，**hiphop 池 10 片段 / 51 units、ballet 池 10 片段 / 51 units**；55s 实时追踪（QQ 音乐 124–149BPM，当前 `stylePref=hiphop`）片段按 `i→g→b→h→hippop→e→c→d…` 轮换、F–J 全部上过场、每支顺着单元跳到片尾、每次换片段都有 240ms 溶接（`fade=true`）；模拟新装（移走 `dance.json` 后 reload）`builtinDances=20`（10+10）、`/dance/duo-ballet-j` 200 OK、内置 manifest 含全部新 id，恢复后 23 条；`docs/doubao-video-prompts.md` / `docs/move-library.md` / `plugin/README.md` 同步，`plugin/package.json` 升到 **0.2.0**。⚠️ 当前用户本地 `prefs.json` 是 `stylePref: hiphop`、`localStorage.wcds_opacity=0.27`（12:15 设置，保留未动），要按 BPM 自动切舞种需在 ⚙ 设置改回「自动」。

- [x] 2026-12-28：Stage 18.1 **修两个线上问题（彩条全屏乱入 + 换歌边界反复误触发）** —— ① **彩条盖住皮肤**：`~/.dsh/wcds-cues/` 里还留着 Stage 3 的合成测试 cue `test-dance`（`test-dance.mp4` = ffmpeg testsrc2 彩条 + 24s 合成 `test-song.wav`）；用户真实歌曲与它的指纹相似度在 0.61–0.65 徘徊、偶尔连续 2 次 ≥0.72 → 触发 cue 全屏彩条视频（此时客户端 `S.cue` 非空，舞蹈层与频谱被它盖住）。已 `wcds-cue.mjs remove --id test-dance` 并把测试文件移到 `~/.dsh/wcds-cues-test-backup/`（`cues.json` 现为 `{"cues":[]}`），reload + 客户端重载后 `S.cue=false`、频谱与舞蹈层恢复。② **song boundary 每隔 2–5s 误触发**：`plugin/lib/index.js` `tempoOnFrame` 的 else 分支把「active 但 conf<0.45」的低置信快照也记进 `lastTempoSilentAt`，于是 conf 在 0.45 上下抖时，间隔 ≥1.2s 就被当成静音间隙 → 12s 中位数被反复清空（`bpmMedian` 归 0、`bpmHistN` 永远长不大）。改为**只有 `!snap.active` 才记静音时间**；重启 App 后 24s 采样 `songBoundaryAgoMs` 从 10s 单调涨到 32.9s 不再重置、`bpmMedian` 稳在 97.6、conf 0.93；截图 `docs/stage18-cue-fix.png`。

- [x] 2026-12-28：Stage 19 ⚠️**已撤回（0e93004）**（成片动作与参考编舞不符，见 Stage 19.2）：**咏春《我俩天下第一好》21s 编舞重制入内置库 + 歌曲片段绑定（mode:"section"）+ 通用复用（reuse）** —— ① **素材**：根目录二创 `12月8日 (2).mp4`（狗+鸡+秋景、21.22s、1280×720 30fps）切成 0–11s / 11–21.22s 两段参考视频（`豆包动作视频/咏春参考A_0-11s.mp4`、`咏春参考B_11-21s.mp4`）→ 豆包桌面端「AI 创作 → 视频」（Seedance 2.0 Fast，16:9 720p，10s）每段挂「参考视频 + 三张角色参考图（`角色参考_蓝发男生.png`=`docs/ref-deepseek-mascot.png`、`角色参考_银白机器人.png`=`docs/ref-openai-mascot.png`、`角色参考_双人合影.png`=`docs/duo-first-frame.png`）」+ 文字提示（复刻参考视频动作节拍、主角换成这两位卡通角色、纯白/浅灰白影棚、不要狗/公鸡/秋景/文字/水印）→ 对话里回「确认，开始生成」约 5 分钟出片 → 右侧预览 ⬇ 下载（`~/Downloads/卡通角色双人舞蹈视频制作.mp4`、`~/Downloads/双人舞视频重制.mp4`）。② **去水印**：两条成片都带「豆包AI生成」动态水印（在左下/右上之外跳动，实为左上框 x38–266,y28–116 与右下框 x1040–1270,y625–700 两处，且会闪现加粗粉字过渡帧）；实测两框内始终是纯背景（无非水印帧 std≈3–9，无角色进入）→ 逐帧对两框做左右边缘均值线性插值填补（numpy 脚本，241 帧/条）→ 拼图复核无残影。③ **拼接对齐**：A 段 10.04s→拉伸到 11.00s、B 段 10.04s→拉伸到 10.223s，各自对齐参考时间轴（24fps，1280×720，crf20，-an）→ `plugin/assets/dance/duo-yongchun.mp4`（509 帧 / 21.21s / 6.9MB）；接缝在 11.0s（参考片运动低谷帧），两份成片同为白底影棚+同一对角色。④ **入池**：`wcds-dance.mjs add --reuse` 切 10 个动作单元（0–1.33 / 1.33–3.67 / 3.67–5.83 / 5.83–8.25 / 8.25–10.67 / 10.67–13.08 / 13.08–15.21 / 15.21–17.46 / 17.46–19.38 / 19.38–21.21）→ 写入内置 `plugin/assets/dance/manifest.json`（第 21 段：style 空、opacity 0.15、reuse:true）→ 移除 `~/.dsh/wcds-dance/dance.json` 里指向 `/tmp/.../placeholder-21s.mp4` 的占位条目（备份 `dance.json.bak-stage19`），由内置条目接管。⑤ **代码侧（本轮前半）**：`plugin/lib/index.js` 新增 `mode:"section"`——参考指纹=歌里那一小段（`songs/yongchun-dj.fp.json` 318 帧 15fps），3s 滑窗每秒匹配、连续 2 次 ≥0.80 且 pos 每次前进 15 帧才触发，命中后按 `alignSec` 起播（`showDanceClip(..., {mode:"section", alignSec})`），到达指纹末尾 `atEnd` 或失配即释放回兜底舞段；`dance.json` 里 `songs.yongchun-dj = {dance:"duo-yongchun", mode:"section", threshold:0.8, durationSec:21.22}`。`plugin/lib/client.js` 新增 `syncSectionDance()`（后台预载片段→`onloadeddata` 按 `align+补偿(≤1.5s)` seek 后 1× 播放到片尾定格，不参与单元池/不循环）+ `buildDancePool()` 把 `reuse:true` 片段并进同舞种主池（放别的歌也能轮到它）。`plugin/tools/wcds-dance.mjs` 新增 `--reuse`、`--mode section`、bind 时校验内置 manifest 舞段 id。⑥ **实机验证**（`source=system` + `afplay` 参考音轨，Harness 窗口前台）：t≈3.2s 分数 0.73 → t≈4.0s 0.92 连续命中 → 状态 `dance.mode=section song=yongchun-dj align=4.2 fallback=false opacity=0.15`；客户端 `sectionPlay={clipId:duo-yongchun, align:4.2, loading:false}`，播放到 `currentTime=21.21` 停在片尾；音轨结束后宿主释放 → 回落 `duo-hiphop-b`（fallback）；客户端街舞池 11 段含 `duo-yongchun`（10 街舞 + 咏春复用）。⚠️ 若把 Harness 窗口切到后台（`document.hidden=true`），Chromium 会把舞蹈视频暂停、`danceSongAlign` 不再推进（已知未处理）。

- [x] 2026-12-28：Stage 19.2 **咏春舞段改用用户其他平台成片重制并接入（替换被驳回的 Seedance 版）** —— ① **素材**：根目录 `视频生成与检查交付.mp4`（用户在其他平台生成，1280×720 / 24fps / 15.04s，白底、两位正确卡通角色）。逐时点参考/新片对照拼图确认新片是整段 21s 编舞被匀速压缩成 15s → **匀速线性拉伸 15.04s→21.208s（×1.4113）**，509 帧 / 1280×720 / 24fps / crf20 / 无音轨 → `plugin/assets/dance/duo-yongchun.mp4`。② **去水印**：新片水印为白字灰描边「豆包AI生成」，位置带漂移、分 4 段循环在右下/左上角（含花屏过渡帧，间隙帧干净）；模板 NCC 因白字过曝不可用 → 角框内与边框连通的类背景像素用框外干净背景做行/列线性插值覆盖，头发压框的 154–172 帧只在角色像素内做 Laplace 扩散修补（`clean_wm9.py`）；15% 透明度下无可见残影。③ **入池**：`wcds-dance.mjs add --dir` 切 11 个动作单元（能量 0.45/0.66/0.97/0.91/0.57/1/0.67/0.69/0.72/0.64/0），内置 `manifest.json` 追加第 21 段（`style:""`、`opacity:0.15`、`reuse:true`）。④ **绑定**：`wcds-dance.mjs bind --song ref.wav --dance duo-yongchun --id yongchun-dj --mode section --threshold 0.8` → 318 帧/21.22s 指纹。⑤ **实机验证**：`ctl?reload=1` 后 `/status` `builtinDances=1`、总 24 段、`danceSongs=[yongchun-dj]`；`source=system` + `afplay`：t=4.2s 分数 0.935 命中 → `dance=duo-yongchun mode=section songId=yongchun-dj alignSec=4 fallback=false`，t=21.2s 音轨结束回落 `duo-hiphop-e`。⑥ 第一版 Seedance 2.0 Fast 路线（提交 `9221e78`）被用户驳回并已撤回（`0e93004`），`docs/move-library.md` Stage 19 节与 `docs/doubao-video-prompts.md` 已改写/标注为历史存档；`plugin/package.json` 升到 **0.3.1**。

- [x] 2026-12-28：Stage 19.3 **修咏春片段模式「舞蹈卡住不动」** —— 现象：放别的歌时偶发伪命中 section 后，一次性对齐视频播到片尾定格、永不换段。根因：进入 section 后释放只看「分数 < 阈值−0.12 持续 4s」或「窗口滑到指纹末尾」，而普通歌随机匹配分常在 0.70–0.85 徘徊且 pos 乱跳、到不了末尾 → 永远停在 section。修法（`plugin/lib/index.js`）：① 片段模式**按时间封顶**——`对齐起点 + 已过时间 ≥ durationSec−0.05`（对齐视频应播到片尾）立刻释放回兜底舞段；② 播放中校验**匹配位置随时间前进**（期望 pos0 + 已过秒数×15，偏离 >18 帧记 miss，连续 4 次判定对齐丢失释放）；③ 正常跳完后冷却从 12s 缩到 **1.5s**（`SECTION_COOLDOWN_MS`），旋律循环时下一遍开头能马上重新对齐，贴片尾（剩 <1.5s）不起跳；④ `yongchun-dj` 阈值 0.8 → **0.84**（真匹配全程 0.88–0.94，普通歌最高 0.75–0.85；`dance.json` 备份 `.bak-stage19.3`）；⑤ `/status` 加 `danceSongPos` 调试字段。验证（重启 Harness 加载新宿主代码后）：单遍 ref.wav 4.2s 命中 align 4.13（0.896，pos 每秒 +15）→ 21.2s 释放回落；循环 3 遍 → 4.2s 命中 align 3.93 → 21.7s 释放 → 25.8s 第二遍命中 align 4.67 → 42.9s 释放 → 47.0s 第三遍命中 align 4.47，全程不再定格。`plugin/package.json` 升到 **0.3.2**。

- [x] 2026-12-28：Stage 20 **音乐/舞蹈启停门控（修「音乐暂停了舞蹈还在跳」+ 三问设计落地）** —— ① **根因**：宿主判「有声」只看裸 rms ≥ 0.05（mic），实测用户暂停时麦克风里的空调/风扇低频底噪 rms≈0.055–0.060 一直过线 → `lastLoudAt` 永远刷新 → `musicOn` 恒真 → 舞蹈连播 35 分钟；② **音乐活跃度**：改成 `bands[24..56)`（≈320Hz–7kHz）均值 `musicLevel` + 滞回门限 `MUSIC_LEVEL_ON`（mic on 0.125 / off 0.10；system on 0.05 / off 0.03；实测 mic 静音底噪 p99=0.085、mic 收音乐 0.15–0.23、system 音乐 0.55），保持 `MUSIC_HOLD_MS=1200`，节拍跟踪 `isActive` 改读同一门控（暂停时静音边界也能触发）；③ **暂停**：没音乐 1.2s → 宿主 SSE `dance{type:"pause"}`，客户端淡出并暂停视频、保留 `danceCurrent` 与编排进度；停乐超 `DANCE_PAUSE_KEEP_MS=10s` 才 `clearDance("silence-long")` 彻底收掉；④ **切歌/恢复**：静音恢复（暂停/切歌）`resume{restart}` → 客户端 `restartDanceNow()`：单片段池（天下第一好 Dancing Only）回片头单元 0、多片段池换新种子新路线；连续播中 BPM 跃迁边界 SSE `restart` → `restartDanceAtBoundary()` 只把预载的下一单元换成新起点，当前单元跳完在边界溶接（不腰斩）；`pickNextUnit` 加 `forceRestart` 分支（跳过物理连续）；⑤ **初始化**：静音时舞蹈不显示；页面刷新/SSE 重连读 `/status.dance.paused` 不抢显示，等 resume；`🕺 舞蹈` 开关（rigOn）现在同时控制视频舞段显隐；⑥ **实测**：重启 Harness（`--remote-debugging-port=9222`）后 CDP + `/status` 验证：mic 静音时 `musicLevel≈0.075 act=false dance=None`；`afplay ref.wav` 起播 → `duo-yongchun` 起跳（op 0.3、playing）；停乐约 1s 后 `pause` → 淡出、`elPaused=true`、`paused=true`；3s 内恢复 → `resume restart` → `t=0.2 idx=0` 回片头；长静音 10s 后 `stop` 清空；mic 下音乐 0.15→0.23 波动不再误暂停。`plugin/package.json` 升到 **0.3.4**。
- [x] 2026-12-28：Stage 21 **修「选了只跳街舞却一直重复天下第一好、21 秒片段还播不全」（v0.3.5）** —— 根因①（卡死）：客户端 `syncDance()` 在 `S.danceClipId === d.id` 时无条件清 `S.dancePendingSwitch`。天下第一好跳出中途切只跳街舞时，新舞段先挂进 pending（等片尾再换）；若这期间来一次 `resume`（麦克风电平抖动等）或误触 🎵/🕺 开关、或暂停时宿主已经换舞段（`play` 事件 `paused=true`），`S.danceCurrent` 被回退成旧片段，下一次 `syncDance()` 命中早退分支把 pending 清掉 → 客户端永远循环旧片段，宿主已是 `duo-hiphop` 也不会再重发 → 界面显示「只跳街舞」实际跳天下第一好。根因②（播不全）：单片段池（`singleClip`）吃「换歌边界 restart」→ `forceRestart` 在下个单元边界被拉回片头单元 0；残响静音恢复/BPM 跃迁误判都会让它 21s 中途/前半段被腰斩回开头。修复（`plugin/lib/client.js`）：① SSE `play` 视为权威指令先清掉旧 pending；`syncDance()` 的 `!want`（暂停/关闭）不再清 pending；`danceClipId===d.id` 早退分支仅在「pending 就是当前段或为空」时才清 pending，并保证预选器把 switch 排上；空闲/恢复时若挂着 pending 则直接以 pending 新舞段为准；② `restartDanceNow()` 优先采纳 pending，校验 `seq.clipId === d.id`，不属于当前舞段则丢弃旧编排交给 `syncDance()` 直接切；③ `restartDanceAtBoundary()` 对 `singleClip` 直接忽略（单支舞与歌无关，不被换歌边界打断）；④ `stop` 事件一并清 pending。**实测**（CDP + `/status` 逐秒轮询）：场景 B「天下第一好起跳 → 停乐 3s 暂停→ 暂停期间切只跳街舞 → 恢复」修复前客户端 `clip=duo-yongchun/seq=yongchun` 循环 26s 不切（host 已是 `duo-hiphop`），修复后恢复第 1 秒即 `duo-hiphop/hiphop`（51 单元 10 片段）并按池轮换；场景 A「播到第 7s 切只跳街舞」仍按设计跳完 21s（t=0.85→20.66）后在单元边界溶接到街舞、不腰斩；场景 C「单片段期间连发 3 次 `restart`」t 从 0 连续走到 20.66→21.2 自然回卷，无中途回片头。`plugin/package.json` 升到 **0.3.5**。

- [x] 2026-12-28：Stage 22 **修「片段只闪几帧/一两秒就消失换下一个」（天下第一好 only 与街舞模式都有）** —— ① **根因 A（宿主门控抖动，主因）**：Stage 20 用逐帧瞬时 `musicLevel` + 1.2s hold 判「音乐在不在」，真实歌曲的轻段/间奏或外放音量偏低时 `musicOn` 1~3s 一来回地跳：每次掉线 → `dance pause`（客户端淡出定格），回来 → `resume{restart}` → 天下第一好回片头 / 街舞重新 roll 路线换片段 → 观感就是「一个片段只出现几帧/一两秒就消失、切下个片段」。CDP 页面内事件日志实测（低音量 -v 0.25 + mic）：7s 内 pause/resume/restart 各穿插出现，dance 可见窗口只剩 0.8~2s。② **根因 B（客户端单片段 resume 双重启）**：`restartDanceNow()` 单片段分支 `resetSeqForNewSong` 置了 `forceRestart` 后没消费，紧接着 `prepBack→pickNextUnit` 又按 forceRestart 再挑一次片头单元 → 片头单元（0–1.46s）一跳完就被 `swapToBack` 拉回 0.0 重播（实测 t=1.35 → 0.13）。**改动**：宿主 `plugin/lib/index.js` 门控加四层抗抖：`MUSIC_SMOOTH_TAU=0.45s` EMA 平滑、mic 自适应底噪 `musicNoiseFloor`（只在无声时缓慢学习，夹 0.01–0.10，门限 `max(base, nf+0.045/nf+0.022)`，底噪高时不会把底噪当音乐、底噪低时对轻音乐更宽容；base 调为 mic on/off=0.115/0.085）、去抖 `MUSIC_GATE_ON_MS=400 / OFF_MS=900`、`MUSIC_HOLD_MS` 1200→2400（真实停顿约 3~4s 后淡出）；客户端 `plugin/lib/client.js` 单片段 `restartDanceNow` 先 `seq.forceRestart=false` 再 apply+prepBack。**实测**（重启 Harness + 页面内 200ms 状态/SSE 事件日志）：低音量（-v 0.25，旧版 7s 内多次 pause/resume）连续 16s 播放 0 次 pause，yongchun idx0→10 / t 0→19.9s 连续播满，停乐后约 4s `pause` 淡出；恢复 `resume restart` 后 idx0→4 / t 0→7.8s 连续（不再 1.46s 处双重启）；正常音量街舞 24s：无 pause/resume 抖动、单元 2~2.4s 正常轮换（idx37→38→39→46→47→48→49→50→40→41→42→43→44），停乐 5s 后 `pause`。`plugin/package.json` 升到 **0.3.6**。
- [x] 2026-12-28：Stage 22.1 **修 Stage 22 残留「静音时门控关不掉 / 停乐后舞蹈不退」** —— 实测发现两点：(a) helper `auto` 源旧条件 `sysRms < 0.004 && micRms > 0.05` 才切 mic，系统输出稍有残留/提示音就一直停在 `system` 源，宿主拿不到 mic 底噪、门限又低（system off=0.03）→ 停乐 6s 门控仍 True；(b) 宿主收到任何非 mic 帧就把 `musicNoiseFloor` 清零，auto 源来回切时刚回 mic 门限骤降。**改动**：`plugin/native/macos/wcds-audio.swift` auto 改按中高频段电平切源（`(sysRms < 0.02 || sysLvl < 0.06) && micLvl > 0.075` → mic），`plugin/lib/index.js` 切 system 不再清底噪、新增「gate 开着但平滑电平连续 ≥4.5s 低于 on 门限 → 慢学底噪」防噪声卡在 ON、`/status` 增加 `musicSmooth / musicNoiseFloor` 诊断字段。**实测**（正常音量外放 ref3 + 页面日志）：起播 0.7s 门控开 → 天下第一好 idx0→10 / t 0→20.4s 连续播满、0 次 pause；停乐 → 门控 2.2s 关、3.4s 客户端 `pause` 淡出；恢复 → `resume restart` 从 idx0 连播 14s 不双重启；再停 11s 后 `stop` 收掉。街舞 16s：起播 2.4s 一次 `restart`，无 pause，停乐 4.4s 后 `pause`。`plugin/package.json` 升到 **0.3.7**。
- [x] 2026-12-29：Stage 23 **K-pop 舞种（11 段 Google Flow 素材）入内置库 + 设置面板新增「只跳 K-pop 编舞」+ 跨片段进场改从片头** —— ① **素材**：根目录 `kpop/` 下 11 段 8s 双人 K-pop 转 30fps / 1280×720 / crf20 / 无音轨（Google Flow 原片有 AAC 音轨、24fps），按内容命名 `duo-kpop-a…k`（a 女团刀群 / b 男团力量 / c 甜心手势 / d 复古 Disco / e 腰胯律动 / f 洗脑手势舞 / g 队形齐步 / h 芭蕾融合 / i 抒情慢舞 / j 舞台谢幕 / k 元气弹跳）；**f 段 0.5–3.5s 有 AI 画出的「窗框」矩形伪影（窗框手势被画成了实体边框），裁掉前 3.85s 取 3.85–8.0s（4.1s）**；其余 10 段完整 8s。`wcds-dance.mjs analyzeUnits` 最短时长从 5s 放宽到 3s（4.1s 的 f 段才能切出 2 个单元进池），11 段共 42 个动作单元写入 `plugin/assets/dance/manifest.json`（总舞段 21→32）。② **舞种选项**：宿主 `index.js`（prefs 读取 / setStylePref / `/ctl?style=` 校验）与客户端 `client.js`（status 同步 / localStorage / setStylePref 文案 / 设置面板 `<option>`）都加 `kpop`，选项文案「只跳 K-pop 编舞」；`auto` 分档仍只走 hiphop/ballet（`pickFallbackDance` 的 styled 过滤限定这两类），K-pop 只在显式选择时进池。③ **修观感回归（K-pop 首测暴露）**：跨片段换舞时原来拿池子里任意单元做姿态匹配，会落进别的片段的尾巴单元（只剩 1.5~3.3s）→ 看起来又是「片段没跳完就换」。改为 `pickNextUnit` 的跨片段候选只取「另一支舞的片头单元」（按片段平均能量分档、避开最近两支），配合同片段物理连续 → 每支舞都从单元 0 顺着播到片尾。**实测**（重启 Harness，`/ctl?style=kpop` + 页面 150ms 状态/SSE 日志，外放 ref3 45s）：clip 依次 kpop-h→g→a→j→d→e，每支都从 `[0-…]` 单元开始跳满 4 个单元 8.0s，全程 0 次 pause；停乐 4.6s 后 pause；街舞播到 11.2s 切 K-pop：pending 保持，hiphop-f 播满 10.04s 片尾后边界切到 kpop-f（4.1s 整段）→kpop-e→kpop-d 各自跳满；设置面板 `<select>` 选项确认含 `kpop=只跳 K-pop 编舞`。**体积**：插件安装目录（Harness 的 node_modules 软链到仓库 `plugin/`）91M（du）/ 逻辑约 85MB：hiphop 25.5M、ballet 30.0M、kpop 23.5M、天下第一好 5.2M、代码+manifest 约 0.6M。`plugin/package.json` 升到 **0.3.8**。
- [x] 2026-12-29：Stage 24 **Voguing 舞种（9 段 Google Flow 素材）入内置库 + 设置面板新增「只跳 Voguing 编舞」** —— ① **素材识别**：根目录 `vogue/` 10 段 8s 24fps 源片按画面动作映射 A–J（A 台步开场=54911c6a / B 手部画框=3a0c44f1 / C 画框下潜=c72c4724 / D 五连 Pose=de87ca2f / E 蹲走 Duckwalk=b7c0670b / F 旋身走秀=45ed9ddc / G 手指手腕=e869a840 / H 地面造型=89ce98a7 / I 慢板后仰=56a9fd10 / J 谢幕定格=93dac49b）。② **C 段不可用（AI 道具幻觉）**：`Two_mascots_dancing_in_studio_c72c4724.mp4` 在约 1.3–5.1s 把「手在空中画框」画成叠在两人身上的实体白色矩形框（跟身体移动），1.5–2.3s 手掌还变成灰色板子；干净段只有开头 ~1.2s 和结尾 ~2.8s，切不出 ≥3s 的单元 → **本轮只入池其余 9 段**，C 已改进提示词待重新生成。③ **转码入池**：9 段 → 30fps / 1280×720 / crf20 / `-an` → `plugin/assets/dance/duo-vogue-{a,b,d,e,f,g,h,i,j}.mp4`（约 19MB），`analyzeUnits` 每段 4 单元共 36 单元写入 `plugin/assets/dance/manifest.json`（总舞段 32→41，styles 增 `vogue`）。④ **舞种选项**：宿主 `index.js` 与客户端 `client.js` 舞种校验/状态同步/localStorage/setStylePref 文案/设置面板 `<option>` 都加 `vogue`（「只跳 Voguing 编舞」），auto 分档仍只走 hiphop/ballet。⑤ **实测**（重启 Harness，vogue 连续 60s）：`b→j→f→e→d→b→g→j→a` 每支都从单元 0 顺着跳满 4 单元（8s 整支，含 g 段 0.79s 短首单元正常衔接），无中途切走、0 次 pause；街舞播到 13.4s 用设置面板下拉切 `vogue` → 当前 hiphop-j 播满到 24.0s 才在片尾切到 vogue-f(整支)→a→e→d→b；停乐 4s 内 `pause`（danceVisible=false，画面定格 + 淡出）；恢复后 `resume/restart` 从 vogue-e 片头重开整支→d（0→8s 连续）。设置面板选项确认含 `vogue=只跳 Voguing 编舞`。`plugin/package.json` 升到 **0.3.9**。

- [x] 2026-12-29：Stage 26 **P0/P1/P2 本地可做项批量交付（v0.5.0 分发候选）** —— ① **P0-1/P2-12 分发材料**：根 LICENSE(MIT)，`plugin/package.json` 补 author/repository/homepage/bugs/keywords/engines(node>=20, dsh>=0.4.0-rc.1)/version 0.5.0，`market/icons/wcds.svg` 原创图标、`docs/screenshots/{demo-playing,settings-panel}.png` 实拍效果图，`market/index.json`（git source 指向本仓库 plugin 目录，可在 GitHub Pages 发布后填入 DSH「自定义插件索引」）。② **P0-3 新机零配置验证**：`npm pack` 得 32MB/57 文件 tgz，解包后以 `WCDS_DANCE_DIR=/tmp/wcds-fresh/dance WCDS_PORT=7893` 独立起宿主（无任何已有 dance.json/prefs）→ `status=running`、`helper.mode=prebuilt`（未调用 swiftc）、`builtinDances=41`、`stylePref=auto`、5 舞种齐全，证明新机零配置可开箱运行。③ **P0-4 体积**：41 段 mp4 统一 `scale=960:540, libx264 crf28 preset slow, -an, faststart`（原文件备份 /tmp/wcds-dance-src），assets 105.7MB→30.6MB，插件 108MB→45MB（npm 包 32MB），逐文件校验帧数/帧率/时长一致（±0.08s）、SSIM≈0.984；启动资源检查确认不预加载任何舞段视频。④ **P0-5 法务提示**：新增 `NOTICE.md` 写明代码 MIT、舞蹈素材 AI 生成、角色参考图借用 DeepSeek/OpenAI 吉祥物元素仅限个人演示、公开商用建议换原创形象；README 同步。⑤ **P1-6 端口与鉴权**：`DEFAULT_PORT` 支持 `WCDS_PORT` 覆盖并保持 7891–7900 顺延；新增 `/handshake`（只对白名单 Origin 返回 `{port,token}`），带 Origin 的 `/status /stream /ctl /dance/import /dance/bind /dance/remove` 必须带本次启动随机 token（`?token=` 或 `X-WCDS-Token`），无 Origin 的本机 curl 仍可用；客户端改为顺序探测 7891–7900 握手、`nativeUrl()` 统一带 token，SSE 断开自动重新握手。实测：无 token 401、带 token 200、evil Origin 403；占住 7891 启动 Harness → 宿主落到 7892，页面自动发现并 `nativeReady=true`。⑥ **P1-7 引导/诊断/灵敏度**：首次（localStorage `wcds_onboard_v1` 未置位）弹 3 步引导（权限与采集 → 放歌测试 → 音源选择），设置面板可重看；`prefs.json` 增加 `sensitivity`（0.5–2.0，`/ctl?sensitivity=`），判定电平乘以该系数（不改底噪学习），设置面板加滑杆与「当前音源 / 音乐判定 / 活跃度」实时诊断；CDP 实测走完三步并写入 localStorage，滑杆/ctl 落盘 1.4 生效。⑦ **P1-8 测试/CI**：新增 `plugin/test/{fp,tempo,package}.test.mjs`（9 个用例：单位向量/编解码自匹配/bestMatch 边界/正弦频段、120BPM 合成节拍/静音、manifest 41 段文件与单元合法性/package 元数据/预编译 helper `--version`+lipo 双架构），`npm test` 9/9 通过；`ci/github-actions-ci.yml`（复制到 `ci/github-actions-ci.yml` 并用带 workflow 权限的凭证提交即可启用 GitHub Actions）（macos-14 + node22：语法检查、单测、helper 自检）。⑧ **P2-10 数据版本化**：`prefs.json`（已有）与 `dance.json` 读取时原地补 `schemaVersion:1`（Object.assign 保留全部自定义字段，实测用户 23 条 custom 完好），CLI `readManifest` 同步；新增 `CHANGELOG.md`。⑨ **P2-11 可视化管理**：宿主新增 `POST /dance/import`（≤120MB 视频字节→`~/.dsh/wcds-dance/imports/`→spawn `process.execPath` + `ELECTRON_RUN_AS_NODE=1` 调 `wcds-dance.mjs add` 自动切单元→`loadDances()`）、`POST /dance/bind`（音频→`song-src/`→生成指纹绑定）、`POST /dance/remove`（仅允许删自定义舞段）；状态新增 `customDances/songList/builtinDances`；设置面板加「导入舞段视频（带舞种下拉）/ 绑定歌曲（舞段+整首/仅片段）/ 自定义舞段移除 / 绑定列表」，导入/绑定/移除均要求本机 ffmpeg 并给出明确错误提示。实测：4s 测试片段导入成功（2 个动作单元、style=vogue 入 dance.json）、移除成功并删文件；63.7s 测试音频绑定 `duo-vogue-a` 成功（955 帧指纹）、unbind 清理后 songs=0。⑩ **收尾**：README 重写（效果图、安装、功能、体积新数据、技术链路、兼容与限制、目录），plugin README 同步；`node --test` 9/9；`npm pack` 复测通过。
- [x] 2026-12-29：Stage 25 **P0-2 原生 helper 开箱即用（不依赖 Xcode CLT）+ 首次启动自检 + UI 明示失败** —— ① **随包预编译通用二进制**：`wcds-audio.swift` 新增 `--version`（不初始化音频/不弹权限，输出 `wcds-audio 1`），用 `swiftc -O -target arm64/x86_64-apple-macos14.2` + `lipo` 生成 `plugin/native/macos/prebuilt/wcds-audio`（x86_64 + arm64，211KB，ad-hoc 签名），并加入 `package.json files`。② **宿主（`plugin/lib/index.js`）**：helper 运行时路径改到 `~/.dsh/wcds-dance/bin/wcds-audio`（不写只读的 node_modules）；`ensureHelperBinary()` 重写为 5 步：开发模式源码比预编译新 >2s 且有 swiftc 才现场编译 → 运行时已有且够新直接复用 → **首选把预编译二进制原子安装（tmp + chmod + rename）并用 `--version` 自检** → 源码编译兜底（编译失败回退预编译）→ 最后提示缺失原因；`startHelper(bin)` 增加 **6 秒首帧超时自检**（无频谱帧 → status=error + 明确权限/日志提示并杀进程，保留原始错误不被 exit 覆盖）；`/status` 增加 `helper:{mode,version,bin}`，支持 `?brief=1` 精简响应（去掉 dances/units 等大字段，403KB → 488B，供 2s 轮询）。③ **客户端（`plugin/lib/client.js`）**：新增 2s 轮询 `/status?brief=1`，把宿主 `status/error/helper` 暴露到 UI：原生采集安装中/启动中显示轻量提示条，**error 时右下角常驻红条**（不自动消失，显示具体原因 + 回退「接入系统音频（共享）」入口）；`⚙ 设置` 面板新增「原生采集：正常/异常 · 组件：随包预编译 · 无需 Xcode CLT（wcds-audio 1）」。④ **实测**（重启 Harness）：删除 `~/.dsh/wcds-dance/bin` 后冷启动 → 自动安装预编译（`helper.mode=prebuilt`、`ok=true`、`status=running`，`cmp` 与包内二进制一致），无需 swiftc，设置面板显示正常；模拟失败（移除运行时二进制 + 目录 chmod 555 使预编译安装与 swiftc 兜底均失败）→ `/status` 返回 `status=error` 具体报错，CDP 确认页面渲染 `.wcds-tip-error` 常驻红条；恢复权限重启 → 重新走预编译自动恢复 running、无红条。文档同步更新 `README.md` / `plugin/README.md` / `plugin/native/macos/README.md`（不再要求 Xcode CLT；记录重新生成通用二进制步骤与 Developer ID 签名待办）。`plugin/package.json` 升到 **0.4.0**。

- [x] 2026-12-28：Stage 19.4 **取消咏春歌曲强绑定，新增舞蹈选项「天下第一好 Dancing Only」** —— 用户反馈 21s 编舞与咏春 BGM 配合仍不理想，改为手动模式：① 解绑 `yongchun-dj`（`wcds-dance.mjs unbind`，`dance.json` songs 清空、fp 文件删除；section 代码保留）；② 内置 manifest 的 `duo-yongchun` 改 `style:"yongchun"`、去掉 `reuse`（不再混入街舞池），标题「我俩天下第一好·Dancing Only（白底卡通双人 21s）」；③ 宿主 `stylePref` 新增 `yongchun`（prefs.json 持久化 / `/ctl?style=yongchun` / `wantStyle` 直接返回），选中后不管什么歌、什么 BPM 都只放 `duo-yongchun`；④ 客户端设置面板「舞种模式」加第 4 项「天下第一好 Dancing Only」，`buildDancePool` 对 yongchun 只收本片段（`poolN=11`），`pickNextUnit` 新增单片段池分支：起播从片头单元开始、到片尾回卷片头、整支 11 单元顺序循环（不按姿态乱跳、不镜像）；⑤ CDP 实测 28s：`idx 10(ct 20.27)→0(1.19)→2→3→…→10(20.36)→1→2→3`、path=`loop`/`contig`、paused=false、transform 空；放 ref.wav 仍 `mode=song fallback=true` 不再进 section；设置下拉 4 项齐全且当前=yongchun（本机 prefs.json + localStorage 已切到该模式）。`plugin/package.json` 升到 **0.3.3**。

- [ ] Stage 2 原生版（Windows）—— WASAPI loopback helper（本机是 Apple Silicon Mac mini，没法本地测；等有 Windows 机器再写/验）

![Stage 1 截图](docs/stage1-screenshot.png)

> 截图 1：dsh Web UI 首次启动时，底部是假数据频谱，右下角是两个控件按钮（无头 Chrome）。

![Stage 2 原生频谱截图](docs/stage2-screenshot.png)

> 截图 2（网页版）：原生采集（Core Audio process tap）实时驱动频谱——播放一个 110Hz + 440Hz 的测试音，低频段和中频段同时亮起；右下角按钮显示 `🎚 音源：自动 · 🔊`。

![Stage 2 桌面端截图](docs/stage2-desktop-screenshot.png)

> 截图 3（桌面端 Electron）：同一个插件装进 `~/.dsh/profiles/desktop`，同样不需要屏幕共享弹窗，右下角按钮也是 `🎚 音源：自动 · 🔊`。

![Stage 3 cue 截图](docs/stage3-screenshot.png)

> 截图 4（Stage 3 cue，桌面端）：播放测试歌命中指纹后，全屏测试视频（testsrc2 彩条）作为壁纸层淡入，UI 面板变透明透出视频；歌停后 4s 内自动淡出并暂停（实测 opacity 1→0、paused=true）。

![Stage 5 歌→舞步截图](docs/stage5-screenshot.png)

> 截图 5（Stage 5 歌 → 舞步，桌面端，测试用渐变素材）：播放绑定了舞步 A 的测试歌时，宿主指纹命中（score 0.94–0.97）→ 背景换成舞步 A 的淡色视频、频谱柱画在它上面；切到未绑定的歌 → 自动轮换到舞步 B；停歌 4–5s 后淡出并暂停（opacity 0、paused=true）。

![Stage 5 真实舞步背景截图](docs/stage5-dance-real.png)

> 截图 6（真实「我俩天下第一好」舞步素材，桌面端）：原视频（1280×720、15s）切成 3 段舞步登记为 `dance-1/2/3`（`opacity 0.15`），播放任意歌时淡在 DeepSeek 界面后面、频谱柱在它上面；文字清晰可读；透明度稳定 0.15（不做拍点脉动，实测 3s 内 10 次采样均为 0.150）。

![Stage 7 剪影素材 快歌档](docs/stage7-high.png)

> 截图 9（Stage 7，21s 剪影素材 `women-shadow`，148 BPM）：姿态匹配选到 unit 8（镜像），切点落在拍子上，透明度稳定 0.15。

![Stage 7 剪影素材 慢歌档](docs/stage7-low.png)

> 截图 10（Stage 7，92 BPM）：low 档选安静单元，速率 0.8–0.95×。

![Stage 8 程序化骨骼舞 快歌档（街舞）](docs/stage8-high.png)

> 截图 11（Stage 8，148 BPM → 街舞档）：左 DeepSeek 蓝发卫衣吉祥物 + 右 OpenAI 银盔角色（镜像），正在做 `hh-toprock` 的左右摇摆动作；频谱柱画在角色上面，角色恒定 opacity 0.40 不挡字。

![Stage 8 程序化骨骼舞 慢歌档（芭蕾）](docs/stage8-low.png)

> 截图 12（Stage 8，92 BPM → 芭蕾档）：`bl-chasse` 滑步（双臂圆弧展开、一腿向侧擦出），Q 版比例、站位于正文下方。

![Stage 6 快歌档截图](docs/stage6-high.png)

> 截图 7（Stage 6 编排：148 BPM 快歌 → high 档）：只播动作单元里运动量大的段（unit `[11.75,15]` energy 1.0，最热闹的击掌段），播放速率 1.23×、水平镜像；背景透明度稳定 0.16，文字清晰。

![Stage 6 慢歌档截图](docs/stage6-low.png)

> 截图 8（Stage 6 编排：92 BPM 慢歌 → low 档）：只播安静的段（unit `[2.92,5.96]` energy 0），播放速率 0.82×。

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

## Stage 5：歌 → 舞段（不同歌跳不同舞步）

需求模型：**同一份舞段素材（比如「我俩天下第一好」两个陶俑的跳舞视频切出来的几段不同舞步）**，每首歌对应其中一段 —— 放 A 歌背景淡淡地跳 A 舞步，切到 B 歌换成 B 舞步，动作跟着歌换；没绑定过的歌就自动轮换下一段。跳舞层在频谱柱后面（`<video id="wcds-dance">` 插在 canvas 之前），默认 `opacity 0.16`（淡到不挡字；透明度保持恒定，**不做拍点脉动**，避免整页闪烁），命中 Stage 3 的全屏专属 cue 时让位；停歌后 4–5s 淡出并暂停。本机已登记真实素材：`~/.dsh/wcds-dance/clips/` 里的 `step-1/2/3.mp4`（来自项目根目录 `视频节点_2_-_副本_f7c0c3d5.mp4` 的 0–3.5s / 3.5–7.5s / 7.5–15s 三段，已去音轨）→ `dance-1/2/3`，`opacity 0.15`，兜底 `rotate`（还没绑定任何歌）。

```bash
# 1) 登记舞步片段（一段一个视频；同一个素材可以切几段不同动作分别登记）
node plugin/tools/wcds-dance.mjs add --video "/path/舞步1.mp4" --id step1 --title "舞步1"
node plugin/tools/wcds-dance.mjs add --video "/path/舞步2.mp4" --id step2 --title "舞步2"

# 2) 把一首歌绑定到某段舞（ffmpeg 解码 → 建指纹 → 存 ~/.dsh/wcds-dance/songs/<songId>.fp.json）
node plugin/tools/wcds-dance.mjs bind --song "/path/咏春DJ版.mp3" --dance step1 --id yongchun-dj --title "咏春 DJ 版"
node plugin/tools/wcds-dance.mjs bind --song "/path/另一首.mp3" --dance step2 --id other --title "另一首"

# 3) 可选：兜底设置（默认 rotate = 识别不到的歌每次换歌轮换下一段；也可以指定某段舞永远兜底）
node plugin/tools/wcds-dance.mjs default --id rotate
node plugin/tools/wcds-dance.mjs list
curl "http://127.0.0.1:7891/ctl?reload=1"    # 热重载（不用重启 App）
```

- 宿主：`~/.dsh/wcds-dance/dance.json` = `{ default, dances:[{id,title,file,opacity}], songs:[{id,title,dance,fp,threshold}] }`。实时频谱每 1s 拿最近 3s 特征窗口和每首绑定歌的指纹做滑动余弦匹配（和 Stage 3 的 cue 同一套 `fp.js`），连续 2 次 ≥ `threshold`（默认 0.72）命中 → SSE `event: dance` `{type:"play", id, url, opacity, songId, songTitle, fallback:false}`；连续 4 次掉到阈值以下（或静音）→ 判定歌曲结束，若还有声音进入兜底（`default` 指定的舞段，或 `rotate` 轮换且避开上一段），没声音则 `{type:"stop"}`。兜底判定：最近 4.5s 内有声音帧；帧流停 > 1.5s 由看门狗按“没声音”收掉（静默时系统 tap 可能不再送帧）。`/status` 里有 `dance`（当前舞段）、`danceSongs`、`danceSongScores`；调试可 `curl "http://127.0.0.1:7891/ctl?dance=step1"` / `?dance=stop`。
- 客户端：收到 `dance play` → 换 `#wcds-dance` 的 `src` 并播放，`dance stop` → 淡出并暂停；`/status` 同步（刷新页面不丢）；拍点脉动仍用 `event: tempo`。
- 实测（合成 3 首歌 + 2 段测试舞步）：绑定歌 song-a 播放 3–4s 指纹命中（score 0.94–0.97）→ 背景切到舞步 A（CDP: `paused:false`、`opacity≈0.28`）；停歌 4s 清空并淡出（`opacity 0`、`paused:true`）；未绑定歌 song-b → 兜底轮换到舞步 B（不与上一段重复）；再换未绑定歌 song-u → 轮换回舞步 A。
- 当前限制：「未知歌换歌轮换」要两首歌之间有短暂安静（静音间隙）才会触发；连续无缝串烧（中间一直有声音）时不会识别换歌，会一直放同一段兜底舞，除非把歌 `bind` 进来。

## Stage 6：动作单元编排（单段素材也能跟着歌换动作）

Stage 5 最初把 15s 的「我俩天下第一好」视频切成 `step-1/2/3.mp4` 三段独立舞步（`dance-1/2/3`），问题：每条只有 3–7s，且必须手工切。现在改为：

```bash
# 分析一段视频，在运动低谷处切出动作单元（打印每段 start/end/energy）
node plugin/tools/wcds-dance.mjs analyze --video "~/.dsh/wcds-dance/clips/source-full.mp4"

# add 时默认自动分析并把 units 写进 dance.json（--units 可指定已有分析结果）
node plugin/tools/wcds-dance.mjs add --video "~/.dsh/wcds-dance/clips/source-full.mp4" --id women-dance --title "我俩天下第一好" --opacity 0.15
node plugin/tools/wcds-dance.mjs list    # 会显示每个舞段的动作单元数量与能量
```

- 分析：ffmpeg 抽 24fps 64×36 灰度帧 → 相邻帧绝对差均值 = 运动曲线 → 动态规划在低谷切分（每段 1.8–4.0s，能量归一化到 0–1）。当前素材得到 5 段：`#0 [0,2.92] 0.57`、`#1 [2.92,5.96] 0`、`#2 [5.96,9.96] 0.78`、`#3 [9.96,11.75] 0`、`#4 [11.75,15] 1.0`。
- 客户端编排（`plugin/lib/client.js`）：按当前歌曲 BPM（`event: tempo`，`conf≥0.45` 才采信）分档 —— `high`（≥120）、`mid`、`low`（≤100）；`high` 只从 energy≥0.45 的单元里选、`low` 只从 energy≤0.6 里选、`mid` 全部；每档洗牌成牌堆轮播（不连续同一段），每轮左右镜像翻转（`scaleX(-1)`），播放速率 `clamp(bpm/118, 0.82, 1.3)`。歌曲换档时立即丢弃旧牌堆重新洗牌。没有 `units` 的老素材自动退回整段循环。
- 健壮性：换段边界检查 `seqTick()` 同时由 rAF 和视频 `timeupdate` 触发，透明度渐变/拉起播放/换段另有一个 150ms 后台定时器兜底（窗口被遮挡、rAF 被节流时仍能工作）。
- 限制（诚实说明）：一段 15s 素材只能做「剪辑式混剪」——同一套动作里，快歌挑热烈的段、慢歌挑安静的段，配合变速/镜像/洗牌拉长不重复感；**想让激情歌真的跳另一套舞蹈**需要更多素材：再提供 1–2 段不同风格的舞蹈视频各自 `add` 成单独 clip，再按歌 `bind`（或后续做「按 v 风格/能量选 clip」，需要素材和生成工具确认）。
- 调试：页面暴露 `window.__WCDS__`（客户端状态，含 `danceSeq`），可看 `tier / queue / unit / rate / pass`。

## Stage 7：姿态衔接 + 踩拍（细粒度动作单元重组）

素材（根目录 `天下第一好素材/`）：`5秒.mp4` 是 `17秒.mp4` 的前 5 秒重复（逐帧比对差异 ~0.1），`视频节点 1.mp4` 正好接在 `17秒.mp4` 结尾（接缝相似度 0.3）。有效素材 = **17 + 4 ≈ 21 秒**（1920×1080 / 30fps / 白剪影黑底，同一舞台同一对角色），已去音轨拼成 `~/.dsh/wcds-dance/clips/women-shadow-21s.mp4` 并登记为 `women-shadow`（`opacity 0.15`，兜底默认）。

- 分析（`wcds-dance.mjs analyze`）：切段从 1.8–4.0s 改成 **0.8–2.4s**（21s → 10 段，各有 `energy`）；每段新增首/尾**姿态描述子** `p0/p1`：把 64×36 灰度帧降采样成 16×9 格子均值、去均值归一化成 144 维向量（剪影素材里≈「两个人各自在哪、什么姿势」）。`examples`：`#0[0-2.42 e0.16] #1[2.42-3.63 e0.19] #2[3.63-6.04 e0.43] #3[6.04-8.42 e0.45] #4[8.42-10.63 e1] #5[10.63-12.88 e0.38] #6[12.88-15.13 e0.85] #7[15.13-17.38 e0.66] #8[17.38-19.5 e0.48] #9[19.5-21 e0]`（天然相邻段的接缝余弦=1.00，说明描述子在同段衔接处一致，其它组合 0.44–0.90 有区分度）。
- 客户端（`plugin/lib/client.js`）：
  - `pickNextUnit`：按 BPM 分档（high ≥120 / mid / low ≤100）过滤候选后，对每个候选算「当前结束姿态 vs 候选起始姿态」的余弦相似度（原样 / 水平镜像两种取大者），排除上一段、尽量避开上上段，在前两名接近时随机一点避免每次走同一路线；选中后决定该段是否镜像（`scaleX(-1)`）。
  - `unitRate`：播放速率量化到整拍 —— `beats = round(dur / (beatSec * base))`，`rate = dur / (beats * beatSec)`（0.8–1.32× 之外退回 `songRate()`），于是每段占整数拍、切点自然落在拍子上。
  - 踩拍切段：快切到拍点前（60–320ms）先定格在当前段末尾（`pause`），到拍点再 `applyDanceUnit`；`seqTick` 由 rAF、`timeupdate`、150ms 后台定时器三路触发，隐藏/遮挡窗口也能工作。
  - 无 `p0/p1` 的老素材自动退回 Stage 6 的洗牌+镜像逻辑（已删除旧洗牌代码，老素材按随机顺序选段）。
- 实测（桌面端）：148 BPM → high 档选段 `3 → 4 → 8(镜像) → 3(镜像) → 4(镜像) → 6(镜像)`，速率 1.16–1.30×，接缝相似度 1.00/0.81/0.67；92 BPM → low 档，速率 0.80–0.95×，镜像、接缝 0.90–1.00。
- 限制：21s 素材只有这一支剪影舞，重组的是同一套动作；想要“激情歌跳另一套舞蹈”需要新的舞种素材（用视频生成模型按参考帧生成同风格剪影舞段，或换用 `women-dance`（15s 彩色窗版）作为第二个 clip 绑定到特定歌）。
- AI 测试段（2026-12-27）：用视频生成（seedance_2.0_fast，8s，720p，参考 21s 素材两帧 + “纯白剪影双人街舞”提示词）生成了一段同风格剪影街舞，已登记为 `women-shadow-hiphop`（4 个动作单元，能量 0/0.98/0.33/1）——风格（白剪影/黑灰舞台/同两位角色轮廓）成立，但运动量（12fps 帧差均值 7.15）低于原素材（12.79），“更热烈”还不够；第二次生成时视频额度用完未重试。可先用 `curl "http://127.0.0.1:7891/ctl?dance=women-shadow-hiphop"` 预览，或在 `wcds-dance.mjs bind` 时把它绑给高 BPM 的歌。

## Stage 8：程序化双人卡通骨骼舞（动作库 moves.json + 2D rig）

视频生成路线被额度拦截（`video_generation` 返回免费视频额度已用完，`video_token_compute` 所有模型校验未通过 —— 账号的 3800 是通用额度，视频额度独立，不能拿来生视频），于是按用户选的舞种改成**纯代码渲染**：不依赖任何视频素材、不消耗额度，动作库随插件目录分发（换机器/换用户也是同一套）。

- 角色：根目录 `人物跳舞素材/Designing_DeepSeek_cartoon_mascot_ec6202f9.png`（裁成 `docs/ref-deepseek-mascot.png`）→ 蓝发 + 耳机 + 蓝卫衣的白裤吉祥物（左，正向）；`OpenAI_cartoon_character_design_d8f4341a.png`（裁成 `docs/ref-openai-mascot.png`）→ 银头盔 + 深蓝卫衣 + 青绿滚边的角色（右，水平镜像）。渲染代码在 `client.js` 的 `rigDrawDancer`（Canvas 2D：腿/躯干/双臂/头分层，Q 版短腿大头，圆角描边）。
- 动作库 `plugin/lib/moves.json`：`styles.hiphop`（14 段：Bounce / Rock / Two Step / Arm Push / Point Groove / Hop / Running Man / Cabbage Patch / Wave / Pop / Slide / Spin Arms / Stomp & Clap / Top Rock）与 `styles.ballet`（14 段：Plié / Port de Bras / Tendu ×2 / Relevé / Passé ×2 / Arabesque ×2 / Attitude / Chassé / Sauté / Rond de Jambe / Épaulement），每段 2–4 拍、`seq` 为 `[归一化时间, 姿态名]` 关键帧；姿态是 13 通道向量 `[x, y, lean, head, squash, sl, el, sr, er, hl, kl, hr, kr]`（角度单位 deg，手臂 0=下垂 / 90=平举 / 160=上举，肘/膝为相对弯曲角），代表姿态（`base/wide/upV/crouch/lungeR/lungeL/clap/bounceDown/bounceUp`、`stand/plie/releve/fifthHi/tenduR/arabR/attR/passeR/glissR/saute/epauR`）被多个动作共用 → 边界姿态覆盖常见姿态，动作之间接得上。
- 节拍同步（`rigStep`）：宿主 `/stream` 的 `tempo` 快照（`at + nextBeatInMs` 给出「下一拍」时刻，`at` 是 `Date.now()` 口径）只用来算**拍点相位**，本机 `r.beat` 按 `60000/bpm` 连续累加，相位误差 >0.35 拍硬纠、其余 8% 软拉（不受每 0.5s 一次的快照抖动影响）；没有 tempo（conf<0.45）时按 110 BPM 自由律动。
- 换段与衔接：`r.beat` 走过 `move.beats` 就换下一段（随机但避开上一段；`energy>0.6` 时偏向 `energy≥0.45` 的动作）；新段开始的前 0.5 拍，把**上一帧真实姿态**与当前动作姿态做 smoothstep 混合 → 换段/换舞种不跳变。关键帧之间也是 smoothstep 插值。
- 舞种切换：`bpm≥120 → hiphop`，`bpm≤100 → ballet`，100–120 之间保持当前舞种（避免在两档边界来回跳）。
- 显隐与分层：canvas `#wcds-dancer` 插在 `#wcds-canvas` 之前（频谱柱在角色上面，`#root` 又在这两层之上，所以文字永远最清楚）；固定 `opacity 0.40`（无脉动）；有声音（`lastFrameAt` 1.5s 内有原生帧 / live 模式 `lastLoudAt` 1.5s 内有够响的帧）淡入，没声音淡出；命中 Stage 3 全屏 cue 或有视频舞段 `danceCurrent.url` 时让位；`🕺 舞蹈：开/关` 可关。
- 宿主要配的一行：`~/.dsh/wcds-dance/dance.json` 里 `"default": "rig"`（`pickFallbackDance` 遇到 `rig` 返回 null，兜底交给客户端的骨骼舞）；要切回视频舞段把 default 改回 clip id 并 `/ctl?reload=1`。`/moves` 返回 `plugin/lib/moves.json` 原文（宿主 `index.js`）。
- 实测（桌面端，合成 148/92 BPM 音轨经系统输出采集）：148 BPM → hiphop（`hh-toprock → hh-armpush → hh-cabbage → hh-bounce → hh-point…`，conf 0.74–0.80）；92 BPM → ballet（`bl-arabesque → bl-chasse → bl-attitude → bl-epaulement → bl-portdebras…`，conf 0.68–0.87）；页面隐藏（rAF 停摆）时由 150ms 定时器同时兜底 `danceTick + rigTick + drawFrame`，频谱与舞蹈照常动。
- 已知取舍：动作是 2D 骨骼程序化渲染，风格是 Q 版卡通而不是真人舞；目前只有街舞/芭蕾两套（可继续往 `moves.json` 加舞种，如伦巴、蒙古舞、傣族舞的调研动作清单已整理）。

## Stage 4：实时节拍估计（tempo.js，背景跳舞层的拍点脉动用）

`lib/tempo.js` 实时估 BPM + 拍点相位（低频加权谱通量 onset → 60..180 BPM 梳状搜索 + 倍频消歧 → 最近 3.5s 拍点网格扫描求相位），每 0.5s 通过 SSE 发 `event: tempo` `{bpm, conf, active, energy, nextBeatInMs, at}`。原先的拍点脉动会让整个页面跟着闪、看花眼，已去掉（`/status` 的 `tempo` 仍保留）；Stage 8 起 `tempo` 重新被客户端使用 —— 只用来给程序化骨骼舞做整拍对齐和按 BPM 选舞种，**不做**任何视觉闪烁。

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

GitHub: <https://github.com/zhengyu-wan/wing-chun-dance-dynamic-skin>

## Stage 9：AI 双人舞视频（即梦 Seedance，`duo-hiphop` / `duo-ballet`）

> 目标：不用程序化骨骼舞，直接要**视频**；舞蹈者形象必须与两张卡通角色参考图一致（DeepSeek 蓝发耳机卫衣吉祥物 + OpenAI 银头盔角色）。

- **额度 / 会员实情**（即梦插件账号 `用户5105706538506`，非会员）：可用积分 100（40 于当天 23:59 过期 + 60 到 2027-01-10）；`Seedance 2.5 / 2.0 mini / 2.0 / 2.6 / Flash`、`HappyWan`、`Wan 3.0`、`Vidu`、`PixVerse` 等视频模型询价一律 `5006`（需要 VIP 会员，与积分无关）。唯一非会员可用的视频模型是 **`seedance_pro_fast`（即梦 Seedance 1.0 Fast）720p**，模式仅 `first_last_frame`（单张首帧图）和 `t2v`，时长 5–10s。
- **生成流程**（即梦画布 `d56035ad-e035-4470-8ed1-ea51a6fae228`）：
  1. `resource upload` 两张角色参考图 → `res:cad1f6e9-…`（DeepSeek）、`res:dc837cca-…`（OpenAI）。
  2. `node create image --mode i2i --model seedream_5.5 --resolution 1.5K --ratio 16:9` 引用两张参考图生成双人合影首帧（0 积分）→ `docs/duo-first-frame.png`（1920×1080）。
  3. `node create video --mode first_last_frame --model seedance_pro_fast --resolution 720p --ratio 16:9 --duration 10 --ref node:<首帧节点>` 两段不同舞种提示词；`node quote` 各 20 积分，`node run --wait` 生成成功。
  4. `resource download` → ffmpeg `delogo` 去左上「AI生成」/右下「即梦AI」角标 → `fps=30, scale=1280:720`、`crf 24`、`-an` → `plugin/assets/dance/duo-hiphop.mp4`（2.7MB）、`duo-ballet.mp4`（3.1MB）。
- **登记与选舞**：`wcds-dance.mjs add --video … --id duo-hiphop --title "双人街舞·AI（Seedance）" --opacity 0.15 --style hiphop`；芭蕾同理 `--style ballet`；`wcds-dance.mjs default --id auto`。宿主 `loadDances` 透传 `style`；`pickFallbackDance` 在 `default:"auto"` 时用 `tempoStyle()`（≥120 hiphop / ≤100 ballet / 中间档与未测准维持当前）挑同舞种舞段；`runDanceMatch` 在播放途中节拍换档时也会调用 `pickStyleDance()` 换舞段；SSE `dance` payload 带 `style`，客户端状态条提示「🥁 按歌曲节拍分档 → 背景舞步换成「…」」。
- **与其它层的配合**：视频舞段存在时客户端 `rigActive()` 返回 false（骨骼舞让位）；透明度仍取 `dance.opacity`（0.15，恒定不闪）；动作单元编排、姿态匹配、踩拍换段照旧（`duo-hiphop` 5 段：0.52/0.83/1/0.68/0；`duo-ballet` 5 段：0/0.66/1/0.71/0.15）。
- **实测（桌面端，系统输出音源）**：148 BPM → `duo-hiphop`、style=hiphop、opacity 0.15、video playing、rig canvas 隐藏（`docs/stage9-hiphop.png`）；92 BPM → `duo-ballet`、style=ballet、rate 0.82、opacity 0.15（`docs/stage9-ballet.png`）。
- **限制 / 下一步**：Seedance 1.0 Fast 单段 10s、单首帧图、720p，只有 2 个舞种素材（可复用整曲循环）；想在激情歌换更多舞种可用剩余 60 积分再生成 10s×3 段（如民族舞 / 拉丁 / 健身操）；要 Seedance 2.5 多参考图 / 1080p / 20s 需登录有会员或有额度的即梦账号；想给《咏春 DJ 版》等指定歌绑定专属舞段用 `wcds-dance.mjs bind --song <mp3> --dance <id>`。
